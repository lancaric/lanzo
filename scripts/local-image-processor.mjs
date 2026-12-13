import { Buffer } from "node:buffer";
import { normalizeImage } from "../apps/api/dist/database/media.js";
import { ApiError } from "../apps/api/dist/api-error.js";

export async function processLocalImage(request) {
  try {
    const { image, thumbnail, width, height } = await normalizeImage(
      Buffer.from(await request.arrayBuffer()),
      request.headers.get("content-type"),
    );
    return new globalThis.Response(Buffer.concat([image, thumbnail]), {
      headers: {
        "x-image-length": String(image.length),
        "x-width": String(width),
        "x-height": String(height),
      },
    });
  } catch (error) {
    return new globalThis.Response(null, {
      status: error instanceof ApiError ? error.status : 503,
    });
  }
}
