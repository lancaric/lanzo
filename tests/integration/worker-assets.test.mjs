import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { URL } from "node:url";
import { chromium } from "playwright";
import { bundleWorker } from "../../scripts/build-worker.mjs";
import {
  fixtureFree,
  inspectWorkerArtifacts,
} from "../../scripts/worker-artifacts.mjs";
import { runtime, workerArtifact } from "./fixtures/worker-harness.mjs";
import { verifyHero } from "./hero.mjs";

const production = await workerArtifact();
const review = await workerArtifact(true);
const origin = production.config.vars.LANZO_WORKER_ORIGIN;
const staging = review.config.vars.LANZO_WORKER_ORIGIN;
const password = "synthetic-worker-test-password";
const assets = JSON.parse(
  await readFile("dist/worker/assets-manifest.json", "utf8"),
);
const asset = (pattern) =>
  Object.keys(assets).find((path) => pattern.test(path));

test("apex keeps public SSR and assets available with the database unavailable", async (t) => {
  const apex = await workerArtifact(false, "wrangler.apex-transition.json");
  const token = "a".repeat(64);
  const { worker } = runtime(t, apex, { LANZO_APEX_DB_PROBE_TOKEN: token });
  for (const [locale, text] of [
    ["sk", "Od nápadu k realizácii."],
    ["en", "Ideas into reality."],
  ]) {
    const response = await worker.dispatchFetch(`${origin}/${locale}/`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-language"), locale);
    const html = await response.text();
    assert.ok(html.includes(text));
    fixtureFree(html, locale);
  }
  const media = await worker.dispatchFetch(origin + "/media/hero.webp");
  assert.equal(media.status, 200);
  assert.match(media.headers.get("content-type"), /image\/webp/);
  await media.arrayBuffer();
  for (const path of [
    "/api/health/database",
    "/api/health/database/timeout",
    "/api/admin/session",
    "/admin/",
  ]) {
    const response = await worker.dispatchFetch(origin + path);
    assert.equal(response.status, 404);
    await response.arrayBuffer();
  }
  const unavailable = await worker.dispatchFetch(
    origin + "/api/health/database",
    {
      headers: { authorization: `Bearer ${token}` },
    },
  );
  assert.equal(unavailable.status, 503);
  assert.equal(await unavailable.text(), "database_unavailable");
  assert.match(unavailable.headers.get("cache-control"), /no-store/);
});

async function browserOrigin(t, artifact, bindings = {}) {
  const { worker, options } = runtime(t, artifact, bindings, true);
  const local = await worker.ready;
  await worker.setOptions({
    ...options,
    https: true,
    port: Number(local.port),
    bindings: { ...options.bindings, LANZO_WORKER_ORIGIN: local.origin },
  });
  assert.equal((await worker.ready).origin, local.origin);
  return local;
}

test("production artifact has only allowlisted assets and excludes both locales' demo content", async () => {
  const result = await inspectWorkerArtifacts();
  assert.ok(result.assets > 0);
  assert.throws(() => fixtureFree("Web interface example", "negative control"));
  assert.throws(() =>
    fixtureFree(
      String.raw`Uk\u00e1\u017eka webov\u00e9ho rozhrania`,
      "negative control",
    ),
  );
  assert.throws(() => fixtureFree("hosting-example-draft", "negative control"));
  assert.throws(() =>
    fixtureFree("https://demo.example/lanzo-interface/", "negative control"),
  );
  assert.match(review.script, /Web interface example/);
  assert.match(review.script, /Ukážka webového rozhrania/);
});

test("workerd Static Assets binding serves matching bytes, MIME, caching and conditional requests", async (t) => {
  const { worker } = runtime(t, production);
  for (const [pattern, mime, cache] of [
    [/^\/assets\/index-.*\.js$/, /javascript/, /immutable/],
    [/^\/assets\/index-.*\.css$/, /text\/css/, /immutable/],
    [/woff2$/, /font\/woff2/, /immutable/],
    [/^\/media\/hero\.webp$/, /image\/webp/, /max-age=3600$/],
    [/^\/media\/lanzo\.svg$/, /image\/svg\+xml/, /max-age=3600$/],
  ]) {
    const path = asset(pattern);
    assert.ok(path);
    const url = origin + path;
    const response = await worker.dispatchFetch(url, {
      headers: { "accept-encoding": "gzip, br" },
    });
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type"), mime);
    assert.match(response.headers.get("cache-control"), cache);
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.ok(bytes.equals(await readFile("dist/worker/assets" + path)));
    const etag = response.headers.get("etag");
    assert.ok(etag);
    const conditional = await worker.dispatchFetch(url, {
      headers: { "if-none-match": etag },
    });
    assert.equal(conditional.status, 304);
    assert.match(conditional.headers.get("cache-control"), cache);
    const head = await worker.dispatchFetch(url, { method: "HEAD" });
    assert.equal(head.status, 200);
    assert.match(head.headers.get("content-type"), mime);
    assert.equal((await head.arrayBuffer()).byteLength, 0);
  }
});

test("Worker serves 404s for internal artifacts and disallowed assets", async (t) => {
  const { worker } = runtime(t, production);
  for (const path of [
    "/assets/missing.js",
    "/media/not-approved.webp",
    "/media/.env",
    "/assets/index-BJd3HZMv.js.map",
    "/assets/worker.mjs",
    "/worker.mjs",
    "/prisma-postgresql.wasm",
    "/index.html",
    "/.vite/manifest.json",
    "/assets-manifest.json",
    "/production/worker.mjs",
    "/entry-server.js",
    "/.env",
    "/docs/INCREMENT_2_REPORT.md",
    "/backup.sql",
    "/project-media/123",
    "/admin/preview/123",
    "/src/content/project-fixtures.ts",
  ]) {
    const response = await worker.dispatchFetch(origin + path);
    assert.equal(response.status, 404, path);
    fixtureFree(await response.text(), path);
  }
});

test("staging gates real static assets and rejects a production/preview mix-up", async (t) => {
  const { worker } = runtime(t, review, { LANZO_STAGING_PASSWORD: password });
  const path = staging + "/media/hero.webp";
  const denied = await worker.dispatchFetch(path);
  assert.equal(denied.status, 401);
  assert.match(denied.headers.get("www-authenticate"), /^Basic /);
  assert.equal(denied.headers.get("cache-control"), "private, no-store");
  assert.equal(denied.headers.get("x-robots-tag"), "noindex");
  const headers = {
    authorization: `Basic ${Buffer.from("lanzo:" + password).toString("base64")}`,
  };
  const allowed = await worker.dispatchFetch(path, { headers });
  assert.equal(allowed.status, 200);
  assert.equal(allowed.headers.get("cache-control"), "private, no-store");
  assert.equal(allowed.headers.get("x-robots-tag"), "noindex");
  await allowed.arrayBuffer();
  const wrongOrigin = await worker.dispatchFetch(origin + "/media/hero.webp", {
    headers,
  });
  assert.equal(wrongOrigin.status, 404);
  const { worker: wrongBundle } = runtime(t, review, production.config.vars);
  assert.equal((await wrongBundle.dispatchFetch(origin + "/en/")).status, 503);
  assert.equal(
    (await wrongBundle.dispatchFetch(origin + "/media/hero.webp")).status,
    503,
  );
});

test("staging fails closed without its secret or database and leaves optional services disabled", async (t) => {
  const { worker: unconfigured } = runtime(t, review);
  for (const path of ["/sk/", "/media/hero.webp"]) {
    const response = await unconfigured.dispatchFetch(staging + path);
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("cache-control"), "no-store");
  }
  const { worker } = runtime(t, review, { LANZO_STAGING_PASSWORD: password });
  const readiness = staging + "/api/health/database";
  assert.equal((await worker.dispatchFetch(readiness)).status, 401);
  const headers = {
    authorization: `Basic ${Buffer.from("lanzo:" + password).toString("base64")}`,
  };
  const unavailable = await worker.dispatchFetch(readiness, { headers });
  assert.equal(unavailable.status, 503);
  assert.equal(unavailable.headers.get("cache-control"), "private, no-store");
  assert.equal(unavailable.headers.get("x-robots-tag"), "noindex");
  assert.equal(await unavailable.text(), "database_unavailable");
  const liveness = await worker.dispatchFetch(staging + "/api/health", {
    headers,
  });
  assert.deepEqual(await liveness.json(), { status: "ok" });
  assert.equal(
    (await worker.dispatchFetch(staging + "/api/admin/session", { headers }))
      .status,
    404,
  );
  for (const path of ["/api/contact", "/api/newsletter/subscribe"]) {
    const response = await worker.dispatchFetch(staging + path, {
      method: "POST",
      headers,
    });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "form_unavailable" });
  }
  const { worker: publicWorker } = runtime(t, production);
  assert.equal(
    (await publicWorker.dispatchFetch(origin + "/api/health/database")).status,
    404,
  );
});

