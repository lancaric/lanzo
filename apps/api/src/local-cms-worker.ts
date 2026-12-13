import { z } from "zod";
import {
  workerMedia,
  type LocalMediaBindings,
} from "./database/worker-media.ts";
import {
  loadPublicCatalog,
  loadProjectPreview,
} from "./database/public-catalog.ts";
import template from "lanzo:worker-html";
import { renderPublicPage, renderSitemap } from "lanzo:worker-ssr";
import { manifest } from "lanzo:worker-assets";
import { createWorker, getWorkerRequest } from "./worker-runtime.ts";
import { ApiError } from "./api-error.ts";
import { adminRouter } from "./admin/admin-router.ts";
import { readAdminConfig } from "./admin/config.ts";
import type { RunDatabase } from "./admin/database-handler.ts";
import { authenticate } from "./admin/sessions.ts";

const issuer = "https://issuer.lanzo.test";
const privateHeaders = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex",
};

const run: RunDatabase = (work) => {
  const request = getWorkerRequest();
  if (!request) throw new ApiError(503, "database_unavailable");
  // Express owns validation and error mapping for these handlers.
  return request.database.run(work, (error) => error);
};

type LocalBindings = LocalMediaBindings & {
  LANZO_SITE_MODE?: string;
  LANZO_WORKER_ORIGIN?: string;
  LANZO_ADMIN_ORIGIN?: string;
  LANZO_OIDC_ISSUER?: string;
  LANZO_OIDC_CLIENT_ID?: string;
  LANZO_OIDC_CLIENT_SECRET?: string;
  LANZO_OIDC_REQUIRED_ACR?: string;
  LANZO_OIDC_ID_TOKEN_ALG?: string;
  HYPERDRIVE?: { connectionString: string };
  MOCK_OIDC?: { fetch(request: Request): Promise<Response> };
};

let worker: ReturnType<typeof createWorker> | undefined;
export default {
  async fetch(
    request: Request,
    env: LocalBindings,
    ctx: { waitUntil(task: Promise<unknown>): void },
  ) {
    try {
      const origin = env.LANZO_ADMIN_ORIGIN;
      if (
        !origin ||
        !/^https:\/\/localhost(?::[0-9]+)?$/.test(origin) ||
        new URL(origin).origin !== origin
      )
        throw new Error();
      if (new URL(request.url).origin !== origin)
        return new Response("Not found", {
          status: 404,
          headers: privateHeaders,
        });
      const {
        HYPERDRIVE,
        MOCK_OIDC,
        MEDIA_BUCKET,
        IMAGE_PROCESSOR,
        ...config
      } = env;
      if (
        config.LANZO_SITE_MODE !== "local" ||
        config.LANZO_WORKER_ORIGIN !== origin ||
        config.LANZO_ADMIN_ORIGIN !== origin ||
        config.LANZO_OIDC_ISSUER !== issuer ||
        !MOCK_OIDC ||
        !HYPERDRIVE
      )
        throw new Error();
      const url = new URL(HYPERDRIVE.connectionString);
      if (
        url.pathname !== "/lanzo_phase5_disposable" ||
        url.username !== "test_app" ||
        !(
          url.hostname.endsWith(".hyperdrive.local") ||
          url.hostname === "127.0.0.1" ||
          url.hostname === "localhost"
        )
      )
        throw new Error();
      const admin = readAdminConfig(
        { ...config, LANZO_LOCAL_DATABASE_URL: url.href },
        "local",
      );
      if (!admin?.oidc) throw new Error();
      const media = workerMedia({ MEDIA_BUCKET, IMAGE_PROCESSOR });
      worker ??= createWorker(
        (mode) => ({
          render: async (path, override) =>
            renderPublicPage(
              path,
              template,
              mode,
              override
                ? undefined
                : await run((db) =>
                    loadPublicCatalog(db, Boolean(media), path),
                  ),
              override,
            ),
          sitemap: async () =>
            renderSitemap(
              mode,
              await run((db) => loadPublicCatalog(db, Boolean(media))),
            ),
        }),
        adminRouter(
          run,
          origin,
          admin.oidc,
          (url, options) => {
            if (new URL(url).origin !== issuer) throw new Error();
            return MOCK_OIDC.fetch(
              new Request(url, {
                ...options,
                body:
                  options.body instanceof Uint8Array
                    ? new Uint8Array(options.body)
                    : options.body,
              }),
            );
          },
          media,
          true,
        ),
        { manifest, preview: true },
        (app, web) => {
          app.get("/project-media/:id", async (req, res) => {
            if (!media) throw new ApiError(404, "not_found");
            const id = z.uuid().safeParse(req.params.id);
            if (!id.success) throw new ApiError(404, "not_found");
            res
              .set("Cross-Origin-Resource-Policy", "same-origin")
              .type("image/webp")
              .send(
                await run((db) => media.read(db, id.data.toLowerCase(), false)),
              );
          });
          app.get("/admin/preview/:id", async (req, res) => {
            const preview = await run(async (db) => {
              await authenticate(db, req);
              const id = z.uuid().safeParse(req.params.id);
              if (!id.success) throw new ApiError(404, "not_found");
              return loadProjectPreview(db, id.data, Boolean(media));
            });
            const page = await web.render(req.path, preview);
            if (!("html" in page))
              throw new ApiError(503, "editor_unavailable");
            res
              .set("Content-Language", preview.locale)
              .type("html")
              .send(page.html);
          });
          app.get("/admin/", async (req, res) => {
            res.set(privateHeaders);
            await run((db) => authenticate(db, req));
            const page = await web.render(req.path, {
              kind: "admin",
              locale: "en",
              status: 200,
              oidc: true,
            });
            if (!("html" in page))
              throw new ApiError(503, "editor_unavailable");
            res.type("html").send(page.html);
          });
        },
      );
      const response = await worker.fetch(request, env, ctx);
      const result = new Response(response.body, response);
      for (const [name, value] of Object.entries(privateHeaders))
        result.headers.set(name, value);
      return result;
    } catch {
      return new Response("CMS unavailable", {
        status: 503,
        headers: privateHeaders,
      });
    }
  },
};
