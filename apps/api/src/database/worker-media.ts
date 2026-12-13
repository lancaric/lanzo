import { createMedia } from "./media-store.ts";
import { ApiError } from "./client.ts";

export type LocalMediaBindings = {
  MEDIA_BUCKET?: {
    put(key: string, bytes: Uint8Array): Promise<unknown>;
    get(key: string): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>;
    delete(key: string): Promise<void>;
  };
  IMAGE_PROCESSOR?: { fetch(req: Request): Promise<Response> };
};

export function workerMedia({
  MEDIA_BUCKET: bucket,
  IMAGE_PROCESSOR: processor,
}: LocalMediaBindings) {
  if (!bucket || !processor) return;
  return createMedia(
    {
      async put(key, data) {
        await bucket.put(key, data);
      },
      async get(key) {
        const object = await bucket.get(key);
        return object ? Buffer.from(await object.arrayBuffer()) : null;
      },
      remove: (key) => bucket.delete(key),
    },
    async (data, type) => {
      const response = await processor.fetch(
        new Request("https://processor.local/image", {
          method: "POST",
          headers: { "content-type": type },
          body: new Uint8Array(data),
        }),
      );
      if (!response.ok) {
        const code = (
          {
            413: "payload_too_large",
            415: "invalid_image_type",
            422: "invalid_image",
            429: "upload_busy",
          } as Record<number, string>
        )[response.status];
        throw new ApiError(
          code ? response.status : 503,
          code ?? "media_processor_unavailable",
        );
      }
      const width = Number(response.headers.get("x-width"));
      const height = Number(response.headers.get("x-height"));
      const split = Number(response.headers.get("x-image-length"));
      const bytes = Buffer.from(await response.arrayBuffer());
      if (
        !Number.isInteger(width) ||
        width < 1 ||
        width > 2400 ||
        !Number.isInteger(height) ||
        height < 1 ||
        height > 1800 ||
        !Number.isSafeInteger(split) ||
        split <= 0 ||
        split >= bytes.length
      )
        throw new ApiError(503, "media_processor_unavailable");
      return {
        image: bytes.subarray(0, split),
        thumbnail: bytes.subarray(split),
        width,
        height,
      };
    },
  );
}
