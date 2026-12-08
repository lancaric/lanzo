import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { execFileSync, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { performance } from "node:perf_hooks";
import process from "node:process";
import { test } from "node:test";
import { setTimeout } from "node:timers/promises";
import { URL } from "node:url";
import { Miniflare } from "miniflare";
import {
  createDatabase,
  translateDatabaseError,
} from "../../apps/api/dist/database/client.js";
import { withWorkerStatementTimeout } from "../../apps/api/dist/database/worker-statement-timeout.js";
import { PrismaClient } from "../../apps/api/dist/generated/prisma/client.js";
import { bundleWorker } from "../../scripts/build-worker.mjs";
import { workerArtifact, workerModules } from "./fixtures/worker-harness.mjs";

const origin = "http://localhost";
const route = "/api/admin/timeout-proof";

async function readOnlyPostgres(t) {
  const name = "lanzo-timeout-" + randomBytes(6).toString("hex");
  const password = randomBytes(24).toString("hex");
  const docker = (args, env = process.env) =>
    execFileSync("docker", args, { env, encoding: "utf8", timeout: 90_000 });
  docker(
    [
      "run",
      "--rm",
      "--detach",
      "--name",
      name,
      "--publish",
      "127.0.0.1::5432",
      "--env",
      "POSTGRES_PASSWORD",
      "--env",
      "POSTGRES_USER=lanzo_staging_app",
      "--env",
      "POSTGRES_DB=lanzo_staging",
      // The image creates this disposable database during initialization.
      "--env",
      "PGOPTIONS=-c default_transaction_read_only=off",
      "postgres:16",
      "-c",
      "default_transaction_read_only=on",
      "-c",
      "statement_timeout=0",
    ],
    { ...process.env, POSTGRES_PASSWORD: password },
  );
  t.after(() => docker(["stop", "--time", "2", name]));
  for (let attempt = 0; attempt < 50; attempt++) {
    const ready = spawnSync(
      "docker",
      [
        "exec",
        name,
        "pg_isready",
        "-h",
        "127.0.0.1",
        "-U",
        "lanzo_staging_app",
        "-d",
        "lanzo_staging",
      ],
      { stdio: "ignore", timeout: 5_000 },
    );
    if (ready.status === 0) break;
    if (attempt === 49) assert.fail("Read-only PostgreSQL did not start");
    await setTimeout(250);
  }
  const port = docker(["port", name, "5432/tcp"]).match(
    /^127\.0\.0\.1:(\d+)\s*$/,
  )?.[1];
  assert.ok(port, "Read-only PostgreSQL must bind to loopback");
  assert.equal(
    docker([
      "exec",
      name,
      "psql",
      "-U",
      "lanzo_staging_app",
      "-d",
      "lanzo_staging",
      "-Atc",
      "SHOW statement_timeout",
    ]).trim(),
    "0",
  );
  return `postgresql://lanzo_staging_app:${password}@127.0.0.1:${port}/lanzo_staging?sslmode=disable`;
}

test("Worker refuses work if the timeout cannot be installed", async (t) => {
  const statements = [];
  let releaseCount = 0;
  const driver = {
    adapterName: "@prisma/adapter-pg",
    async startTransaction() {
      return {
        async executeRaw({ sql }) {
          statements.push(sql);
          if (sql.startsWith("SET LOCAL")) throw new Error("setup error");
        },
        async rollback() {
          releaseCount++;
        },
        queryRaw() {
          assert.fail("Application query ran without a server-side timeout");
        },
      };
    },
    getConnectionInfo() {
      return { supportsRelationJoins: true };
    },
    dispose() {},
  };
  const database = new PrismaClient({
    adapter: {
      adapterName: driver.adapterName,
      provider: "postgres",
      connect: async () => withWorkerStatementTimeout(driver),
    },
  });
  t.after(() => database.$disconnect());
  const unavailable = (error) => {
    const response = translateDatabaseError(error);
    assert.equal(response.status, 503);
    assert.equal(response.code, "database_unavailable");
    return true;
  };
  await assert.rejects(database.$queryRaw`SELECT 1`, unavailable);
  await assert.rejects(
    database.$transaction(async () => assert.fail("Transaction callback ran")),
    unavailable,
  );
  assert.deepEqual(statements, [
    "SET LOCAL statement_timeout = '5000ms'",
    "ROLLBACK",
    "SET LOCAL statement_timeout = '5000ms'",
    "ROLLBACK",
  ]);
  assert.equal(releaseCount, 2);
});

test("Worker quarantines the request pool if rollback fails", async () => {
  let leases = 0;
  let releases = 0;
  const driver = {
    async startTransaction() {
      leases++;
      return {
        async executeRaw({ sql }) {
          if (sql === "ROLLBACK") throw new Error("rollback failed");
        },
        async queryRaw() {
          throw new Error("query failed");
        },
        async rollback() {
          releases++;
        },
      };
    },
    getConnectionInfo() {},
    dispose() {},
  };
  const adapter = withWorkerStatementTimeout(driver);
  await assert.rejects(
    adapter.queryRaw({ sql: "SELECT 1" }),
    /^Error: query failed$/,
  );
  assert.equal(releases, 1);
  await assert.rejects(adapter.startTransaction(), {
    code: "database_unavailable",
  });
  assert.equal(leases, 1);
});

test(
  "workerd applies and enforces the timeout against read-only PostgreSQL",
  { timeout: 60_000 },
  async (t) => {
    const url = await readOnlyPostgres(t);
    const native = createDatabase(url);
    try {
      // The pinned PrismaPg and pg forward the startup option when direct.
      const [settings] = await native.$queryRaw`SHOW statement_timeout`;
      assert.equal(settings.statement_timeout, "5s");
    } finally {
      await native.$disconnect();
    }
    const [artifact, bundle] = await Promise.all([
      workerArtifact(),
      bundleWorker("tests/integration/fixtures/worker-statement-timeout.mjs"),
    ]);
    const worker = new Miniflare({
      ...workerModules(bundle),
      host: "127.0.0.1",
      compatibilityDate: artifact.config.compatibility_date,
      compatibilityFlags: artifact.config.compatibility_flags,
      bindings: {
        LANZO_SITE_MODE: "local",
        LANZO_WORKER_ORIGIN: origin,
      },
      hyperdrives: { HYPERDRIVE: url },
    });
    t.after(() => worker.dispose());

    const get = (suffix = "") => worker.dispatchFetch(origin + route + suffix);
    const result = async (suffix) => {
      const response = await get(suffix);
      const body = await response.text();
      assert.equal(response.status, 200, body);
      return JSON.parse(body);
    };

    await t.test(
      "ordinary queries are bounded, canceled by PostgreSQL and sanitized",
      async () => {
        const before = await result();
        assert.equal(before.timeout, "5s");
        assert.equal(before.read_only, "on");
        const clock = performance.now();
        const response = await get("/cancel");
        assert.equal(response.status, 503);
        assert.equal(await response.text(), "database_unavailable");
        assert.equal(response.headers.get("x-timeout-proof-canceled"), "true");
        assert.match(response.headers.get("cache-control"), /no-store/);
        const elapsed = performance.now() - clock;
        assert.ok(
          elapsed >= 4_900,
          "cancellation came before the five-second bound",
        );
        t.diagnostic(
          `Five-second statement canceled in ${Math.round(elapsed)} ms`,
        );
        const after = await result();
        assert.equal(after.timeout, "5s");
        assert.equal(after.idle_in_tx, 0);
      },
    );

    await t.test(
      "explicit cancellation rolls back and the same backend is reusable",
      async () => {
        const row = await result("/recover");
        assert.deepEqual(row.failure, {
          code: "database_unavailable",
          status: 503,
        });
        assert.equal(row.after.pid, row.before.pid);
        assert.equal(row.after.timeout, "5s");
        assert.equal(row.after.idle_in_tx, 0);
      },
    );

    await t.test(
      "concurrent read-only transactions preserve context and settings",
      async () => {
        const rows = await Promise.all(
          Array.from({ length: 4 }, () => result("/parallel")),
        );
        assert.equal(new Set(rows.map(({ id }) => id)).size, rows.length);
        for (const row of rows) {
          assert.equal(row.scope, row.id);
          assert.equal(row.before.timeout, "5s");
          assert.equal(row.after.timeout, "5s");
          assert.equal(row.after.isolation, "repeatable read");
          assert.equal(row.after.read_only, "on");
          assert.equal(row.after.pid, row.before.pid);
          assert.equal(row.after.marker, row.id);
          assert.ok(!row.before.marker);
        }
        const after = await result();
        assert.ok(!after.marker);
        assert.equal(after.idle_in_tx, 0);
      },
    );

    await t.test(
      "staging readiness checks the bound database and returns only a status",
      async () => {
        const review = await workerArtifact(true);
        const password = "synthetic-worker-test-password";
        const headers = {
          authorization: `Basic ${Buffer.from("lanzo:" + password).toString("base64")}`,
        };
        const wrongDatabase = new URL(url);
        wrongDatabase.pathname = "/postgres";
        for (const [connectionString, expected] of [
          [url, 200],
          [wrongDatabase.href, 503],
        ]) {
          const stagingWorker = new Miniflare({
            ...workerModules(review),
            host: "127.0.0.1",
            compatibilityDate: review.config.compatibility_date,
            compatibilityFlags: review.config.compatibility_flags,
            bindings: {
              ...review.config.vars,
              LANZO_STAGING_PASSWORD: password,
            },
            hyperdrives: { HYPERDRIVE: connectionString },
          });
          try {
            const response = await stagingWorker.dispatchFetch(
              review.config.vars.LANZO_WORKER_ORIGIN + "/api/health/database",
              { headers },
            );
            assert.equal(response.status, expected);
            assert.match(response.headers.get("cache-control"), /no-store/);
            assert.equal(response.headers.get("x-robots-tag"), "noindex");
            if (expected === 200)
              assert.deepEqual(await response.json(), { status: "ready" });
            else assert.equal(await response.text(), "database_unavailable");
          } finally {
            await stagingWorker.dispose();
          }
        }
      },
    );

    await t.test(
      "the real apex artifact probes read-only transactions, timeouts and connection failures",
      async () => {
        const apex = await workerArtifact(
          false,
          "wrangler.apex-transition.json",
        );
        const token = "a".repeat(64);
        const headers = { authorization: `Bearer ${token}` };
        const wrongDatabase = new URL(url);
        wrongDatabase.pathname = "/postgres";
        const offline = new URL(url);
        offline.port = "1";
        for (const [connectionString, expected] of [
          [url, 200],
          [wrongDatabase.href, 503],
          [offline.href, 503],
        ]) {
          const apexWorker = new Miniflare({
            ...workerModules(apex),
            host: "127.0.0.1",
            compatibilityDate: apex.config.compatibility_date,
            compatibilityFlags: apex.config.compatibility_flags,
            bindings: { ...apex.config.vars, LANZO_APEX_DB_PROBE_TOKEN: token },
            hyperdrives: { HYPERDRIVE: connectionString },
          });
          try {
            const endpoint =
              apex.config.vars.LANZO_WORKER_ORIGIN + "/api/health/database";
            const denied = await apexWorker.dispatchFetch(endpoint, {
              headers: { authorization: `Bearer ${"b".repeat(64)}` },
            });
            assert.equal(denied.status, 404);
            await denied.text();
            const response = await apexWorker.dispatchFetch(endpoint, {
              headers,
            });
            assert.equal(response.status, expected);
            assert.match(response.headers.get("cache-control"), /no-store/);
            assert.equal(response.headers.get("x-robots-tag"), "noindex");
            if (expected !== 200) {
              assert.equal(await response.text(), "database_unavailable");
              continue;
            }
            assert.deepEqual(await response.json(), { status: "ready" });
            const start = performance.now();
            const timeout = await apexWorker.dispatchFetch(
              endpoint + "/timeout",
              { headers },
            );
            assert.equal(timeout.status, 503);
            assert.equal(await timeout.text(), "statement_timeout");
            assert.ok(performance.now() - start >= 4900);
            const recovered = await apexWorker.dispatchFetch(endpoint, {
              headers,
            });
            assert.equal(recovered.status, 200);
            assert.deepEqual(await recovered.json(), { status: "ready" });
          } finally {
            await apexWorker.dispose();
          }
        }
      },
    );
  },
);
