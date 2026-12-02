import { randomUUID } from "node:crypto";
import { mkdir, readFile, realpath, unlink, writeFile } from "node:fs/promises";
import { isAbsolute, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import type { SiteMode } from "@lanzo/shared";
import { actorTransaction, audit } from "./content.ts";
import { ApiError } from "./client.ts";
import type { Database } from "./client.ts";

export async function mediaDirectory(root: string | undefined, mode: SiteMode) {
  if (!root) return;
  if (!isAbsolute(root)) throw new Error("LANZO_MEDIA_DIR must be absolute");
  const workspace = await realpath(
    fileURLToPath(new URL("../../../../", import.meta.url)),
  );
  const assertPrivate = (candidate: string) => {
    const rel = relative(workspace, candidate);
    if (!isAbsolute(rel) && rel !== ".." && !rel.startsWith(".." + sep))
      throw new Error(
        "Uploads require a private directory outside the checkout",
      );
  };
  const path = join(root, mode);
  assertPrivate(path);
  await mkdir(path, { recursive: true, mode: 0o700 });
  const actual = await realpath(path);
  assertPrivate(actual);
  return actual;
}

const types = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
} as const;

function formatOf(data: Buffer) {
  if (data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])))
    return "jpeg";
  if (
    data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  )
    return "png";
  if (
    data.toString("ascii", 0, 4) === "RIFF" &&
    data.toString("ascii", 8, 12) === "WEBP"
  )
    return "webp";
}

let activeUploads = 0;
export async function uploadImage(
  database: Database,
  path: string,
  actor: string,
  input: Buffer,
  contentType: string,
) {
  const format = Buffer.isBuffer(input) && formatOf(input);
  if (!format || contentType !== types[format])
    throw new ApiError(415, "invalid_image_type");
  if (activeUploads >= 2) throw new ApiError(429, "upload_busy");
  activeUploads++;
  try {
    const image = sharp(input, { limitInputPixels: 20_000_000 });
    const { data, info } = await (async () => {
      try {
        const metadata = await image.metadata();
        if (metadata.format !== format || (metadata.pages ?? 1) > 1)
          throw new Error("Invalid static image");
        return await image
          .autoOrient()
          .resize(2400, 1800, { fit: "inside", withoutEnlargement: true })
          .webp({ quality: 86 })
          .toBuffer({ resolveWithObject: true });
      } catch {
        throw new ApiError(422, "invalid_image");
      }
    })();
    const id = randomUUID();
    const storageKey = id + ".webp";
    const destination = join(path, storageKey);
    await writeFile(destination, data, { flag: "wx", mode: 0o600 });
    try {
      return await actorTransaction(database, actor, async (tx) => {
        const record = await tx.mediaAsset.create({
          data: {
            id,
            storageKey,
            state: "ready",
            mimeType: "image/webp",
            byteSize: BigInt(info.size),
            width: info.width,
            height: info.height,
            createdByAdminId: actor,
          },
          select: {
            id: true,
            width: true,
            height: true,
            state: true,
            version: true,
          },
        });
        await audit(tx, actor, "create", "media_asset", id);
        return record;
      });
    } catch (error) {
      await unlink(destination).catch(() =>
        console.error("Upload cleanup failed"),
      );
      throw error;
    }
  } finally {
    activeUploads--;
  }
}

export async function readImage(
  database: Database,
  path: string,
  id: string,
  preview: boolean,
) {
  const asset = await database.mediaAsset.findFirst({
    where: {
      id,
      state: "ready",
      ...(preview
        ? {}
        : {
            OR: [
              {
                placements: {
                  some: {
                    projectRevision: {
                      sealedAt: { not: null },
                      currentFor: { some: { project: { archivedAt: null } } },
                    },
                  },
                },
              },
              {
                portraits: {
                  some: {
                    sealedAt: { not: null },
                    approvalRevokedAt: null,
                    currentFor: {
                      some: { testimonial: { withdrawnAt: null } },
                    },
                  },
                },
              },
            ],
          }),
    },
    select: { storageKey: true, mimeType: true },
  });
  if (
    !asset ||
    asset.storageKey !== id + ".webp" ||
    asset.mimeType !== "image/webp"
  )
    throw new ApiError(404, "not_found");
  try {
    return await readFile(join(path, asset.storageKey));
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      error.code === "ENOENT"
    )
      throw new ApiError(404, "not_found");
    throw error;
  }
}
