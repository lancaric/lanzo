import type { Database } from "../database/client.ts";
import { localMedia } from "../database/media.ts";
import type { OidcSettings } from "./config.ts";
import type { OidcTransport } from "./oidc.ts";
import { adminRouter } from "./admin-router.ts";

export function adminApi(
  database: Database,
  origin: string,
  oidc?: OidcSettings,
  transport?: OidcTransport,
  directory?: string,
) {
  return adminRouter(
    (work) => work(database),
    origin,
    oidc,
    transport,
    directory ? localMedia(directory) : undefined,
  );
}
