import { randomUUID } from "node:crypto";
import { ApiError, type Database } from "./client.ts";
import { actorTransaction, audit } from "./content.ts";

export type ImageStore = {
  put(key: string, data: Buffer): Promise<void>;
  get(key: string): Promise<Buffer | null>;
  remove(key: string): Promise<void>;
};
type ProcessImage = (
  input: Buffer,
  type: string,
) => Promise<{
  image: Buffer;
  thumbnail: Buffer;
  width: number;
  height: number;
}>;

export function createMedia(store: ImageStore, processImage: ProcessImage) {
  async function upload(
    database: Database,
    actor: string,
    input: Buffer,
    type: string,
  ) {
    const { image, thumbnail, width, height } = await processImage(input, type);
    const id = randomUUID();
    const storageKey = id + ".webp";
    // Create a recoverable record before writing any private bytes.
    await actorTransaction(database, actor, async (tx) => {
      await tx.mediaAsset.create({
        data: { id, storageKey, state: "pending", createdByAdminId: actor },
      });
    });
    await store.put(storageKey, image);
    await store.put(id + ".thumb.webp", thumbnail);
    return actorTransaction(database, actor, async (tx) => {
      const record = await tx.mediaAsset.update({
        where: { id, state: "pending" },
        data: {
          state: "ready",
          mimeType: "image/webp",
          byteSize: BigInt(image.length),
          width,
          height,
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
  }
  async function read(
    database: Database,

    id: string,
    preview: boolean,
    thumb = false,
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

    const data =
      (thumb && (await store.get(id + ".thumb.webp"))) ||
      (await store.get(asset.storageKey));
    if (!data) throw new ApiError(404, "not_found");
    return data;
  }

  async function remove(
    db: Database,
    actor: string,
    id: string,
    version: number,
  ) {
    await actorTransaction(db, actor, async (tx) => {
      const asset = await tx.mediaAsset.findUnique({
        where: { id },
        select: {
          version: true,
          state: true,
          storageKey: true,
          createdAt: true,
          _count: { select: { placements: true, portraits: true } },
        },
      });
      if (!asset) throw new ApiError(404, "not_found");
      if (asset.version !== version)
        throw new ApiError(409, "conflicting_change");
      if (asset._count.placements || asset._count.portraits)
        throw new ApiError(409, "media_in_use");
      if (asset.storageKey !== id + ".webp")
        throw new ApiError(409, "unknown_storage_key");
      if (
        asset.state === "pending" &&
        Date.now() - asset.createdAt.getTime() < 3600000
      )
        throw new ApiError(409, "upload_in_progress");
      if (asset.state !== "deleting")
        await tx.mediaAsset.update({
          where: { id, version },
          data: { state: "deleting", version: { increment: 1 } },
        });
    });
    await store.remove(id + ".thumb.webp");
    await store.remove(id + ".webp");
    await actorTransaction(db, actor, async (tx) => {
      const result = await tx.mediaAsset.deleteMany({
        where: { id, state: "deleting" },
      });
      if (result.count) await audit(tx, actor, "purge", "media_asset", id);
    });
  }
  return { upload, read, remove };
}
