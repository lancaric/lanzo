import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";
import { localIssuer } from "../../scripts/local-oidc.mjs";
import { once } from "node:events";
import { createServer } from "node:http";
import { URL } from "node:url";
import express from "../../apps/api/node_modules/express/index.js";
import { adminApi } from "../../apps/api/dist/admin/api.js";
import { digest, sessionCookie } from "../../apps/api/dist/admin/sessions.js";

const clientId = "lanzo-integration";
const acr = "test-mfa";
const callbackPath = "/api/admin/auth/callback";

export async function verifyAdminAuth(
  t,
  database,
  owner,
  identity,
  workerRuntime,
  onAuthenticated,
) {
  const origin = workerRuntime
    ? "https://localhost"
    : "https://admin.lanzo.test";
  await t.test(
    "OIDC uses bound one-time PKCE flow, validates signed claims and revokes sessions",
    async (t) => {
      const { issuer, subject, actor } = identity;
      const provider = localIssuer({
        origin,
        issuer,
        subject,
        clientId,
        clientSecret: "integration-only",
        acr,
      });
      const { transport, cases } = provider;
      let { base, fetch } = workerRuntime
        ? await workerRuntime(transport)
        : await nodeRuntime();
      async function nodeRuntime() {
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
        return {
          base: "http://127.0.0.1:" + server.address().port,
          fetch: globalThis.fetch,
        };
      }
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
        assert.match(cookie, /Max-Age=300(?:;|$)/);
        assert.match(cookie, /Secure/);
        assert.match(cookie, /HttpOnly/);
        assert.match(cookie, /SameSite=Lax/);
        assert.match(cookie, /Path=\/(?:;|$)/);
        assert.doesNotMatch(cookie, /Domain=/i);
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
        assert.match(cookie, /Path=\/(?:;|$)/);
        assert.doesNotMatch(cookie, /Domain=/i);
        return cookie.split(";")[0];
      }
      if (workerRuntime) {
        const denied = await fetch(origin + "/admin/");
        assert.equal(denied.status, 401);
        assert.doesNotMatch(await denied.text(), /lanzo-editor/);
      }
      if (workerRuntime) {
        async function failure(response, status, code) {
          assert.equal(response.status, status);
          assert.deepEqual(await response.json(), { error: { code } });
          assert.equal(
            response.headers.get("cache-control"),
            "private, no-store",
          );
          assert.equal(response.headers.get("x-robots-tag"), "noindex");
          assert.equal(response.headers.get("referrer-policy"), "no-referrer");
        }
        provider.state.discoveryDown = true;
        await failure(
          await fetch(base + "/api/admin/auth/start"),
          503,
          "oidc_unavailable",
        );
        provider.state.discoveryDown = false;
        const malformed = await begin("malformed");
        for (const query of [
          "code=x",
          "state=" + malformed.state,
          "state=invalid&code=x",
          "state=" + malformed.state + "&code=x&code=y",
        ]) {
          await failure(
            await fetch(base + callbackPath + "?" + query, {
              headers: { Cookie: malformed.cookie },
            }),
            400,
            "invalid_oidc_callback",
          );
        }
        await owner.adminSignInAttempt.updateMany({
          where: { state: malformed.state },
          data: { expiresAt: new Date(0) },
        });
        await failure(await run(malformed), 400, "invalid_oidc_callback");
        await failure(
          await run(await begin("missing-acr", { acr: undefined })),
          403,
          "admin_access_denied",
        );
        const pkce = await begin("pkce");
        cases.get("pkce").challenge = "different-challenge";
        await failure(await run(pkce), 401, "oidc_sign_in_failed");
        const alg = await begin("alg");
        cases.get("alg").algorithm = "RS512";
        await failure(await run(alg), 401, "oidc_sign_in_failed");
        const azp = await run(await begin("azp", { azp: "wrong" }));
        assert.ok([401, 403].includes(azp.status));
        await failure(
          azp,
          azp.status,
          azp.status === 401 ? "oidc_sign_in_failed" : "admin_access_denied",
        );
        const old = session(await run(await begin("before-key-rotation")));
        provider.rotate();
        const secondOwner = await owner.adminUser.create({
          data: { identityIssuer: issuer, identitySubject: "second-owner" },
        });
        const otherCookie = session(
          await run(
            await begin("second-owner", { sub: secondOwner.identitySubject }),
          ),
        );
        const tokenOf = (cookie) => digest(cookie.split("=")[1]);
        const oldSession = await owner.adminSession.findUniqueOrThrow({
          where: { tokenDigest: tokenOf(old) },
        });
        assert.equal(
          oldSession.expiresAt - oldSession.createdAt,
          8 * 60 * 60_000,
        );
        assert.equal(
          oldSession.idleExpiresAt - oldSession.createdAt,
          30 * 60_000,
        );
        let reads;
        await owner.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT id FROM admin_session WHERE token_digest IN (${tokenOf(old)}, ${tokenOf(otherCookie)}) FOR UPDATE`;
          reads = Promise.all(
            [old, otherCookie, old, otherCookie].map(async (cookie) => {
              const response = await admin("/session", cookie);
              assert.equal(response.status, 200);
              return response.json();
            }),
          );
          await waitForRefresh(tx, 4);
        });
        const results = await reads;
        assert.deepEqual(
          results.map((r) => r.adminId),
          [actor, secondOwner.id, actor, secondOwner.id],
        );
        assert.equal(
          (
            await admin("/auth/logout", old, {
              method: "POST",
              headers: { Origin: origin, "X-CSRF-Token": results[1].csrfToken },
            })
          ).status,
          403,
        );
        const refreshed = await owner.adminSession.findUniqueOrThrow({
          where: { id: oldSession.id },
        });
        assert.ok(
          refreshed.lastSeenAt > oldSession.lastSeenAt &&
            refreshed.idleExpiresAt > oldSession.idleExpiresAt,
        );
        async function waitForRefresh(tx, expected = 1) {
          for (let tries = 0; tries < 80; tries++) {
            await tx.$executeRaw`SELECT pg_stat_clear_snapshot()`;
            const [row] =
              await tx.$queryRaw`SELECT count(*)::int AS waiting FROM pg_stat_activity WHERE datname=current_database() AND usename='test_app' AND wait_event_type='Lock' AND query LIKE '%UPDATE admin_session AS session%'`;
            if (row.waiting >= expected) return;
            await delay(25);
          }
          assert.fail("Refresh never waited for the revoking transaction");
        }
        let abortedRead;
        await owner.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT id FROM admin_session WHERE id=${oldSession.id}::uuid FOR UPDATE`;
          abortedRead = admin("/session", old, {
            headers: { "x-test-deadline": "1" },
          });
          await waitForRefresh(tx);
          await delay(800);
        });
        assert.equal((await abortedRead).status, 503);
        const afterAbort = await owner.adminSession.findUniqueOrThrow({
          where: { id: oldSession.id },
        });
        assert.equal(+afterAbort.lastSeenAt, +refreshed.lastSeenAt);
        assert.equal(+afterAbort.idleExpiresAt, +refreshed.idleExpiresAt);
        // Hold the revocation uncommitted until pg_stat_activity confirms a blocked refresh.
        let blockedRead;
        await owner.$transaction(async (tx) => {
          await tx.adminSession.update({
            where: { id: oldSession.id },
            data: { revokedAt: new Date() },
          });
          blockedRead = admin("/session", old);
          await waitForRefresh(tx);
        });
        assert.equal((await blockedRead).status, 401);
        assert.equal((await admin("/session", otherCookie)).status, 200);
        const past = new Date(Date.now() - 60_000);
        await owner.adminSession.update({
          where: { tokenDigest: tokenOf(otherCookie) },
          data: {
            createdAt: past,
            lastSeenAt: past,
            idleExpiresAt: past,
            expiresAt: past,
          },
        });
        assert.equal((await admin("/session", otherCookie)).status, 401);
        // A fresh isolate gives the common Node/Worker matrix its full login quota.
        ({ base, fetch } = await workerRuntime(transport));
        provider.state.exchanges = 0;
      }
      const first = await begin("valid", { azp: clientId });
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
      assert.equal(provider.state.exchanges, 0);
      const loggedIn = await run(first);
      assert.equal(loggedIn.status, 303);
      assert.equal(loggedIn.headers.get("location"), origin + "/admin/");
      assert.match(loggedIn.headers.get("cache-control"), /no-store/);
      assert.equal(loggedIn.headers.get("referrer-policy"), "no-referrer");
      let active = session(loggedIn);
      if (workerRuntime) {
        const editor = await fetch(origin + "/admin/", {
          headers: { Cookie: active },
        });
        assert.equal(editor.status, 200);
        const html = await editor.text();
        assert.match(html, /id="lanzo-editor"/);
        const script = html.match(
          /<script[^>]+src="(\/assets\/[^"]+\.js)"/,
        )?.[1];
        assert.ok(script);
        const js = await fetch(origin + script);
        assert.equal(js.status, 200);
        assert.match(js.headers.get("content-type"), /javascript/);
      }
      assert.equal((await run(first)).status, 400);
      assert.equal(provider.state.exchanges, 1);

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
        assert.deepEqual(await invalid.json(), {
          error: {
            code:
              status === 401 ? "oidc_sign_in_failed" : "admin_access_denied",
          },
        });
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
      if (onAuthenticated)
        await onAuthenticated({
          fetch,
          origin,
          cookie: active,
          csrf: csrfToken,
        });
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
      for (const headers of [
        { Origin: origin },
        { "X-CSRF-Token": csrfToken },
      ]) {
        assert.equal(
          (await admin("/auth/logout", active, { method: "POST", headers }))
            .status,
          403,
        );
      }
      assert.equal(
        (await admin("/session", active, { method: "HEAD" })).status,
        200,
      );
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
