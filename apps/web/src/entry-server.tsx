import { renderToStaticMarkup, renderToString } from "react-dom/server";
import type {
  PublicProjectGroup,
  RenderPublicPage,
  RenderSitemap,
  SiteMode,
} from "@lanzo/shared";
import { asScriptJson, PublicHead } from "./components/seo/public-head";
import { PublicApp } from "./public-app";
import { renderPublicSitemap, resolvePublicPage } from "./public-page";

export function createServerRenderer(
  fallback?: (mode: SiteMode) => readonly PublicProjectGroup[],
) {
  const renderPublicPage: RenderPublicPage = (
    pathname,
    template,
    siteMode,
    catalog,
    override,
  ) => {
    const page =
      override ??
      resolvePublicPage(
        pathname,
        catalog,
        catalog ? undefined : fallback?.(siteMode),
      );
    if ("redirect" in page) return page;

    return {
      page,
      html: template
        .replace("__LANZO_LOCALE__", page.locale)
        .replace("<!--lanzo-head-->", () =>
          page.kind === "admin"
            ? '<title>LANZO. · Editorial</title><meta name="robots" content="noindex">'
            : renderToStaticMarkup(<PublicHead page={page} />),
        )
        .replace("<!--lanzo-app-->", () =>
          page.kind === "admin"
            ? '<div id="lanzo-editor"></div>'
            : renderToString(<PublicApp {...page} />),
        )
        .replace("<!--lanzo-page-->", () => asScriptJson(page)),
    };
  };
  const renderSitemap: RenderSitemap = (mode, catalog) =>
    renderPublicSitemap(catalog, catalog ? undefined : fallback?.(mode));
  return { renderPublicPage, renderSitemap };
}

export const { renderPublicPage, renderSitemap } = createServerRenderer();