test("Worker renders the published catalog only and keeps localized project SEO", async (t) => {
  const fixture = await bundleWorker(
    "tests/integration/fixtures/worker-catalog.mjs",
  );
  const { worker } = runtime(t, { ...production, ...fixture });
  for (const [locale, path, alternate] of [
    ["en", "/en/projects/worker-published/", "/sk/projekty/worker-zverejneny/"],
    ["sk", "/sk/projekty/worker-zverejneny/", "/en/projects/worker-published/"],
  ]) {
    const response = await worker.dispatchFetch(origin + path);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-language"), locale);
    const html = await response.text();
    assert.ok(html.includes('rel="canonical" href="' + origin + path + '"'));
    assert.ok(html.includes('href="' + origin + alternate + '"'));
    assert.ok(
      html.includes('property="og:url" content="' + origin + path + '"'),
    );
    assert.match(html, /"@type":"WebPage"/);
    assert.match(html, /"kind":"project"/);
    fixtureFree(html, path);
  }
  const sitemap = await worker.dispatchFetch(origin + "/sitemap.xml");
  const xml = await sitemap.text();
  assert.match(xml, /worker-published/);
  assert.match(xml, /worker-zverejneny/);
  const missing = await worker.dispatchFetch(
    origin + "/en/projects/worker-unpublished/",
  );
  assert.equal(missing.status, 404);
  const excluded = await worker.dispatchFetch(
    origin + "/sk/projekty/ukazka-rozhrania/",
  );
  assert.equal(excluded.status, 404);
  assert.equal(excluded.headers.get("content-language"), "sk");
});

