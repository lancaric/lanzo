import { createServer } from "node:http";
import express from "express";
import { configureApp } from "./app.ts";
import { readRuntimeEnv } from "./env.ts";
import { configureWeb } from "./web-runtime.ts";
import { readAdminConfig } from "./admin/config.ts";
import { adminApi } from "./admin/api.ts";
import { ApiError, createDatabase } from "./database/client.ts";
import { mediaDirectory, readImage } from "./database/media.ts";
import {
  loadProjectPreview,
  loadPublicCatalog,
} from "./database/public-catalog.ts";
import { authenticate } from "./admin/sessions.ts";
import { z } from "zod";

async function main() {
  const production = process.argv.includes("--production");
  process.env.NODE_ENV = production ? "production" : "development";
  const { host, port, siteMode, stagingPassword } = readRuntimeEnv(process.env);
  if (!production && siteMode !== "local") {
    throw new Error(
      "Staging and public site modes require the production build",
    );
  }
  const app = express();
  const server = createServer(app);
  const admin = readAdminConfig(process.env, siteMode);
  const database = admin && createDatabase(admin.databaseUrl);
  const media =
    database && (await mediaDirectory(process.env.LANZO_MEDIA_DIR, siteMode));

  if (admin && database) {
    server.once(
      "close",
      () =>
        void database.$disconnect().catch(() => {
          console.error("Database disconnect failed");
        }),
    );
  }
  await configureApp(app, {
    siteMode,
    stagingPassword,
    cacheRedirects: !database,
    adminApi:
      admin && database
        ? adminApi(database, admin.origin, admin.oidc, undefined, media)
        : undefined,
    mountMedia(app) {
      if (!database || !media) return;
      app.get("/project-media/:id", async (req, res) => {
        res.set({
          "Cache-Control": "no-store",
          "Cross-Origin-Resource-Policy": "same-origin",
        });
        const id = z.uuid().safeParse(req.params.id);
        if (!id.success) throw new ApiError(404, "not_found");
        res
          .type("image/webp")
          .send(await readImage(database, media, id.data.toLowerCase(), false));
      });
    },
    configureWeb: (app) =>
      configureWeb(
        app,
        server,
        production,
        siteMode,
        database &&
          (async (pathname) => {
            try {
              return await loadPublicCatalog(
                database,
                Boolean(media),
                pathname,
              );
            } catch {
              throw new ApiError(503, "catalog_unavailable");
            }
          }),
      ),
    mountAdminPages(app, { render }) {
      if (!database) return;
      app.get("/admin/", async (req, res) => {
        const response = await render(req.path, {
          kind: "admin",
          status: 200,
          locale: "en",
          oidc: Boolean(admin?.oidc),
        });
        if ("html" in response)
          res
            .set({
              "Cache-Control": "private, no-store",
              "X-Robots-Tag": "noindex",
              "Referrer-Policy": "no-referrer",
            })
            .type("html")
            .send(response.html);
      });
      app.get("/admin/preview/:id", async (req, res) => {
        res.set({
          "Cache-Control": "private, no-store",
          "X-Robots-Tag": "noindex",
          "Referrer-Policy": "no-referrer",
        });
        await authenticate(database, req);
        const id = z.uuid().safeParse(req.params.id);
        if (!id.success) throw new ApiError(404, "not_found");
        const preview = await loadProjectPreview(
          database,
          id.data,
          Boolean(media),
        );
        const response = await render(req.path, preview);
        if ("html" in response)
          res
            .set("Content-Language", preview.locale)
            .type("html")
            .send(response.html);
      });
    },
  });

  server.on("error", (error) => {
    console.error(error.message);
    process.exit(1);
  });
  server.listen(port, host, () => {
    const address = server.address();
    if (address && typeof address !== "string") {
      const urlHost =
        address.family === "IPv6" ? `[${address.address}]` : address.address;
      console.log(
        `LANZO ${production ? "production" : "development"} listening at http://${urlHost}:${address.port}`,
      );
    }
  });
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exit(1);
});
