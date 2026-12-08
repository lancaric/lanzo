import assert from "node:assert/strict";
import {
  copyFile,
  mkdir,
  readFile,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import {
  clientDirectory,
  compilerFile,
  fixtureModule,
  inspectWorkerArtifacts,
  makeAssetManifest,
  root,
  workerDirectory,
} from "./worker-artifacts.mjs";
import { workerPrisma } from "./worker-prisma.mjs";

export async function bundleWorker(
  entry,
  { preview = false, manifest = {} } = {},
) {
  const prisma = workerPrisma();
  const result = await build({
    entryPoints: [entry],
    absWorkingDir: root,
    nodePaths: [resolve(root, "apps/api/node_modules")],
    bundle: true,
    format: "esm",
    platform: "node",
    conditions: ["workerd"],
    charset: "utf8",
    define: { "process.env.NODE_ENV": JSON.stringify("production") },
    external: ["cloudflare:node"],
    banner: {
      js: 'import { createRequire } from "node:module"; const require = createRequire("/bundle/worker.js");',
    },
    loader: { ".html": "text" },
    metafile: true,
    write: false,
    plugins: [
      prisma.plugin,
      {
        name: "lanzo-worker-inputs",
        setup(builder) {
          builder.onResolve(
            { filter: /^lanzo:worker-(html|ssr)$/ },
            ({ path }) => ({
              path:
                path === "lanzo:worker-html"
                  ? join(clientDirectory, "index.html")
                  : resolve(
                      root,
                      preview
                        ? "apps/web/dist/preview/entry-preview.js"
                        : "apps/web/dist/server/entry-server.js",
                    ),
            }),
          );
          builder.onResolve({ filter: /^lanzo:worker-assets$/ }, () => ({
            path: "worker-assets",
            namespace: "lanzo",
          }));
          builder.onLoad({ filter: /.*/, namespace: "lanzo" }, () => ({
            contents: `export const manifest = ${JSON.stringify(manifest)}; export const preview = ${preview};`,
          }));
        },
      },
    ],
  });
  const inputs = Object.keys(result.metafile.inputs);
  if (!preview) {
    assert.ok(
      !inputs.some((path) => fixtureModule.test(path.replaceAll("\\", "/"))),
    );
  }
  return {
    script: result.outputFiles[0].text,
    inputs,
    compiler: await prisma.compiler(),
  };
}

async function buildWorkerArtifacts() {
  const manifest = await makeAssetManifest();
  const entry = "apps/api/src/worker.ts";
  const [production, preview] = await Promise.all([
    bundleWorker(entry, { manifest }),
    bundleWorker(entry, { manifest, preview: true }),
  ]);

  // Only replace the generated Worker directory, and reject redirected paths.
  await mkdir(workerDirectory, { recursive: true });
  const target = await realpath(workerDirectory);
  assert.equal(
    relative(await realpath(root), target).replaceAll("\\", "/"),
    "dist/worker",
  );
  await rm(target, { recursive: true });

  for (const path of Object.keys(manifest)) {
    const source = join(clientDirectory, path.slice(1));
    const out = join(workerDirectory, "assets", path.slice(1));
    await mkdir(dirname(out), { recursive: true });
    await copyFile(source, out);
    // Keep the copied source asset as the only bytes exposed for this path.
    const original =
      path.startsWith("/media/") || path.startsWith("/assets/font-licenses/")
        ? await readFile(resolve(root, "apps/web/public", path.slice(1)))
        : undefined;
    if (original) assert.ok((await readFile(out)).equals(original));
  }
  for (const [mode, { script, inputs, compiler }] of [
    ["production", production],
    ["preview", preview],
  ]) {
    assert.ok(!inputs.some((path) => /^tests[\\/]/.test(path)));
    const out = join(workerDirectory, mode);
    await mkdir(out, { recursive: true });
    await writeFile(join(out, "worker.mjs"), script);
    assert.ok(compiler, "Missing Worker Prisma compiler");
    await writeFile(join(out, compilerFile), compiler);
    await writeFile(join(out, "inputs.json"), JSON.stringify(inputs, null, 2));
  }
  await writeFile(
    join(workerDirectory, "assets-manifest.json"),
    JSON.stringify(manifest, null, 2),
  );
  globalThis.console.log(
    "Worker build verified",
    await inspectWorkerArtifacts(),
  );
}

if (resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url)) {
  await buildWorkerArtifacts();
}
