import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { request } from "node:http";
import { createServer } from "node:net";
import { performance } from "node:perf_hooks";
import { test } from "node:test";
import { setTimeout } from "node:timers/promises";
import { URL } from "node:url";
import { Miniflare } from "miniflare";
import { createDatabase } from "../../apps/api/dist/database/client.js";
import { bundleWorker } from "../../scripts/build-worker.mjs";
import { disposablePostgres } from "./disposable-postgres.mjs";
import { workerArtifact, workerModules } from "./fixtures/worker-harness.mjs";

const origin = "https://lanzo.sk";
const route = "/api/admin/database-proof";
const probe = await bundleWorker(
  "tests/integration/fixtures/worker-database.mjs",
);
const artifact = await workerArtifact();

function start(t, url, bundle = probe) {
  let outbound = 0;
  const options = {
    ...workerModules(bundle),
    compatibilityDate: artifact.config.compatibility_date,
    compatibilityFlags: artifact.config.compatibility_flags,
    host: "127.0.0.1",
    outboundService() {
      outbound++;
      return new globalThis.Response(null, { status: 502 });
    },
    hyperdrives: url ? { HYPERDRIVE: url } : {},
    bindings: artifact.config.vars,
  };
  const worker = new Miniflare(options);
  t.after(async () => {
    await worker.dispose();
    assert.equal(outbound, 0);
  });
  return { worker, options };
}

async function eventually(check, message) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (await check()) return;
    await setTimeout(25);
  }
  assert.fail(message);
}

async function activity(owner) {
  return owner.$queryRaw`
    SELECT pid, state, query FROM pg_stat_activity
    WHERE datname = current_database() AND usename = 'test_app'
  `;
}

async function dbResponse(worker, path = "", body) {
  return await worker.dispatchFetch(
    origin + route + path,
    body
      ? {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        }
      : undefined,
  );
}

async function expectStatus(response, status) {
  const body = await response.text();
  assert.equal(response.status, status);
  return body;
}

