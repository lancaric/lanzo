import type { ErrorRequestHandler, Express, RequestHandler } from "express";
import type {
  RenderPublicPage,
  SiteMode,
  WebPageOverride,
} from "@lanzo/shared";
import { ApiError } from "./api-error.ts";
import { publicForms } from "./public-forms.ts";
import { configureSiteAccess } from "./site-access.ts";

export type WebRuntime = {
  render: (
    pathname: string,
    override?: WebPageOverride,
  ) => ReturnType<RenderPublicPage> | Promise<ReturnType<RenderPublicPage>>;
  sitemap: () => string | Promise<string>;
};

type AppOptions = {
  siteMode: SiteMode;
  stagingPassword?: string;
  configureWeb: (app: Express) => WebRuntime | Promise<WebRuntime>;
  requestContext?: RequestHandler;
  databaseReadiness?: RequestHandler;
  adminApi?: RequestHandler;
  mountMedia?: (app: Express) => void;
  mountAdminPages?: (app: Express, web: WebRuntime) => void;
  cacheRedirects?: boolean;
};

export async function configureApp(app: Express, options: AppOptions) {
  app.disable("x-powered-by");
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    next();
  });
  configureSiteAccess(app, options.siteMode, options.stagingPassword);
  if (options.requestContext) app.use(options.requestContext);
  app.use("/api", (_req, res, next) => {
    res.set("X-Robots-Tag", "noindex");
    next();
  });
  app.get("/api/health", (_req, res) =>
    res.set("Cache-Control", "no-store").json({ status: "ok" }),
  );
  if (options.databaseReadiness)
    app.get("/api/health/database", options.databaseReadiness);
  if (options.adminApi) app.use("/api/admin", options.adminApi);
  app.use("/api", publicForms());
  app.use("/api", (_req, res) => res.status(404).json({ error: "Not found" }));

  options.mountMedia?.(app);
  const web = await options.configureWeb(app);
  options.mountAdminPages?.(app, web);

  app.get("/sitemap.xml", async (_req, res) => {
    res
      .set("Cache-Control", "no-store")
      .type("application/xml")
      .send(await web.sitemap());
  });
  app.get(/.*/, async (req, res) => {
    const pathname = req.path;
    const result = await web.render(pathname);
    if ("redirect" in result) {
      const query = req.url.slice(pathname.length);
      if (!options.cacheRedirects) res.set("Cache-Control", "no-store");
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
}
