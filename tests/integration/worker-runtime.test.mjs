import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { bundleWorker } from "../../scripts/build-worker.mjs";
import {
  runtime as startWorker,
  workerArtifact,
} from "./fixtures/worker-harness.mjs";
const publicOrigin = "https://lanzo.sk";
const stagingOrigin = "https://staging.lanzo.sk";
const stagingPassword = "synthetic-worker-test-password";

const proof = await workerArtifact();
const preview = await workerArtifact(true);
const probe = {
  ...proof,
  ...(await bundleWorker("tests/integration/fixtures/worker-probe.mjs")),
};
const runtime = (t, artifact = proof, bindings = {}) =>
  startWorker(t, artifact, bindings).worker;

test("Worker bundle uses the real SSR entry and pinned adapter without native services", async () => {
  const paths = JSON.parse(
    await readFile("dist/worker/production/inputs.json", "utf8"),
  );
  const inputs = paths.map((path) => path.replaceAll("\\", "/"));
  for (const path of inputs) {
    assert.doesNotMatch(
      path,
      /(?:^tests\/|(?:local-cms-worker|media-store|worker-media)\.ts$|(?:local-oidc|local-image-processor)\.mjs$|\/node_modules\/(?:openid-client|oauth4webapi)\/)/,
    );
  }
  assert.ok(inputs.includes("apps/web/dist/server/entry-server.js"));
  assert.ok(inputs.includes("apps/web/dist/client/index.html"));
  assert.ok(inputs.some((path) => path.includes("react-dom/server.edge.js")));
  assert.ok(inputs.includes("apps/api/src/database/worker.ts"));
  assert.ok(inputs.includes("apps/api/src/generated/prisma/client.ts"));
  assert.ok(
    inputs.some((path) => path.includes("node_modules/@prisma/adapter-pg/")),
  );
  assert.equal(
    inputs.filter((path) =>
      /(?:apps\/api\/src\/(?:server\.ts|web-runtime\.ts|admin\/|database\/media\.ts)|node_modules\/(?:vite|sharp|pg-native)\/|wasm-base64)/.test(
        path,
      ),
    ).length,
    0,
  );
});

test("workerd routes HTTP to the shared Express middleware", async (t) => {
  const worker = runtime(t);
  const health = await worker.dispatchFetch(publicOrigin + "/api/health");
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { status: "ok" });
  assert.equal(health.headers.get("x-powered-by"), null);
  assert.equal(health.headers.get("x-content-type-options"), "nosniff");
  assert.equal(health.headers.get("x-robots-tag"), "noindex");
  assert.equal(health.headers.get("cache-control"), "no-store");

  const unknown = await worker.dispatchFetch(publicOrigin + "/api/unknown");
  assert.equal(unknown.status, 404);
  assert.deepEqual(await unknown.json(), { error: "Not found" });
  const admin = await worker.dispatchFetch(publicOrigin + "/api/admin/session");
  assert.equal(admin.status, 404);
  assert.equal(admin.headers.get("x-robots-tag"), "noindex");
  for (const path of [
    "/api/admin/auth/start",
    "/api/admin/auth/callback",
    "/api/admin/dashboard",
    "/api/admin/media",
    "/api/admin/taxonomy",
    "/admin/",
    "/admin/preview/unknown",
    "/project-media/00000000-0000-4000-8000-000000000001",
  ]) {
    const response = await worker.dispatchFetch(publicOrigin + path, {
      redirect: "manual",
    });
    assert.equal(response.status, 404);
    assert.doesNotMatch(
      await response.text(),
      /id="lanzo-editor"|__Host-lanzo-admin/,
    );
  }
  assert.doesNotMatch(
    proof.script,
    /issuer\.lanzo\.test|integration-only|MOCK_OIDC|oidc_sign_in_failed|processor\.local|IMAGE_PROCESSOR|MEDIA_BUCKET/,
  );
  for (const route of ["/api/contact", "/api/newsletter/subscribe"]) {
    const disabled = await worker.dispatchFetch(publicOrigin + route, {
      method: "POST",
      body: "{unparsed",
      headers: { "content-type": "application/json" },
    });
    assert.equal(disabled.status, 503);
    assert.deepEqual(await disabled.json(), { error: "form_unavailable" });
    assert.equal(disabled.headers.get("cache-control"), "no-store");
  }
});

test("workerd renders the existing localized React HTML, redirects, sitemap and 404s", async (t) => {
  const worker = runtime(t);
  for (const [locale, slogan] of [
    ["sk", "Od nápadu k realizácii."],
    ["en", "Ideas into reality."],
  ]) {
    const response = await worker.dispatchFetch(`${publicOrigin}/${locale}/`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-language"), locale);
    assert.equal(response.headers.get("cache-control"), "no-store");
    const html = await response.text();
    assert.ok(
      html.includes(`<html lang="${locale}">`) && html.includes(slogan),
    );
    assert.ok(
      html.includes(
        'rel="canonical" href="' + publicOrigin + "/" + locale + '/"',
      ),
    );
    assert.match(html, /\/media\/hero(?:-small)?\.webp/);
    assert.doesNotMatch(html, /<!--lanzo-app-->|Web interface example/);
  }
  const redirect = await worker.dispatchFetch(
    publicOrigin + "/?source=worker",
    { redirect: "manual" },
  );
  assert.equal(redirect.status, 308);
  assert.equal(redirect.headers.get("location"), "/sk/?source=worker");
  const head = await worker.dispatchFetch(publicOrigin + "/en/", {
    method: "HEAD",
  });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), "");
  const sitemap = await worker.dispatchFetch(publicOrigin + "/sitemap.xml");
  assert.equal(sitemap.status, 200);
  const xml = await sitemap.text();
  assert.ok(
    xml.includes(publicOrigin + "/sk/") && xml.includes(publicOrigin + "/en/"),
  );
  assert.doesNotMatch(xml, /interface-example/);
  const fixture = await worker.dispatchFetch(
    publicOrigin + "/en/projects/interface-example/",
  );
  assert.equal(fixture.status, 404);
  assert.equal(fixture.headers.get("content-language"), "en");
  assert.equal(fixture.headers.get("x-robots-tag"), "noindex");
  assert.doesNotMatch(
    await fixture.text(),
    /Web interface example|demo\.example/,
  );
});

