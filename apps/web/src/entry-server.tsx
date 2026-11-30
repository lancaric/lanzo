import { renderToStaticMarkup, renderToString } from "react-dom/server";
import type { RenderPublicPage } from "@lanzo/shared";
import { asScriptJson, PublicHead } from "./components/seo/public-head";
import { PublicApp } from "./public-app";
import { resolvePublicPage } from "./public-page";

export { renderSitemap } from "./public-page";

export const renderPublicPage: RenderPublicPage = (
  pathname,
  template,
  siteMode,
) => {
  const page = resolvePublicPage(pathname, siteMode);
  if ("redirect" in page) return page;

  return {
    page,
    html: template
      .replace("__LANZO_LOCALE__", page.locale)
      .replace("<!--lanzo-head-->", () =>
        renderToStaticMarkup(<PublicHead page={page} />),
      )
      .replace("<!--lanzo-app-->", () =>
        renderToString(<PublicApp {...page} />),
      )
      .replace("<!--lanzo-page-->", () => asScriptJson(page)),
  };
};
