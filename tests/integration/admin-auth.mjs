import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { Buffer } from "node:buffer";
import { once } from "node:events";
import { createServer } from "node:http";
import { URL, URLSearchParams } from "node:url";
import express from "../../apps/api/node_modules/express/index.js";
import { adminApi } from "../../apps/api/dist/admin/api.js";
import { digest, sessionCookie } from "../../apps/api/dist/admin/sessions.js";

const { fetch, Response, Headers } = globalThis;
const origin = "https://admin.lanzo.test";
const clientId = "lanzo-integration";
const acr = "test-mfa";
const callbackPath = "/api/admin/auth/callback";

export async function verifyAdminAuth(t, database, owner, identity) {
  await t.test(
    "OIDC uses bound one-time PKCE flow, validates signed claims and revokes sessions",
    async (t) => {
      const { issuer, subject, actor } = identity;
      const { privateKey, publicKey } = generateKeyPairSync("rsa", {
        modulusLength: 2048,
      });
      const other = generateKeyPairSync("rsa", {
        modulusLength: 2048,
      }).privateKey;
      const jwk = {
        ...publicKey.export({ format: "jwk" }),
        kid: "integration",
        use: "sig",
        alg: "RS256",
      };
      const cases = new Map();
      let exchanges = 0;
      const encode = (value) =>
        Buffer.from(JSON.stringify(value)).toString("base64url");
      const transport = async (target, options) => {
        switch (new URL(target).pathname) {
          case "/.well-known/openid-configuration":
            return Response.json({
              issuer,
              authorization_endpoint: issuer + "/authorize",
              token_endpoint: issuer + "/token",
              jwks_uri: issuer + "/keys",
              code_challenge_methods_supported: ["S256"],
              token_endpoint_auth_methods_supported: ["client_secret_basic"],
              response_types_supported: ["code"],
              id_token_signing_alg_values_supported: ["RS256"],
            });
          case "/keys":
            return Response.json({ keys: [jwk] });
          case "/token": {
            exchanges++;
            const form = new URLSearchParams(options.body);
            const expected = cases.get(form.get("code"));
            assert.ok(
              expected,
              "Token exchange must use a configured fake code",
            );
            assert.equal(form.get("grant_type"), "authorization_code");
            assert.equal(form.get("redirect_uri"), origin + callbackPath);
            assert.match(
              new Headers(options.headers).get("authorization"),
              /^Basic /,
            );
            assert.equal(
              createHash("sha256")
                .update(form.get("code_verifier"))
                .digest("base64url"),
              expected.challenge,
            );
            const now = Math.floor(Date.now() / 1000);
            const input =
              encode({ alg: "RS256", kid: "integration", typ: "JWT" }) +
              "." +
              encode({
                iss: issuer,
                sub: subject,
                aud: clientId,
                acr,
                iat: now,
                exp: now + 90,
                nonce: expected.nonce,
                ...expected.override,
              });
            const signed = sign(
              "RSA-SHA256",
              Buffer.from(input),
              expected.badSignature ? other : privateKey,
            );
            return Response.json({
              access_token: "test-only-token",
              token_type: "Bearer",
              id_token: input + "." + signed.toString("base64url"),
            });
          }
          default:
            assert.fail("Unexpected OIDC transport request");
        }
      };
      const app = express();
      app.use(
        "/api/admin",
        adminApi(
          database,
          origin,
          {
            issuer,
            clientId,
            clientSecret: "integration-only",
            requiredAcr: acr,
            algorithm: "RS256",
          },
          transport,
        ),
      );
      const server = createServer(app);
      server.listen(0, "127.0.0.1");
      await once(server, "listening");
      t.after(() => new Promise((resolve) => server.close(resolve)));
      const base = "http://127.0.0.1:" + server.address().port;
      async function begin(code, override, badSignature) {
        const start = await fetch(base + "/api/admin/auth/start", {
          redirect: "manual",
        });
        assert.equal(start.status, 303);
        const url = new URL(start.headers.get("location"));
        assert.equal(url.origin, new URL(issuer).origin);
        assert.equal(url.searchParams.get("code_challenge_method"), "S256");
        assert.equal(
          url.searchParams.get("redirect_uri"),
          origin + callbackPath,
        );
        assert.equal(url.searchParams.get("acr_values"), acr);
        const state = url.searchParams.get("state");
        const nonce = url.searchParams.get("nonce");
        assert.ok(state && nonce && state !== nonce);
        cases.set(code, {
          challenge: url.searchParams.get("code_challenge"),
          nonce,
          override,
          badSignature,
        });
        const cookie = start.headers.get("set-cookie");
        assert.match(cookie, /^__Host-lanzo-sign-in=/);
        assert.match(cookie, /Secure/);
        assert.match(cookie, /HttpOnly/);
        assert.match(cookie, /SameSite=Lax/);
        return {
          state,
          cookie: cookie.split(";")[0],
          path: base + callbackPath + "?code=" + code + "&state=" + state,
        };
      }
      const run = (attempt, previous) =>
        fetch(attempt.path, {
          headers: {
            Cookie: [attempt.cookie, previous].filter(Boolean).join("; "),
          },
          redirect: "manual",
        });
      async function admin(path, active, options = {}) {
        return fetch(base + "/api/admin" + path, {
          ...options,
          headers: {
            ...options.headers,
            ...(active ? { Cookie: active } : {}),
          },
        });
      }
      function session(response) {
        const cookie = response.headers
          .getSetCookie()
          .find((value) => value.startsWith(sessionCookie + "="));
        assert.match(cookie, /Secure/);
        assert.match(cookie, /HttpOnly/);
        assert.match(cookie, /SameSite=Lax/);
        return cookie.split(";")[0];
      }
      const first = await begin("valid");
      assert.equal(
        (await fetch(first.path, { redirect: "manual" })).status,
        400,
      );
      assert.equal(
        (
          await fetch(first.path + "&state=forged", {
            headers: { Cookie: first.cookie },
            redirect: "manual",
          })
        ).status,
        400,
      );
      assert.equal(exchanges, 0);
      const loggedIn = await run(first);
      assert.equal(loggedIn.status, 303);
      assert.equal(loggedIn.headers.get("location"), origin + "/admin/");
      assert.match(loggedIn.headers.get("cache-control"), /no-store/);
      assert.equal(loggedIn.headers.get("referrer-policy"), "no-referrer");
      let active = session(loggedIn);
      assert.equal((await run(first)).status, 400);
      assert.equal(exchanges, 1);

      for (const [name, override, status] of [
        ["nonce", { nonce: "wrong" }, 401],
        ["issuer", { iss: "https://wrong.lanzo.test" }, 401],
        ["audience", { aud: "wrong-client" }, 401],
        ["mfa", { acr: "password-only" }, 403],
        ["unapproved", { sub: "unknown" }, 403],
        ["signature", {}, 401],
      ]) {
        const attempt = await begin(name, override, name === "signature");
        const invalid = await run(attempt);
        assert.equal(invalid.status, status, name);
        assert.ok(
          invalid.headers
            .getSetCookie()
            .every((value) => !value.startsWith(sessionCookie + "=")),
        );
      }

      const rotated = await run(await begin("rotation"), active);
      assert.equal(rotated.status, 303);
      assert.equal((await admin("/session", active)).status, 401);
      active = session(rotated);
      const current = await admin("/session", active);
      assert.equal(current.status, 200);
      const { adminId, csrfToken } = await current.json();
      assert.equal(adminId, actor);
      const raw = active.slice(sessionCookie.length + 1);
      const persisted = await database.adminSession.findUniqueOrThrow({
        where: { tokenDigest: digest(raw) },
      });
      assert.equal(persisted.tokenDigest.length, 32);
      assert.equal(
        (await admin("/projects", "", { method: "POST" })).status,
        401,
      );
      const options = {
        method: "POST",
        headers: {
          Origin: origin,
          "X-CSRF-Token": csrfToken,
          "Content-Type": "application/json",
        },
        body: "{}",
      };
      const wrongOrigin = await admin("/projects", active, {
        ...options,
        headers: { ...options.headers, Origin: "https://evil.lanzo.test" },
      });
      assert.equal(wrongOrigin.status, 403);
      const wrongCsrf = await admin("/projects", active, {
        ...options,
        headers: { ...options.headers, "X-CSRF-Token": "invalid" },
      });
      assert.equal(wrongCsrf.status, 403);
      assert.equal(
        (
          await admin("/projects", active, {
            ...options,
            body: '{"unexpected":true}',
          })
        ).status,
        400,
      );
      const created = await admin("/projects", active, options);
      assert.equal(created.status, 201);
      const project = await created.json();
      assert.equal(
        await database.adminAuditLog.count({
          where: {
            actorAdminId: actor,
            action: "create",
            targetId: project.id,
          },
        }),
        1,
      );
      assert.equal(
        (await admin("/projects/" + project.id, active)).status,
        200,
      );

      const loggedOut = await admin("/auth/logout", active, options);
      assert.equal(loggedOut.status, 204);
      assert.equal((await admin("/session", active)).status, 401);
      assert.equal(
        await database.adminAuditLog.count({
          where: { action: "session_revoke", targetId: persisted.id },
        }),
        1,
      );
      const now = new Date();
      const expired = "a".repeat(43);
      await owner.adminSession.create({
        data: {
          adminUserId: actor,
          tokenDigest: digest(expired),
          createdAt: new Date(now.getTime() - 60_000),
          lastSeenAt: new Date(now.getTime() - 60_000),
          idleExpiresAt: new Date(now.getTime() - 30_000),
          expiresAt: new Date(now.getTime() + 60_000),
        },
      });
      assert.equal(
        (await admin("/session", sessionCookie + "=" + expired)).status,
        401,
      );
      const disableLogin = await run(await begin("disable-account"));
      assert.equal(disableLogin.status, 303);
      const disableSession = session(disableLogin);
      const disableToken = (
        await (await admin("/session", disableSession)).json()
      ).csrfToken;
      const disableResponse = await admin(
        "/accounts/" + actor + "/disable",
        disableSession,
        {
          method: "POST",
          headers: { Origin: origin, "X-CSRF-Token": disableToken },
        },
      );
      assert.equal(disableResponse.status, 204);
      assert.equal((await admin("/session", disableSession)).status, 401);
      assert.equal(
        await owner.adminSession.count({
          where: { adminUserId: actor, revokedAt: null },
        }),
        0,
      );
      assert.equal(
        await database.adminAuditLog.count({
          where: { actorAdminId: actor, action: "disable", targetId: actor },
        }),
        1,
      );
      assert.equal((await run(await begin("disabled"))).status, 403);
      let limited = false;
      for (let i = 0; i < 30 && !limited; i++) {
        const attempt = await fetch(base + "/api/admin/auth/start", {
          redirect: "manual",
        });
        limited = attempt.status === 429;
        if (!limited) assert.equal(attempt.status, 303);
      }
      assert.ok(limited);
    },
  );
}
