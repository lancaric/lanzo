import type { SiteMode } from "@lanzo/shared";
import { stagingAccess, stagingChallenge } from "./site-access.ts";

export type WorkerAssets = Readonly<Record<string, "immutable" | "short">>;

export function assetPath(pathname: string) {
  return /^\/(?:assets|media)(?:\/|$)/i.test(pathname);
}

function assetFailure(status: number, message: string, authenticate = false) {
  return new Response(message, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex",
      ...(authenticate && { "WWW-Authenticate": stagingChallenge }),
    },
  });
}

export async function serveWorkerAsset(
  request: Request,
  pathname: string,
  manifest: WorkerAssets,
  binding: { fetch(request: Request): Promise<Response> } | undefined,
  mode: SiteMode,
  stagingPassword?: string,
) {
  if (
    mode === "staging" &&
    (!stagingPassword ||
      !stagingAccess(stagingPassword)(request.headers.get("authorization")))
  ) {
    return assetFailure(401, "Unauthorized", true);
  }
  if (
    !Object.hasOwn(manifest, pathname) ||
    (request.method !== "GET" && request.method !== "HEAD")
  ) {
    return assetFailure(404, "Not found");
  }

  if (!binding) return assetFailure(503, "Assets unavailable");
  const asset = await binding.fetch(request);
  if (asset.status === 404) return assetFailure(404, "Not found");
  const headers = new Headers(asset.headers);
  headers.set("X-Content-Type-Options", "nosniff");
  if (mode !== "public") headers.set("X-Robots-Tag", "noindex");
  headers.set(
    "Cache-Control",
    mode === "public" && [200, 206, 304].includes(asset.status)
      ? manifest[pathname] === "immutable"
        ? "public, max-age=31536000, immutable"
        : "public, max-age=3600"
      : "private, no-store",
  );
  // The binding owns MIME, conditionals and the encoded body.
  return new Response(asset.body, { status: asset.status, headers });
}
