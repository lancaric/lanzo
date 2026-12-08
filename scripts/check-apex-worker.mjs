import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import {
  inspectWorkerArtifacts,
  root,
  workerDirectory,
} from "./worker-artifacts.mjs";

const read = (path) => readFile(resolve(root, path), "utf8");
const [apexSource, publicSource, stagingSource] = await Promise.all([
  read("wrangler.apex-transition.json"),
  read("wrangler.public.json"),
  read("wrangler.staging.json"),
]);
const apex = JSON.parse(apexSource);
const production = JSON.parse(publicSource);
const staging = JSON.parse(stagingSource);

assert.deepEqual(apex, {
  ...production,
  name: "lanzo-apex-transition",
  account_id: "b9699188809b79cbb029e021e31aa0cd",
  vars: {
    LANZO_SITE_MODE: "public",
    LANZO_WORKER_ORIGIN: "https://lanzo.sk",
    LANZO_APEX_STAGE_DB_PROBE: "1",
  },
  hyperdrive: [
    { binding: "HYPERDRIVE", id: "845b4decf670426d9861d69aa9645022" },
  ],
});
assert.deepEqual(staging.hyperdrive, apex.hyperdrive);
assert.equal(production.hyperdrive, undefined);
assert.equal(production.name, "lanzo-production");
assert.equal(apex.workers_dev, false);
assert.equal(apex.preview_urls, false);
assert.equal(apex.routes, undefined);
assert.equal(apex.route, undefined);
assert.equal(apex.main, "./dist/worker/production/worker.mjs");
assert.ok(apex.assets.run_worker_first);

const artifact = await inspectWorkerArtifacts();
const source = await readFile(
  resolve(workerDirectory, "production", "worker.mjs"),
  "utf8",
);
for (const pattern of [
  /postgres(?:ql)?:\/\/[^\s'"`:@]+:[^\s'"`@]+@/i,
  /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/,
  /\bre_[A-Za-z0-9]{24,}\b/,
  /\bLANZO_(?:PUBLIC|STAGING|MIGRATION|LOCAL)_DATABASE_URL\b|\bLANZO_OIDC_CLIENT_SECRET\b/,
]) {
  assert.ok(
    !pattern.test(source),
    "Credential or native secret selection in the public Worker",
  );
}

const sha256 = (value) => createHash("sha256").update(value).digest("hex");
globalThis.console.log("Apex Worker verified", {
  ...artifact,
  publicConfigSha256: sha256(publicSource),
  stagingConfigSha256: sha256(stagingSource),
});
