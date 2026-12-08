import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { Miniflare } from "miniflare";
import { compilerFile } from "../../../scripts/worker-artifacts.mjs";

export async function workerArtifact(
  preview = false,
  configPath = preview ? "wrangler.staging.json" : "wrangler.public.json",
) {
  const config = JSON.parse(await readFile(configPath, "utf8"));
  const script = await readFile(config.main, "utf8");
  assert.deepEqual(config.rules, [
    { type: "CompiledWasm", globs: ["**/*.wasm"] },
  ]);
  const compiler = await readFile(resolve(dirname(config.main), compilerFile));
  return { config, script, compiler };
}

export function workerModules({ script, compiler }) {
  return compiler
    ? {
        modulesRoot: resolve("."),
        modules: [
          { type: "ESModule", path: resolve("worker.mjs"), contents: script },
          {
            type: "CompiledWasm",
            path: resolve(compilerFile),
            contents: compiler,
          },
        ],
      }
    : { modules: true, script };
}

export function workerOptions(artifact, bindings, outboundService) {
  const { config } = artifact;
  assert.equal(config.assets.run_worker_first, true);
  return {
    name: config.name,
    ...workerModules(artifact),
    compatibilityDate: config.compatibility_date,
    compatibilityFlags: config.compatibility_flags,
    host: "127.0.0.1",
    outboundService,
    assets: {
      workerName: config.name,
      directory: resolve(config.assets.directory),
      binding: config.assets.binding,
      routerConfig: {
        has_user_worker: true,
        invoke_user_worker_ahead_of_assets: config.assets.run_worker_first,
      },
      assetConfig: {
        html_handling: config.assets.html_handling,
        not_found_handling: config.assets.not_found_handling,
      },
    },
    bindings: { ...config.vars, ...bindings },
  };
}

export function runtime(t, artifact, bindings = {}, https = false) {
  let outboundRequests = 0;
  const options = workerOptions(artifact, bindings, () => {
    outboundRequests++;
    return new globalThis.Response(null, { status: 502 });
  });
  const worker = new Miniflare({ ...options, https });
  t.after(async () => {
    await worker.dispose();
    assert.equal(outboundRequests, 0, "Workers must require no outbound calls");
  });
  return { worker, options };
}
