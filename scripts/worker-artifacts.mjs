import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { URL, fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

export const root = fileURLToPath(new URL("../", import.meta.url));
export const clientDirectory = resolve(root, "apps/web/dist/client");
export const workerDirectory = resolve(root, "dist/worker");
export const compilerFile = "prisma-postgresql.wasm";
export const fixtureModule =
  /(?:^|\/)(?:entry-preview|projects\.server|project-fixtures)\.[jt]sx?$/;
const fixtureMarkers = [
  "fixture-network-monitoring",
  "fixture-interface",
  "fixture-home-server",
  "fixture-hosting",
  "interface-example",
  "network-monitoring-example",
  "home-server-example",
  "hosting-example-draft",
  "ukazka-rozhrania",
  "ukazka-monitorovania-siete",
  "ukazka-domaceho-servera",
  "ukazka-hostingu",
  "Web interface example",
  "Network monitoring example",
  "Home server example",
  "Ukážka webového rozhrania",
  "Ukážka monitorovania siete",
  "Ukážka domáceho servera",
  "Ukážka vlastného hostingu",
  "A disposable project fixture for reviewing the LANZO detail experience.",
  "Testovacia ukážka na kontrolu zobrazenia detailu projektu LANZO.",
  "demo.example/lanzo-interface/",
  "repository.example/lanzo-interface/",
];

export function fixtureFree(source, label) {
  const text = source
    .replace(/\\u([\da-f]{4})/gi, (_, hex) =>
      String.fromCharCode(parseInt(hex, 16)),
    )
    .replace(/\\x([\da-f]{2})/gi, (_, hex) =>
      String.fromCharCode(parseInt(hex, 16)),
    )
    .normalize("NFC");
  assert.ok(
    !fixtureMarkers.some((marker) => text.includes(marker)),
    `Fixture content in ${label}`,
  );
}

const publicMedia = [
  "code.webp",
  "favicon.ico",
  "favicon.svg",
  "fitness.webp",
  "goalkeeping.webp",
  "hardware.webp",
  "hero-small.webp",
  "hero.webp",
  "icon-logo.png",
  "journey-small.webp",
  "journey.webp",
  "lanzo-white.svg",
  "lanzo.svg",
  "network.webp",
  "servers.webp",
  "services.webp",
  "software.webp",
  "workspace-small.webp",
  "workspace.webp",
];
const fontNotices = [
  "inter-4.001-OFL.txt",
  "jetbrains-mono-2.211-OFL.txt",
  "manrope-4.505-OFL.txt",
];

export async function makeAssetManifest() {
  const manifest = JSON.parse(
    await readFile(join(clientDirectory, ".vite/manifest.json"), "utf8"),
  );
  assert.ok(manifest["index.html"]?.isEntry, "Missing Vite client entry");
  const compiled = new Set(
    Object.values(manifest).flatMap(({ file, assets = [], css = [] }) => [
      file,
      ...assets,
      ...css,
    ]),
  );
  const template = await readFile(join(clientDirectory, "index.html"), "utf8");
  for (const [, path] of template.matchAll(
    /(?:src|href)="\/(assets\/[^"]+)"/g,
  )) {
    assert.ok(
      compiled.has(path),
      `HTML refers to an asset missing from the Vite manifest: ${path}`,
    );
  }
  for (const path of compiled) {
    assert.match(path, /^assets\/[\w.-]+-[\w-]{8}\.(?:js|css|woff2)$/);
  }
  return Object.fromEntries([
    ...[...compiled].sort().map((path) => ["/" + path, "immutable"]),
    ...fontNotices.map((name) => ["/assets/font-licenses/" + name, "short"]),
    ...publicMedia.map((name) => ["/media/" + name, "short"]),
  ]);
}

async function fileNames(directory) {
  return (await readdir(directory, { recursive: true, withFileTypes: true }))
    .flatMap((entry) => {
      assert.ok(
        entry.isDirectory() || entry.isFile(),
        "Unexpected artifact type",
      );
      return entry.isFile()
        ? [
            relative(directory, join(entry.parentPath, entry.name)).replaceAll(
              "\\",
              "/",
            ),
          ]
        : [];
    })
    .sort();
}

const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");

export async function inspectWorkerArtifacts() {
  const manifest = await makeAssetManifest();
  const directory = join(workerDirectory, "assets");
  const expected = Object.keys(manifest)
    .map((path) => path.slice(1))
    .sort();
  assert.deepEqual(await fileNames(directory), expected);
  assert.deepEqual(
    JSON.parse(
      await readFile(join(workerDirectory, "assets-manifest.json"), "utf8"),
    ),
    manifest,
  );
  const fileDigests = [];
  for (const name of expected) {
    const bytes = await readFile(join(directory, name));
    const source = await readFile(join(clientDirectory, name));
    assert.ok(bytes.equals(source), `Unexpected bytes for ${name}`);
    if (/\.(?:js|css|txt|svg)$/.test(name))
      fixtureFree(bytes.toString("utf8"), name);
    fileDigests.push(`${name} ${sha(bytes)}`);
  }
  const server = resolve(root, "apps/web/dist/server");
  const serverDigests = [];
  for (const path of await fileNames(server)) {
    assert.match(path, /^(?:entry-server\.js|assets\/[\w.-]+\.js)$/);
    const bytes = await readFile(join(server, path));
    fixtureFree(bytes.toString("utf8"), path);
    serverDigests.push(`${path} ${sha(bytes)}`);
  }
  const production = join(workerDirectory, "production");
  assert.deepEqual(await fileNames(production), [
    "inputs.json",
    compilerFile,
    "worker.mjs",
  ]);
  const inputs = await readFile(join(production, "inputs.json"), "utf8");
  fixtureFree(inputs, "production Worker input manifest");
  assert.ok(
    !JSON.parse(inputs).some((path) =>
      fixtureModule.test(path.replaceAll("\\", "/")),
    ),
  );
  const bundle = join(production, "worker.mjs");
  const source = await readFile(bundle);
  fixtureFree(source.toString("utf8"), "production Worker");
  const compiler = await readFile(join(production, compilerFile));
  assert.ok(globalThis.WebAssembly.validate(compiler));
  return {
    assets: expected.length,
    assetsSha256: sha(fileDigests.join("\n")),
    nodeSsrSha256: sha(serverDigests.join("\n")),
    workerBytes: source.length,
    workerSha256: sha(source),
    compilerBytes: compiler.length,
    compilerSha256: sha(compiler),
    compressedModuleBytes: gzipSync(source).length + gzipSync(compiler).length,
  };
}