test(
  "workerd Prisma and the local Hyperdrive binding against disposable PostgreSQL",
  { timeout: 60_000 },
  async (t) => {
    const urls = await disposablePostgres(t);
    const app = urls.app + "?sslmode=disable";
    const owner = createDatabase(urls.owner);
    t.after(() => owner.$disconnect());
    const { worker } = start(t, app);
    const inFlightAbortProbe = () =>
      eventually(
        async () =>
          (await activity(owner)).some(
            ({ state, query }) =>
              state === "active" && query.includes("workerd-abort-test"),
          ),
        "The transaction never reached its in-flight query",
      );
    const noSessions = () =>
      eventually(
        async () => (await activity(owner)).length === 0,
        "The Worker retained a PostgreSQL session",
      );

    await t.test(
      "the emitted Worker leaves health, SSR and admin routing database-free",
      async (t) => {
        const { worker: production } = start(t, app, artifact);
        for (const path of ["/api/health", "/en/", "/sk/"]) {
          assert.equal(
            (await production.dispatchFetch(origin + path)).status,
            200,
          );
          assert.equal((await activity(owner)).length, 0);
        }
        assert.equal((await dbResponse(production)).status, 404);
      },
    );

    await t.test(
      "one lazy restricted client per request and zero retained PostgreSQL sessions",
      async () => {
        assert.equal((await activity(owner)).length, 0);
        const result = JSON.parse(
          await expectStatus(await dbResponse(worker), 200),
        );
        assert.equal(result.role, "test_app");
        assert.equal(result.timeout, "5s");
        assert.equal(result.sameClient, true);
        assert.equal(result.app, true);
        assert.equal(result.writer, false);
        assert.equal(result.purge, false);
        await noSessions();
      },
    );

    await t.test(
      "overlapping serializable transactions retain distinct request context and connections",
      async () => {
        const responses = Promise.all(
          Array.from({ length: 4 }, async () =>
            JSON.parse(
              await expectStatus(await dbResponse(worker, "/parallel"), 200),
            ),
          ),
        );
        const [rows] = await Promise.all([
          responses,
          eventually(
            async () =>
              (await activity(owner)).filter(
                ({ state, query }) =>
                  state === "active" && query.includes("pg_sleep(0.5)"),
              ).length >= 2,
            "The database operations did not overlap",
          ),
        ]);
        assert.equal(new Set(rows.map(({ id }) => id)).size, rows.length);
        assert.equal(new Set(rows.map(({ pid }) => pid)).size, rows.length);
        for (const row of rows) {
          assert.equal(row.observed, row.id);
          assert.equal(row.isolation, "serializable");
        }
        await noSessions();
      },
    );

    await t.test(
      "production roles, guarded publishing, atomic failure, stale writes and rollback",
      async () => {
        const actor = (
          await owner.adminUser.create({
            data: {
              identityIssuer: "https://issuer.example",
              identitySubject: "worker-test-owner",
            },
          })
        ).id;
        const category = await owner.category.create({
          data: {
            key: "runtime-proof",
            translations: { create: { locale: "en", label: "Runtime proof" } },
          },
        });
        const project = await owner.project.create({
          data: { categoryId: category.id },
        });
        const cover = await owner.mediaAsset.create({
          data: {
            storageKey: "fixture/workerd-cover.webp",
            state: "ready",
            mimeType: "image/webp",
            byteSize: 500n,
            width: 100,
            height: 100,
            createdByAdminId: actor,
          },
        });
        const where = {
          projectId_locale: { projectId: project.id, locale: "en" },
        };
        const counts = () =>
          owner.adminAuditLog.count({ where: { actorAdminId: actor } });
        const read = () =>
          owner.projectTranslation.findUniqueOrThrow({ where });
        const draft = async (version, slug) =>
          JSON.parse(
            await expectStatus(
              await dbResponse(worker, "/draft", {
                actor,
                key: { id: project.id, locale: "en", version, draftId: null },
                copy: {
                  slug,
                  title: "Runtime proof",
                  summary: "Disposable fixture",
                  body: "Disposable fixture text",
                  seoTitle: null,
                  seoDescription: null,
                  placements: [
                    {
                      mediaAssetId: cover.id,
                      role: "cover",
                      sortOrder: 0,
                      altText: "Example cover",
                      caption: null,
                    },
                  ],
                },
              }),
              200,
            ),
          );
        const publication = (revisionId, version, action = "publish") => ({
          actor,
          input: {
            id: project.id,
            locale: "en",
            revisionId,
            version,
            action,
            parentVersion: project.version,
            taxonomy: {
              category: { id: category.id, version: category.version },
              tags: {},
            },
          },
        });
        const first = await draft(0, "runtime-first");
        const published = JSON.parse(
          await expectStatus(
            await dbResponse(
              worker,
              "/publish",
              publication(first.draftId, first.version),
            ),
            200,
          ),
        );
        assert.equal(await counts(), 2);
        assert.equal((await read()).publishedRevisionId, first.draftId);
        assert.equal(
          await expectStatus(
            await dbResponse(worker, "/change-sealed", { id: first.draftId }),
            403,
          ),
          "forbidden",
        );
        const second = await draft(published.version, "runtime-second");
        const applySecond = publication(second.draftId, second.version);
        assert.equal(
          await expectStatus(
            await dbResponse(worker, "/publish-and-fail", applySecond),
            500,
          ),
          "internal_error",
        );
        assert.equal(await counts(), 3);
        const afterFailure = await read();
        assert.equal(afterFailure.publishedRevisionId, first.draftId);
        assert.equal(afterFailure.version, second.version);
        assert.equal(
          (
            await owner.projectRevision.findUniqueOrThrow({
              where: { id: second.draftId },
            })
          ).sealedAt,
          null,
        );
        assert.equal(
          (await dbResponse(worker, "/slug/en/runtime-second")).status,
          404,
        );

        const concurrent = await Promise.all([
          dbResponse(worker, "/publish", applySecond),
          dbResponse(worker, "/publish", applySecond),
        ]);
        assert.deepEqual(concurrent.map((r) => r.status).sort(), [200, 409]);
        const stale = concurrent.find((r) => r.status === 409);
        assert.equal(await stale.text(), "conflicting_change");
        await concurrent.find((r) => r.status === 200).text();
        const replacement = await read();
        assert.equal(replacement.publishedRevisionId, second.draftId);
        assert.equal(await counts(), 4);
        assert.deepEqual(
          JSON.parse(
            await expectStatus(
              await dbResponse(worker, "/slug/en/runtime-first"),
              307,
            ),
          ),
          { status: 307, canonicalSlug: "runtime-second" },
        );
        assert.equal(
          (await dbResponse(worker, "/slug/sk/runtime-first")).status,
          404,
        );
        const rollback = publication(
          first.draftId,
          replacement.version,
          "rollback",
        );
        await expectStatus(await dbResponse(worker, "/publish", rollback), 200);
        assert.equal((await read()).publishedRevisionId, first.draftId);
        assert.equal(await counts(), 5);
        assert.deepEqual(
          JSON.parse(
            await expectStatus(
              await dbResponse(worker, "/slug/en/runtime-second"),
              307,
            ),
          ),
          { status: 307, canonicalSlug: "runtime-first" },
        );
        await noSessions();
      },
    );

    await t.test(
      "database timeout errors are sanitized and the next request can connect",
      async () => {
        assert.equal(
          await expectStatus(await dbResponse(worker, "/timeout"), 503),
          "database_unavailable",
        );
        await noSessions();
        await expectStatus(await dbResponse(worker), 200);
        await noSessions();
      },
    );

    await t.test(
      "missing and rejected credentials fail closed without taking down health",
      async (t) => {
        const rejected = new URL(app);
        rejected.password = "synthetic-invalid-password";
        for (const url of [undefined, rejected.href]) {
          const { worker } = start(t, url);
          assert.equal(
            await expectStatus(await dbResponse(worker), 503),
            "database_unavailable",
          );
          assert.equal(
            (await worker.dispatchFetch(origin + "/api/health")).status,
            200,
          );
          await noSessions();
        }
      },
    );

    await t.test(
      "an abort signal rolls back in-flight writes and releases the session",
      async () => {
        const ids = [randomUUID(), randomUUID()];
        const [response] = await Promise.all([
          dbResponse(worker, "/abort?deadline", { ids }),
          inFlightAbortProbe(),
        ]);
        assert.equal(await expectStatus(response, 503), "database_unavailable");
        await noSessions();
        assert.equal(
          await owner.project.count({ where: { id: { in: ids } } }),
          0,
        );
      },
    );

    await t.test(
      "a stalled PostgreSQL handshake hits the connection deadline and closes its socket",
      async (t) => {
        const sockets = new Set();
        let connections = 0;
        const server = createServer((socket) => {
          connections++;
          sockets.add(socket);
          socket.on("close", () => sockets.delete(socket));
          socket.on("error", () => {});
          socket.resume();
        });
        await new Promise((resolve, reject) => {
          server.once("error", reject);
          server.listen(0, "127.0.0.1", resolve);
        });
        t.after(async () => {
          for (const socket of sockets) socket.destroy();
          await new Promise((resolve, reject) =>
            server.close((error) => (error ? reject(error) : resolve())),
          );
        });
        const stalled = new URL(app);
        stalled.port = server.address().port;
        const { worker } = start(t, stalled.href);
        await worker.ready;
        const began = performance.now();
        const response = await dbResponse(worker);
        const elapsed = performance.now() - began;
        assert.equal(await expectStatus(response, 503), "database_unavailable");
        assert.equal(connections, 1);
        assert.ok(
          elapsed >= 2_500 && elapsed < 9_000,
          `Handshake took ${elapsed} ms`,
        );
        await eventually(
          () => sockets.size === 0,
          "A timed-out TCP socket stayed open",
        );
        t.diagnostic(`Stalled handshake returned in ${Math.round(elapsed)} ms`);
      },
    );

    await t.test(
      "a dropped client cannot leave partial writes or an open transaction",
      async (t) => {
        const { worker, options } = start(t, app);
        await worker.setOptions({
          ...options,
          unsafeDirectSockets: [{ host: "127.0.0.1", proxy: false }],
        });
        const local = await worker.unsafeGetDirectURL();
        await worker.setOptions({
          ...options,
          unsafeDirectSockets: [
            { host: "127.0.0.1", port: Number(local.port), proxy: false },
          ],
          bindings: {
            LANZO_SITE_MODE: "local",
            LANZO_WORKER_ORIGIN: local.origin,
          },
        });
        assert.equal((await worker.unsafeGetDirectURL()).origin, local.origin);
        const ids = [randomUUID(), randomUUID()];
        const client = request(new URL(route + "/abort", local), {
          method: "POST",
          headers: { "content-type": "application/json" },
        });
        t.after(() => client.destroy());
        client.on("error", () => {});
        client.end(JSON.stringify({ ids }));
        await inFlightAbortProbe();
        assert.ok(client.socket);
        client.socket.resetAndDestroy();
        await noSessions();
        const rows = await owner.project.count({ where: { id: { in: ids } } });
        assert.ok(
          rows === 0 || rows === ids.length,
          "A transaction committed partially",
        );
        t.diagnostic(
          rows
            ? "The local TCP reset completed the transaction"
            : "The local TCP reset rolled back the transaction",
        );
      },
    );
  },
);
