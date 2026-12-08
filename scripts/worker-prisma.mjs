import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { compilerFile, root } from "./worker-artifacts.mjs";

const runtime = "@prisma/client/runtime/query_compiler_fast_bg.postgresql";
const base64Module = runtime + ".wasm-base64.mjs";
const decoder =
  /async function decodeBase64AsWasm\(wasmBase64: string\)[\s\S]*?^}\r?\n/m;
const loader = `const { wasm } = await import("${base64Module}")
    return await decodeBase64AsWasm(wasm)`;

export function workerPrisma() {
  let usesCompiler = false;
  return {
    plugin: {
      name: "lanzo-prisma-workerd",
      setup(builder) {
        builder.onLoad(
          {
            filter:
              /[\\/]generated[\\/]prisma[\\/](?:client|internal[\\/]class)\.ts$/,
          },
          async ({ path }) => {
            let source = await readFile(path, "utf8");
            if (path.endsWith("client.ts")) {
              // The adapter and compiled WASM do not need a generated client directory.
              const dirname =
                "globalThis['__dirname'] = path.dirname(fileURLToPath(import.meta.url))";
              assert.ok(
                source.includes(dirname),
                "Review Prisma's generated Worker entry",
              );
              source = source.replace(dirname, "");
            } else {
              source = source.replaceAll("\r\n", "\n");
              assert.ok(
                source.includes('"clientVersion": "7.10.1"') &&
                  source.includes(loader) &&
                  decoder.test(source),
                "Review Prisma's generated PostgreSQL compiler loader",
              );
              // Workers compile this module at load time, before request execution.
              source =
                `import compiler from "./${compilerFile}";\n` +
                source.replace(decoder, "").replace(loader, "return compiler");
              usesCompiler = true;
            }
            return { contents: source, loader: "ts" };
          },
        );
        builder.onResolve(
          { filter: /^\.\/prisma-postgresql\.wasm$/ },
          ({ path }) => ({ path, external: true }),
        );
      },
    },
    async compiler() {
      if (!usesCompiler) return undefined;
      const require = createRequire(resolve(root, "apps/api/package.json"));
      const { wasm } = await import(
        pathToFileURL(require.resolve(base64Module)).href
      );
      return Buffer.from(wasm, "base64");
    },
  };
}