test(
  "Chromium receives Worker SSR and downloads real assets, hydrates and exercises the Hero",
  { timeout: 90000 },
  async (t) => {
    const local = await browserOrigin(t, production);
    const browser = await chromium.launch({
      channel: "chromium",
      args: [
        "--ignore-certificate-errors",
        "--enable-gpu",
        "--enable-unsafe-swiftshader",
      ],
    });
    t.after(() => browser.close());

    await t.test(
      "both locales render complete HTML with JavaScript disabled",
      async () => {
        const context = await browser.newContext({ javaScriptEnabled: false });
        try {
          const page = await context.newPage();
          const response = await page.goto(local.origin + "/");
          assert.equal(response.status(), 200);
          assert.equal(page.url(), local.origin + "/sk/");
          assert.equal(
            await page.locator(".hero__slogan").textContent(),
            "Od nápadu k realizácii.",
          );
          await page.locator('summary[aria-label="Jazyk"]').click();
          await page.getByRole("link", { name: /English/ }).click();
          assert.equal(page.url(), local.origin + "/en/");
          assert.equal(
            await page.locator(".hero__slogan").textContent(),
            "Ideas into reality.",
          );
          assert.equal(
            await page
              .locator(".hero__layout")
              .evaluate((node) => globalThis.getComputedStyle(node).display),
            "grid",
          );
          assert.ok(
            await page
              .locator(".hero-artwork img")
              .evaluate((node) => node.complete && node.naturalWidth > 0),
          );
        } finally {
          await context.close();
        }
      },
    );

    await t.test(
      "hydration preserves SSR heading and enables theme controls in both languages",
      async () => {
        const page = await browser.newPage({ reducedMotion: "reduce" });
        const errors = [];
        const downloads = new Map();
        page.on("pageerror", (error) => errors.push(error.message));
        page.on("console", (message) => {
          if (["error", "warning"].includes(message.type()))
            errors.push(message.text());
        });
        page.on("response", (response) => {
          const path = new URL(response.url()).pathname;
          if (path.startsWith("/assets/"))
            downloads.set(path, response.status());
        });
        await page.addInitScript(() => {
          const observer = new globalThis.MutationObserver(() => {
            const heading = globalThis.document.querySelector("#root h1");
            if (heading) {
              globalThis.ssrHeading = heading;
              observer.disconnect();
            }
          });
          observer.observe(globalThis.document, {
            childList: true,
            subtree: true,
          });
        });
        try {
          for (const [locale, appearance, dark] of [
            ["sk", "Vzhľad", "Tmavý"],
            ["en", "Appearance", "Dark"],
          ]) {
            await page.goto(`${local.origin}/${locale}/`);
            await page.locator(`summary[aria-label="${appearance}"]`).click();
            await page.getByRole("radio", { name: dark, exact: true }).check();
            assert.equal(
              await page.locator("html").getAttribute("data-theme"),
              "dark",
            );
            assert.equal(
              await page
                .locator("#root h1")
                .evaluate((node) => node === globalThis.ssrHeading),
              true,
            );
            assert.equal(
              await page.locator("link[rel=canonical]").getAttribute("href"),
              `${origin}/${locale}/`,
            );
            assert.equal(
              await page.locator('link[hreflang="en"]').getAttribute("href"),
              origin + "/en/",
            );
            assert.equal(
              await page
                .locator('meta[property="og:url"]')
                .getAttribute("content"),
              `${origin}/${locale}/`,
            );
            assert.equal(
              JSON.parse(
                await page
                  .locator('script[type="application/ld+json"]')
                  .textContent(),
              ).inLanguage,
              locale,
            );
          }
          assert.equal(downloads.get(asset(/^\/assets\/index-.*\.js$/)), 200);
          assert.equal(downloads.get(asset(/^\/assets\/index-.*\.css$/)), 200);
          assert.deepEqual(errors, []);
          t.diagnostic(
            "Chromium hydration: 0 warnings and 0 page/console errors",
          );
        } finally {
          await page.close();
        }
      },
    );
    await t.test(
      "Chromium renders only the supplied published project paths",
      async (t) => {
        const fixture = await bundleWorker(
          "tests/integration/fixtures/worker-catalog.mjs",
        );
        const catalogOrigin = await browserOrigin(t, {
          ...production,
          ...fixture,
        });
        const page = await browser.newPage({ javaScriptEnabled: false });
        try {
          for (const [path, title] of [
            ["/en/projects/worker-published/", "Worker publication test"],
            ["/sk/projekty/worker-zverejneny/", "Skúška publikovania Workera"],
          ]) {
            assert.equal(
              (await page.goto(catalogOrigin.origin + path)).status(),
              200,
            );
            assert.equal(await page.locator("main h1").textContent(), title);
          }
          for (const path of [
            "/en/projects/worker-unpublished/",
            "/sk/projekty/ukazka-rozhrania/",
            "/en/projects/interface-example/",
          ]) {
            assert.equal(
              (await page.goto(catalogOrigin.origin + path)).status(),
              404,
            );
            fixtureFree(await page.content(), path);
          }
          assert.equal(
            (
              await page.goto(local.origin + "/en/projects/worker-published/")
            ).status(),
            404,
          );
        } finally {
          await page.close();
        }
      },
    );
    await t.test(
      "Chromium renders and hydrates authenticated staging in both locales",
      async () => {
        const stagingLocal = await browserOrigin(t, review, {
          LANZO_STAGING_PASSWORD: password,
        });
        const page = await browser.newPage({
          httpCredentials: { username: "lanzo", password },
          reducedMotion: "reduce",
        });
        try {
          const home = await page.goto(stagingLocal.origin + "/");
          assert.equal(home.status(), 200);
          assert.equal(page.url(), stagingLocal.origin + "/sk/");
          for (const [locale, appearance, dark, project] of [
            ["sk", "Vzhľad", "Tmavý", "/sk/projekty/ukazka-rozhrania/"],
            ["en", "Appearance", "Dark", "/en/projects/interface-example/"],
          ]) {
            assert.equal(
              (await page.goto(`${stagingLocal.origin}/${locale}/`)).status(),
              200,
            );
            await page.locator(`summary[aria-label="${appearance}"]`).click();
            await page.getByRole("radio", { name: dark, exact: true }).check();
            assert.equal(
              await page.locator("html").getAttribute("data-theme"),
              "dark",
            );
            const response = await page.goto(stagingLocal.origin + project);
            assert.equal(response.status(), 200);
            assert.equal(response.headers()["content-language"], locale);
            assert.equal(response.headers()["x-robots-tag"], "noindex");
            assert.ok(await page.locator("main h1").textContent());
          }
          assert.equal(
            (
              await page.goto(stagingLocal.origin + "/en/projects/unknown/")
            ).status(),
            404,
          );
        } finally {
          await page.close();
        }
      },
    );
    await verifyHero(t, browser, local.origin);
  },
);