test("staging gate protects fixtures and rejects alternate origins", async (t) => {
  const worker = runtime(t, preview, {
    LANZO_SITE_MODE: "staging",
    LANZO_WORKER_ORIGIN: stagingOrigin,
    LANZO_STAGING_PASSWORD: stagingPassword,
  });
  const blockedOrigin = await worker.dispatchFetch(
    "https://alternate.example/en/",
    {
      headers: { "x-forwarded-host": "staging.lanzo.sk" },
    },
  );
  assert.equal(blockedOrigin.status, 404);
  const path = stagingOrigin + "/en/projects/interface-example/";
  const denied = await worker.dispatchFetch(path);
  assert.equal(denied.status, 401);
  assert.match(denied.headers.get("www-authenticate"), /^Basic /);
  assert.equal(denied.headers.get("x-robots-tag"), "noindex");
  assert.equal(denied.headers.get("cache-control"), "private, no-store");
  const auth = {
    authorization: `Basic ${Buffer.from("lanzo:" + stagingPassword).toString("base64")}`,
  };
  const allowed = await worker.dispatchFetch(path, { headers: auth });
  assert.equal(allowed.status, 200);
  assert.equal(allowed.headers.get("x-robots-tag"), "noindex");
  assert.match(await allowed.text(), /Web interface example/);
  const robots = await worker.dispatchFetch(stagingOrigin + "/robots.txt");
  assert.equal(robots.status, 200);
  assert.match(await robots.text(), /Disallow: \//);
});

test("Worker rejects invalid bindings without exposing values", async (t) => {
  for (const bindings of [
    { LANZO_SITE_MODE: "staging" },
    { LANZO_WORKER_ORIGIN: "invalid URL" },
    { LANZO_WORKER_ORIGIN: publicOrigin + "/extra" },
  ]) {
    const worker = runtime(t, proof, bindings);
    const response = await worker.dispatchFetch(publicOrigin + "/api/health");
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(await response.text(), "Worker unavailable");
  }
});

test("overlapping workerd requests keep ALS and Express locals isolated through raw bodies and awaits", async (t) => {
  const worker = runtime(t, probe);
  const ids = new Set();
  const inflight = await Promise.all(
    Array.from({ length: 10 }, async (_, index) => {
      const body = Uint8Array.of(index, 0, 255);
      const cookie = `caller=${index}`;
      const response = await worker.dispatchFetch(
        publicOrigin + "/api/admin/runtime-probe",
        {
          method: "POST",
          body,
          headers: { "content-type": "application/octet-stream", cookie },
        },
      );
      assert.equal(response.status, 200);
      const result = await response.json();
      assert.ok(result.sameScope, "ALS store and response locals must agree");
      assert.match(result.scope, /^[0-9a-f-]{36}$/);
      assert.equal(result.before, result.scope);
      assert.equal(result.after, result.scope);
      assert.equal(result.body, Buffer.from(body).toString("hex"));
      assert.equal(result.cookie, cookie);
      assert.equal(response.headers.get("x-robots-tag"), "noindex");
      const cookies = response.headers.getSetCookie();
      assert.equal(cookies.length, 2);
      assert.match(cookies[0], /^probe-one=one;.*HttpOnly.*Secure/);
      assert.match(cookies[1], /^probe-two=two;.*Secure.*SameSite=Lax/);
      ids.add(result.scope);
      return result.activeAtStart;
    }),
  );
  assert.equal(ids.size, 10);
  assert.ok(Math.max(...inflight) >= 2, "Requests must overlap in one isolate");
  const health = await worker.dispatchFetch(publicOrigin + "/api/health");
  assert.equal(health.status, 200);
});

test("Express maps typed and unexpected errors through the Worker bridge and recovers", async (t) => {
  const worker = runtime(t, probe);
  const route = publicOrigin + "/api/admin/runtime-probe";
  const options = {
    method: "POST",
    body: Uint8Array.of(0, 255),
    headers: { "content-type": "application/octet-stream" },
  };
  const typed = await worker.dispatchFetch(route + "?error=known", options);
  assert.equal(typed.status, 422);
  assert.equal(await typed.text(), "probe_rejected");
  const unexpected = await worker.dispatchFetch(
    route + "?error=unexpected",
    options,
  );
  assert.equal(unexpected.status, 500);
  assert.equal(unexpected.headers.get("x-robots-tag"), "noindex");
  assert.equal(await unexpected.text(), "Internal server error");
  const next = await worker.dispatchFetch(route, options);
  assert.equal(next.status, 200);
  const result = await next.json();
  assert.equal(result.sameScope, true);
  assert.equal(result.activeAtStart, 1);
});
