import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import {
  compilerFile,
  fixtureModule,
  inspectWorkerArtifacts,
  makeAssetManifest,
  root,
  workerDirectory,
} from "./worker-artifacts.mjs";

const stagingBinding = {
  binding: "HYPERDRIVE",
  id: "845b4decf670426d9861d69aa9645022",
};
const rules = [{ type: "CompiledWasm", globs: ["**/*.wasm"] }];
const flags = ["nodejs_compat", "enable_request_signal"];
const assets = {
  directory: "./dist/worker/assets",
  binding: "ASSETS",
  run_worker_first: true,
  html_handling: "none",
  not_found_handling: "none",
};
const readConfig = async (path) =>
  JSON.parse(await readFile(resolve(root, path), "utf8"));
const staged = await readConfig("wrangler.staging.json");
const production = await readConfig("wrangler.public.json");

assert.ok(
  isDeepStrictEqual(staged, {
    name: "lanzo-staging",
    account_id: "b9699188809b79cbb029e021e31aa0cd",
    main: "./dist/worker/preview/worker.mjs",
    no_bundle: true,
    workers_dev: false,
    preview_urls: false,
    compatibility_date: "2026-07-30",
    compatibility_flags: flags,
    rules,
    vars: {
      LANZO_SITE_MODE: "staging",
      LANZO_WORKER_ORIGIN: "https://staging.lanzo.sk",
    },
    hyperdrive: [stagingBinding],
    assets,
  }),
  "Staging config differs from the isolated, route-free release configuration",
);
assert.ok(
  production.name === "lanzo-production" &&
    production.main === "./dist/worker/production/worker.mjs" &&
    production.vars?.LANZO_SITE_MODE === "public" &&
    production.vars?.LANZO_WORKER_ORIGIN === "https://lanzo.sk" &&
    !production.hyperdrive?.some(({ id }) => id === stagingBinding.id),
  "Production config is not isolated from staging",
);

const artifact = await inspectWorkerArtifacts();
const preview = resolve(workerDirectory, "preview");
assert.deepEqual((await readdir(preview)).sort(), [
  "inputs.json",
  compilerFile,
  "worker.mjs",
]);
const inputs = JSON.parse(
  await readFile(resolve(preview, "inputs.json"), "utf8"),
).map((path) => path.replaceAll("\\", "/"));
assert.ok(inputs.some((path) => /(?:^|\/)dist\/preview\//.test(path)));
assert.ok(!inputs.some((path) => /(?:^|\/)tests\/integration\//.test(path)));
assert.ok(inputs.some((path) => fixtureModule.test(path)));

const module = await readFile(resolve(preview, "worker.mjs"));
const wasm = await readFile(resolve(preview, compilerFile));
assert.ok(globalThis.WebAssembly.validate(wasm));
const textAssets = Object.keys(await makeAssetManifest())
  .filter((name) => /\.(?:js|css|txt|svg)$/.test(name))
  .map((name) => resolve(workerDirectory, "assets", name.slice(1)));
const literals = [
  /postgres(?:ql)?:\/\/[^\s'"`:@]+:[^\s'"`@]+@/i,
  /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/,
  /\bre_[A-Za-z0-9]{24,}\b/,
];
for (const path of [resolve(preview, "worker.mjs"), ...textAssets]) {
  const source = await readFile(path, "utf8");
  assert.ok(
    !literals.some((pattern) => pattern.test(source)),
    "Credential-like literal in staging output",
  );
  assert.ok(
    !/\bLANZO_(?:PUBLIC|STAGING|MIGRATION|LOCAL)_DATABASE_URL\b|\bLANZO_OIDC_CLIENT_SECRET\b/.test(
      source,
    ),
    "Node database or OIDC credential selection in staging Worker output",
  );
}

globalThis.console.log("Staging release verified", {
  hyperdriveId: stagingBinding.id,
  assets: artifact.assets,
  assetsSha256: artifact.assetsSha256,
  workerSha256: createHash("sha256").update(module).digest("hex"),
  compilerSha256: createHash("sha256").update(wasm).digest("hex"),
});
