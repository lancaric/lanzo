import { randomBytes } from "node:crypto";
import { once } from "node:events";
import process from "node:process";
import { URL } from "node:url";
import { chromium } from "playwright";
import { Miniflare } from "miniflare";
import { createDatabase } from "../apps/api/dist/database/client.js";
import { bundleWorker } from "./build-worker.mjs";
import { makeAssetManifest } from "./worker-artifacts.mjs";
import { processLocalImage } from "./local-image-processor.mjs";
import { localIssuer } from "./local-oidc.mjs";
import { disposablePostgres } from "../tests/integration/disposable-postgres.mjs";
import {
  workerArtifact,
  workerOptions,
} from "../tests/integration/fixtures/worker-harness.mjs";

const origin = "https://localhost:8789";
const issuer = "https://issuer.lanzo.test";
const clientId = "local-editor";
const clientSecret = randomBytes(32).toString("hex");
const subject = "local-editor-owner";
const acr = "local-test-mfa";
const provider = localIssuer({
  issuer,
  origin,
  clientId,
  clientSecret,
  subject,
  acr,
});
const check = process.argv.includes("--check");
const cleanup = [];
const shutdown = Promise.withResolvers();
process.once("SIGINT", shutdown.resolve);
process.once("SIGTERM", shutdown.resolve);
try {
  const urls = await disposablePostgres({ after: (fn) => cleanup.push(fn) });
  const db = createDatabase(urls.owner);
  try {
    await db.adminUser.create({
      data: { identityIssuer: issuer, identitySubject: subject },
    });
  } finally {
    await db.$disconnect();
  }
  const { config } = await workerArtifact();
  const bundle = await bundleWorker("apps/api/src/local-cms-worker.ts", {
    manifest: await makeAssetManifest(),
  });
  const options = workerOptions(
    { config, ...bundle },
    {
      LANZO_SITE_MODE: "local",
      LANZO_WORKER_ORIGIN: origin,
      LANZO_ADMIN_ORIGIN: origin,
      LANZO_OIDC_ISSUER: issuer,
      LANZO_OIDC_CLIENT_ID: clientId,
      LANZO_OIDC_CLIENT_SECRET: clientSecret,
      LANZO_OIDC_ID_TOKEN_ALG: "RS256",
      LANZO_OIDC_REQUIRED_ACR: acr,
    },
    () => new globalThis.Response(null, { status: 502 }),
  );
  const worker = new Miniflare({
    ...options,
    https: true,
    port: 8789,
    r2Buckets: ["MEDIA_BUCKET"],
    hyperdrives: { HYPERDRIVE: urls.app + "?sslmode=disable" },
    serviceBindings: {
      IMAGE_PROCESSOR: processLocalImage,
      MOCK_OIDC: async (req) =>
        provider.transport(req.url, {
          body: await req.text(),
          headers: req.headers,
        }),
    },
  });
  cleanup.push(() => worker.dispose());
  await worker.ready;
  const browser = await chromium.launch({
    channel: "chromium",
    headless: check,
  });
  cleanup.push(() => browser.close());
  const context = await browser.newContext({ ignoreHTTPSErrors: true });
  // Only this disposable browser can authorize a mock code. Ordinary requests
  // to the local Worker must still pass the real callback and session checks.
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname !== "/api/admin/auth/start") return route.continue();
    const start = await context.request.get(origin + url.pathname, {
      maxRedirects: 0,
    });
    if (start.status() !== 303) return route.fulfill({ response: start });
    const authorize = new URL(start.headers().location);
    if (
      authorize.origin !== issuer ||
      authorize.pathname !== "/authorize" ||
      authorize.searchParams.get("redirect_uri") !==
        origin + "/api/admin/auth/callback" ||
      authorize.searchParams.get("client_id") !== clientId ||
      authorize.searchParams.get("code_challenge_method") !== "S256"
    )
      return route.abort();
    const code = randomBytes(32).toString("base64url");
    provider.cases.set(code, {
      challenge: authorize.searchParams.get("code_challenge"),
      nonce: authorize.searchParams.get("nonce"),
    });
    const callback = new URL("/api/admin/auth/callback", origin);
    callback.searchParams.set("code", code);
    callback.searchParams.set("state", authorize.searchParams.get("state"));
    return route.fulfill({
      status: 303,
      headers: { location: callback.href, "cache-control": "no-store" },
    });
  });
  const page = await context.newPage();
  const entry = await page.goto(origin + "/api/admin/auth/start");
  if (entry?.status() !== 200 || new URL(page.url()).pathname !== "/admin/")
    throw new Error("Local OIDC login failed with HTTP " + entry?.status());
  await page.getByRole("heading", { name: "Overview" }).waitFor();
  if (check) {
    const { checkBrowserEditorial } =
      await import("../tests/integration/browser-editorial.mjs");
    await checkBrowserEditorial(page, origin);
    globalThis.console.log(
      "Signed browser login, media, SK/EN preview, publication and unpublication passed.",
    );
  } else {
    globalThis.console.log(
      "Disposable LANZO editor is open. Close Chromium or press Ctrl+C to remove its local data.",
    );
    await Promise.race([
      shutdown.promise,
      once(browser, "disconnected"),
      once(page, "close"),
    ]);
  }
} finally {
  try {
    for (const dispose of cleanup.reverse()) {
      try {
        await dispose();
      } catch {
        process.exitCode = 1;
        globalThis.console.error("Local CMS cleanup failed");
      }
    }
  } finally {
    process.removeListener("SIGINT", shutdown.resolve);
    process.removeListener("SIGTERM", shutdown.resolve);
  }
}
