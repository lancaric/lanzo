import { createServer } from "node:http";
import express from "express";
import type { ErrorRequestHandler } from "express";
import { readRuntimeEnv } from "./env.ts";
import { configureWeb } from "./web-runtime.ts";
import { configureSiteAccess } from "./site-access.ts";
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

  app.disable("x-powered-by");
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    next();
  });
  configureSiteAccess(app, siteMode, stagingPassword);
  app.use("/api", (_req, res, next) => {
    res.set("X-Robots-Tag", "noindex");
    next();
  });
  app.get("/api/health", (_req, res) =>
    res.set("Cache-Control", "no-store").json({ status: "ok" }),
  );
  if (admin && database) {
    app.use(
      "/api/admin",
      adminApi(database, admin.origin, admin.oidc, undefined, media),
    );
    server.once(
      "close",
      () =>
        void database.$disconnect().catch(() => {
          console.error("Database disconnect failed");
        }),
    );
  }
  app.use("/api", (_req, res) => res.status(404).json({ error: "Not found" }));

  if (database && media)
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

  const { render, sitemap } = await configureWeb(
    app,
    server,
    production,
    siteMode,
    database &&
      (async (pathname) => {
        try {
          return await loadPublicCatalog(database, Boolean(media), pathname);
        } catch {
          throw new ApiError(503, "catalog_unavailable");
        }
      }),
  );
  if (database) {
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
  }
  app.get("/sitemap.xml", async (_req, res) => {
    res
      .set("Cache-Control", "no-store")
      .type("application/xml")
      .send(await sitemap());
  });
  app.get(/.*/, async (req, res) => {
    const pathname = req.path;
    const result = await render(pathname);
    if ("redirect" in result) {
      const query = req.url.slice(pathname.length);
      if (database) res.set("Cache-Control", "no-store");
      res.redirect(result.status ?? 308, `${result.redirect}${query}`);
      return;
    }

    const { page, html } = result;
    res.set({
      "Cache-Control": "no-store",
      "Content-Language": page.locale,
    });
    if (page.status === 404) res.set("X-Robots-Tag", "noindex");
    res.status(page.status).type("html").send(html);
  });
  app.use((_req, res) => res.set("X-Robots-Tag", "noindex").sendStatus(404));

  const handleError: ErrorRequestHandler = (error, _req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }
    if (!(error instanceof ApiError)) console.error("Public request failed");
    res
      .set("X-Robots-Tag", "noindex")
      .status(error instanceof ApiError ? error.status : 500)
      .type("text")
      .send(error instanceof ApiError ? error.code : "Internal server error");
  };
  app.use(handleError);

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
