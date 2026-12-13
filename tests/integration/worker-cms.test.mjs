import { readFile } from "node:fs/promises";
import { createMedia } from "../../apps/api/dist/database/media-store.js";
import { normalizeImage } from "../../apps/api/dist/database/media.js";
import { saveTestimonialDraft } from "../../apps/api/dist/database/content.js";
import { databaseCode } from "../../apps/api/dist/database/client.js";
import { verifyEditorialWorkflow } from "./worker-editorial.mjs";
import { processLocalImage } from "../../scripts/local-image-processor.mjs";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";
import { test } from "node:test";
import { URL } from "node:url";
import { Miniflare } from "miniflare";
import { createDatabase } from "../../apps/api/dist/database/client.js";
import { bundleWorker } from "../../scripts/build-worker.mjs";
import { makeAssetManifest } from "../../scripts/worker-artifacts.mjs";
import { disposablePostgres } from "./disposable-postgres.mjs";
import { workerArtifact, workerOptions } from "./fixtures/worker-harness.mjs";
import { verifyAdminAuth } from "./admin-auth.mjs";

test("local CMS through workerd and disposable PostgreSQL", async (t) => {
  const urls = await disposablePostgres(t);
  const owner = createDatabase(urls.owner);
  const app = createDatabase(urls.app);
  t.after(() => Promise.all([owner.$disconnect(), app.$disconnect()]));
  const issuer = "https://issuer.lanzo.test";
  const subject = "worker-owner";
  const { id: actor } = await owner.adminUser.create({
    data: { identityIssuer: issuer, identitySubject: subject },
  });
  const { config } = await workerArtifact();
  const bundle = await bundleWorker(
    "tests/integration/fixtures/worker-cms.mjs",
    {
      manifest: await makeAssetManifest(),
    },
  );
  const options = workerOptions(
    { config, ...bundle },
    {
      LANZO_SITE_MODE: "local",
      LANZO_WORKER_ORIGIN: "https://localhost",
      LANZO_ADMIN_ORIGIN: "https://localhost",
      LANZO_OIDC_ISSUER: issuer,
      LANZO_OIDC_CLIENT_ID: "lanzo-integration",
      LANZO_OIDC_CLIENT_SECRET: "integration-only",
      LANZO_OIDC_REQUIRED_ACR: "test-mfa",
      LANZO_OIDC_ID_TOKEN_ALG: "RS256",
    },
    () => {
      throw new Error("Unexpected outbound request");
    },
  );
  const target = new URL(urls.app);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/lanzo_phase5_disposable");
  options.hyperdrives = { HYPERDRIVE: urls.app + "?sslmode=disable" };
  await verifyAdminAuth(
    t,
    app,
    owner,
    { issuer, subject, actor },
    async (transport) => {
      const worker = new Miniflare({
        ...options,
        https: true,
        r2Buckets: ["MEDIA_BUCKET"],
        serviceBindings: {
          IMAGE_PROCESSOR: processLocalImage,
          MOCK_OIDC: async (req) => {
            assert.equal(new URL(req.url).origin, issuer);
            return transport(req.url, {
              headers: req.headers,
              body: await req.text(),
            });
          },
        },
      });
      t.after(() => worker.dispose());
      return {
        base: "https://localhost",
        fetch: (url, init) => worker.dispatchFetch(url, init),
      };
    },
    verifyEditorialWorkflow,
  );
  await t.test(
    "media deletion survives a failed object removal and blocks new historical references",
    async () => {
      const { id: editor } = await owner.adminUser.create({
        data: { identityIssuer: issuer, identitySubject: "cleanup-owner" },
      });
      const objects = new Map();
      let failRemoval = true;
      const store = {
        async put(key, data) {
          objects.set(key, data);
        },
        async get(key) {
          return objects.get(key) ?? null;
        },
        async remove(key) {
          if (failRemoval && !key.endsWith(".thumb.webp"))
            throw new Error("local storage failure");
          objects.delete(key);
        },
      };
      const media = createMedia(store, normalizeImage);
      const image = await media.upload(
        app,
        editor,
        await readFile("apps/web/public/media/workspace.webp"),
        "image/webp",
      );
      // Previously validated files may only have the full WebP.
      objects.delete(image.id + ".thumb.webp");
      assert.deepEqual(
        await media.read(app, image.id, true, true),
        objects.get(image.id + ".webp"),
      );
      await assert.rejects(app.mediaAsset.delete({ where: { id: image.id } }));
      await assert.rejects(
        media.remove(app, editor, image.id, image.version),
        /local storage failure/,
      );
      const pending = await app.mediaAsset.findUniqueOrThrow({
        where: { id: image.id },
      });
      assert.equal(pending.state, "deleting");
      await assert.rejects(
        app.mediaAsset.update({
          where: { id: image.id },
          data: { state: "restricted" },
        }),
        (err) => databaseCode(err) === "LZ409",
      );
      await assert.rejects(
        media.read(app, image.id, true),
        (err) => err.status === 404,
      );
      const draft = await saveTestimonialDraft(
        app,
        editor,
        {
          id: (await app.testimonial.create({ data: {} })).id,
          locale: "en",
          version: 0,
          draftId: null,
        },
        {
          quoteText: "",
          authorName: "",
          authorContext: null,
          portraitMediaId: null,
          approvalReference: null,
        },
      );
      await assert.rejects(
        app.testimonialRevision.update({
          where: { id: draft.draftId },
          data: { portraitMediaId: image.id },
        }),
        (err) => databaseCode(err) === "LZ409",
      );
      failRemoval = false;
      await media.remove(app, editor, image.id, pending.version);
      assert.equal(objects.size, 0);
      assert.equal(await app.mediaAsset.count({ where: { id: image.id } }), 0);
    },
  );
  await app.$disconnect();
  async function expectDisconnected() {
    for (let retry = 0; ; retry++) {
      const [row] =
        await owner.$queryRaw`SELECT count(*)::int AS sessions FROM pg_stat_activity WHERE usename='test_app' AND datname=current_database()`;
      if (row.sessions === 0) break;
      assert.ok(retry < 80, "Worker retained an application connection");
      await delay(25);
    }
  }
  await expectDisconnected();
  const invalid = new Miniflare({
    ...options,
    bindings: { ...options.bindings, LANZO_OIDC_ID_TOKEN_ALG: "none" },
    serviceBindings: {
      MOCK_OIDC: () => {
        throw new Error("Unexpected discovery");
      },
    },
  });
  t.after(() => invalid.dispose());
  const denied = await invalid.dispatchFetch(
    "https://localhost/api/admin/auth/start",
  );
  assert.equal(denied.status, 503);
  assert.equal(await denied.text(), "CMS unavailable");
  const wrongCredentials = new URL(target);
  wrongCredentials.password = "synthetic-invalid";
  const offline = new Miniflare({
    ...options,
    hyperdrives: { HYPERDRIVE: wrongCredentials.href },
    serviceBindings: {
      MOCK_OIDC: () => {
        throw new Error("Unexpected discovery");
      },
    },
  });
  t.after(() => offline.dispose());
  const unavailable = await offline.dispatchFetch(
    "https://localhost/api/admin/session",
    { headers: { Cookie: "__Host-lanzo-admin=" + "a".repeat(43) } },
  );
  assert.equal(unavailable.status, 503);
  assert.equal(unavailable.headers.get("cache-control"), "private, no-store");
  assert.equal(unavailable.headers.get("referrer-policy"), "no-referrer");
  assert.equal(unavailable.headers.get("x-robots-tag"), "noindex");
  assert.deepEqual(await unavailable.json(), {
    error: { code: "database_unavailable" },
  });
  await expectDisconnected();
});
