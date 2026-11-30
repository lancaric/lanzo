import { createServer } from "node:http";
import express from "express";
import type { ErrorRequestHandler } from "express";
import { readRuntimeEnv } from "./env.ts";
import { configureWeb } from "./web-runtime.ts";
import { configureSiteAccess } from "./site-access.ts";
import { readAdminConfig } from "./admin/config.ts";
import { adminApi } from "./admin/api.ts";
import { createDatabase } from "./database/client.ts";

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
  if (admin) {
    const database = createDatabase(admin.databaseUrl);
    app.use("/api/admin", adminApi(database, admin.origin, admin.oidc));
    server.once(
      "close",
      () =>
        void database.$disconnect().catch(() => {
          console.error("Database disconnect failed");
        }),
    );
  }
  app.use("/api", (_req, res) => res.status(404).json({ error: "Not found" }));

  const { render, sitemap } = await configureWeb(
    app,
    server,
    production,
    siteMode,
  );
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
      res.redirect(308, `${result.redirect}${query}`);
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
    console.error(error);
    res
      .set("X-Robots-Tag", "noindex")
      .status(500)
      .type("text")
      .send("Internal server error");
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
