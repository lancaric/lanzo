import { mkdir, readFile, realpath, unlink, writeFile } from "node:fs/promises";
import { isAbsolute, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import type { SiteMode } from "@lanzo/shared";
import { createMedia, type ImageStore } from "./media-store.ts";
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
export async function normalizeImage(input: Buffer, contentType: string) {
  if (!Buffer.isBuffer(input)) throw new ApiError(415, "invalid_image_type");
  if (input.length > 8 * 1024 * 1024)
    throw new ApiError(413, "payload_too_large");
  const format = formatOf(input);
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
    const thumbnail = await sharp(data)
      .resize(400, 300, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 76 })
      .toBuffer();
    return { image: data, thumbnail, width: info.width, height: info.height };
  } finally {
    activeUploads--;
  }
}

export function fileStore(path: string): ImageStore {
  return {
    put: (key, bytes) =>
      writeFile(join(path, key), bytes, { flag: "wx", mode: 0o600 }),
    async get(key) {
      try {
        return await readFile(join(path, key));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw error;
      }
    },
    async remove(key) {
      try {
        await unlink(join(path, key));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
    },
  };
}
export function localMedia(directory: string) {
  return createMedia(fileStore(directory), normalizeImage);
}
export function readImage(
  db: Database,
  path: string,
  id: string,
  preview: boolean,
) {
  return localMedia(path).read(db, id, preview);
}
