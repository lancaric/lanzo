import { readFile } from "node:fs/promises";
import type { Server } from "node:http";
import { fileURLToPath } from "node:url";
import type {
  PublicCatalog,
  RenderPublicPage,
  RenderSitemap,
  SiteMode,
  WebPageOverride,
} from "@lanzo/shared";
import express from "express";
import type { Express } from "express";

const webRoot = new URL("../../web/", import.meta.url);

type ServerEntry = {
  renderPublicPage: RenderPublicPage;
  renderSitemap: RenderSitemap;
};
type Render = (
  pathname: string,
  override?: WebPageOverride,
) => ReturnType<RenderPublicPage> | Promise<ReturnType<RenderPublicPage>>;

export async function configureWeb(
  app: Express,
  server: Server,
  production: boolean,
  siteMode: SiteMode,
  catalog?: (pathname?: string) => Promise<PublicCatalog>,
): Promise<{ render: Render; sitemap: () => string | Promise<string> }> {
  if (production) {
    const template = await readFile(
      new URL("dist/client/index.html", webRoot),
      "utf8",
    );
    const entry: ServerEntry = await import(
      new URL("dist/server/entry-server.js", webRoot).href
    );
    app.use(
      "/assets",
      express.static(fileURLToPath(new URL("dist/client/assets/", webRoot)), {
        immutable: true,
        maxAge: "1y",
        cacheControl: siteMode === "public",
      }),
    );
    app.use("/assets", (_req, res) => res.sendStatus(404));
    app.use(
      "/media",
      express.static(fileURLToPath(new URL("dist/client/media/", webRoot)), {
        maxAge: "1h",
        cacheControl: siteMode === "public",
      }),
    );
    app.use("/media", (_req, res) => res.sendStatus(404));
    return {
      render: async (pathname, override) =>
        entry.renderPublicPage(
          pathname,
          template,
          siteMode,
          override ? undefined : await catalog?.(pathname),
          override,
        ),
      sitemap: async () => entry.renderSitemap(siteMode, await catalog?.()),
    };
  }

  const { createServer } = await import("vite");
  const vite = await createServer({
    root: fileURLToPath(webRoot),
    server: { middlewareMode: true, hmr: { server } },
  });
  app.use(vite.middlewares);

  const loadEntry = () =>
    vite.ssrLoadModule("/src/entry-server.tsx") as Promise<ServerEntry>;
  return {
    async render(pathname, override) {
      const source = await readFile(new URL("index.html", webRoot), "utf8");
      const template = await vite.transformIndexHtml(pathname, source);
      try {
        const entry = await loadEntry();
        return entry.renderPublicPage(
          pathname,
          template,
          siteMode,
          override ? undefined : await catalog?.(pathname),
          override,
        );
      } catch (error) {
        if (error instanceof Error) vite.ssrFixStacktrace(error);
        throw error;
      }
    },
    async sitemap() {
      return (await loadEntry()).renderSitemap(siteMode, await catalog?.());
    },
  };
}
