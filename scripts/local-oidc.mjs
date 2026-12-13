import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { Buffer } from "node:buffer";
import { URL, URLSearchParams } from "node:url";
const { Response, Headers } = globalThis;
const callbackPath = "/api/admin/auth/callback";
export function localIssuer({
  origin,
  issuer,
  subject,
  clientId,
  clientSecret,
  acr,
}) {
  let { privateKey, publicKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
  });
  const other = generateKeyPairSync("rsa", {
    modulusLength: 2048,
  }).privateKey;
  let jwk = {
    ...publicKey.export({ format: "jwk" }),
    kid: "integration",
    use: "sig",
    alg: "RS256",
  };
  const cases = new Map();
  const state = { exchanges: 0, discoveryDown: false };
  const encode = (value) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const transport = async (target, options) => {
    assert.equal(new URL(target).origin, issuer);
    switch (new URL(target).pathname) {
      case "/.well-known/openid-configuration":
        if (state.discoveryDown)
          return new Response("private-provider-diagnostic", {
            status: 503,
          });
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
        state.exchanges++;
        const form = new URLSearchParams(options.body);
        const expected = cases.get(form.get("code"));
        assert.ok(expected, "Token exchange must use a configured fake code");
        assert.equal(form.get("grant_type"), "authorization_code");
        assert.equal(form.get("redirect_uri"), origin + callbackPath);
        const authorization = new Headers(options.headers).get("authorization");
        const basic = /^Basic (\S+)$/.exec(authorization ?? "");
        assert.ok(basic);
        const pair = Buffer.from(basic[1], "base64")
          .toString("utf8")
          .split(":");
        const decoded = pair.map((part) =>
          decodeURIComponent(part.replaceAll("+", " ")),
        );
        assert.ok(
          decoded.length === 2 &&
            decoded[0] === clientId &&
            decoded[1] === clientSecret,
        );
        cases.delete(form.get("code"));
        if (
          createHash("sha256")
            .update(form.get("code_verifier"))
            .digest("base64url") !== expected.challenge
        )
          return Response.json({ error: "invalid_grant" }, { status: 400 });
        const now = Math.floor(Date.now() / 1000);
        const input =
          encode({
            alg: expected.algorithm ?? "RS256",
            kid: jwk.kid,
            typ: "JWT",
          }) +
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
          expected.algorithm === "RS512" ? "RSA-SHA512" : "RSA-SHA256",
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
  return {
    cases,
    state,
    transport,
    rotate() {
      ({ privateKey, publicKey } = generateKeyPairSync("rsa", {
        modulusLength: 2048,
      }));
      jwk = {
        ...publicKey.export({ format: "jwk" }),
        kid: "rotated",
        use: "sig",
        alg: "RS256",
      };
    },
  };
}
