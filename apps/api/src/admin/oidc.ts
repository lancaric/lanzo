import { databaseHandler, type RunDatabase } from "./database-handler.ts";
import { Router } from "express";
import type { Request } from "express";
import * as client from "openid-client";
import { ApiError, translateDatabaseError } from "../database/client.ts";

import type { OidcSettings } from "./config.ts";
import {
  cookie,
  digest,
  secureCookie,
  sessionCookie,
  signInCookie,
  startSession,
  token,
} from "./sessions.ts";

const callbackPath = "/api/admin/auth/callback";
const attemptLifetime = 5 * 60_000;
export type OidcTransport =
  client.DiscoveryRequestOptions[typeof client.customFetch];

export function callbackUrl(
  origin: string,
  target: string,
  expectedState: string,
) {
  const index = target.indexOf("?");
  if (index < 0 || target.slice(0, index) !== callbackPath)
    throw new ApiError(400, "invalid_oidc_callback");
  const url = new URL(callbackPath, origin);
  url.search = target.slice(index + 1);
  const params = url.searchParams;
  if (
    params.getAll("state").length !== 1 ||
    params.get("state") !== expectedState ||
    params.getAll("code").length !== 1 ||
    !params.get("code") ||
    params.has("error") ||
    params.has("id_token") ||
    params.has("access_token")
  ) {
    throw new ApiError(400, "invalid_oidc_callback");
  }
  return url;
}

function authenticationLimit(singleBucket: boolean) {
  const buckets = new Map<string, number>();
  let resetAt = 0;
  return (req: Request) => {
    const now = Date.now();
    if (now >= resetAt) {
      buckets.clear();
      resetAt = now + 60_000;
    }
    const key = singleBucket
      ? "local-worker"
      : (req.ip ?? req.socket.remoteAddress ?? "unknown");
    if (!buckets.has(key) && buckets.size >= 256)
      throw new ApiError(429, "authentication_rate_limited");
    const count = buckets.get(key) ?? 0;
    if (count >= 30) throw new ApiError(429, "authentication_rate_limited");
    buckets.set(key, count + 1);
  };
}

export function assertOidcIdentity(
  settings: OidcSettings,
  claims: ReturnType<
    Awaited<ReturnType<typeof client.authorizationCodeGrant>>["claims"]
  >,
) {
  const audiences =
    claims && (Array.isArray(claims.aud) ? claims.aud : [claims.aud]);
  if (
    !claims ||
    claims.iss !== settings.issuer ||
    typeof claims.sub !== "string" ||
    !claims.sub ||
    !audiences ||
    audiences.length !== 1 ||
    audiences[0] !== settings.clientId ||
    (claims.azp !== undefined && claims.azp !== settings.clientId) ||
    claims.acr !== settings.requiredAcr
  ) {
    throw new ApiError(403, "admin_access_denied");
  }
  return claims;
}

export function oidcRouter(
  run: RunDatabase,
  origin: string,
  settings: OidcSettings | undefined,
  transport?: OidcTransport,
  requestLocalProvider = false,
) {
  const router = Router();
  const withDb = databaseHandler(run);
  const limit = authenticationLimit(requestLocalProvider);
  let discovery: Promise<client.Configuration> | undefined;
  const redirectUri = origin + callbackPath;

  function getProvider() {
    if (!settings) throw new ApiError(503, "oidc_not_configured");
    const discover = () =>
      client
        .discovery(
          new URL(settings.issuer),
          settings.clientId,
          { id_token_signed_response_alg: settings.algorithm },
          client.ClientSecretBasic(settings.clientSecret),
          {
            [client.customFetch]: transport,
            execute: [client.enableNonRepudiationChecks],
            timeout: 5,
          },
        )
        .then((provider) => {
          const metadata = provider.serverMetadata();
          if (
            metadata.issuer !== settings.issuer ||
            !metadata.code_challenge_methods_supported?.includes("S256")
          ) {
            throw new ApiError(503, "oidc_unavailable");
          }
          return provider;
        })
        .catch(() => {
          discovery = undefined;
          throw new ApiError(503, "oidc_unavailable");
        });
    return requestLocalProvider ? discover() : (discovery ??= discover());
  }

  router.get(
    "/start",
    withDb(async (database, req, res) => {
      limit(req);
      if (!settings) throw new ApiError(503, "oidc_not_configured");
      const provider = await getProvider();
      const browser = token();
      const verifier = client.randomPKCECodeVerifier();
      const state = client.randomState();
      const nonce = client.randomNonce();
      const url = client.buildAuthorizationUrl(provider, {
        redirect_uri: redirectUri,
        scope: "openid",
        response_type: "code",
        response_mode: "query",
        code_challenge: await client.calculatePKCECodeChallenge(verifier),
        code_challenge_method: "S256",
        state,
        nonce,
        acr_values: settings.requiredAcr,
      });
      const previous = cookie(req, signInCookie);
      const now = new Date();
      await database.$transaction([
        database.adminSignInAttempt.deleteMany({
          where: {
            OR: [
              { expiresAt: { lte: now } },
              ...(previous ? [{ browserDigest: digest(previous) }] : []),
            ],
          },
        }),
        database.adminSignInAttempt.create({
          data: {
            browserDigest: digest(browser),
            verifier,
            state,
            nonce,
            expiresAt: new Date(now.getTime() + attemptLifetime),
          },
        }),
      ]);
      res.cookie(signInCookie, browser, {
        ...secureCookie,
        maxAge: attemptLifetime,
      });
      res.redirect(303, url.href);
    }),
  );

  router.get(
    "/callback",
    withDb(async (database, req, res) => {
      limit(req);
      if (!settings) throw new ApiError(503, "oidc_not_configured");
      const browser = cookie(req, signInCookie);
      const state = req.query.state;
      if (!browser || typeof state !== "string" || state.length > 256)
        throw new ApiError(400, "invalid_oidc_callback");
      const currentUrl = callbackUrl(origin, req.originalUrl, state);
      const [attempt] = await database.$queryRaw<
        { verifier: string; nonce: string; state: string }[]
      >`
      DELETE FROM admin_sign_in_attempt WHERE browser_digest = ${digest(browser)} AND state = ${state}
        AND expires_at > statement_timestamp() RETURNING verifier, nonce, state
    `;
      if (!attempt) throw new ApiError(400, "invalid_oidc_callback");
      res.clearCookie(signInCookie, secureCookie);
      const provider = await getProvider();
      let response;
      try {
        response = await client.authorizationCodeGrant(provider, currentUrl, {
          pkceCodeVerifier: attempt.verifier,
          expectedState: attempt.state,
          expectedNonce: attempt.nonce,
          idTokenExpected: true,
        });
      } catch {
        throw new ApiError(401, "oidc_sign_in_failed");
      }
      const claims = assertOidcIdentity(settings, response.claims());
      try {
        const session = await startSession(
          database,
          claims.iss,
          claims.sub,
          cookie(req, sessionCookie),
        );
        res.cookie(sessionCookie, session.raw, {
          ...secureCookie,
          maxAge: session.lifetime,
        });
      } catch (error) {
        throw translateDatabaseError(error);
      }
      res.redirect(303, origin + "/admin/");
    }),
  );
  return router;
}
