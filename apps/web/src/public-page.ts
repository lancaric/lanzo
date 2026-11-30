import { canonicalOrigin, localePaths } from "@lanzo/shared";
import type {
  Locale,
  ProjectLinks,
  PublicPage,
  RenderSitemap,
  SiteMode,
} from "@lanzo/shared";
import { publishedProjects } from "./content/projects.server";

export function resolvePublicPage(
  pathname: string,
  siteMode: SiteMode,
): PublicPage | { redirect: string } {
  const locale: Locale =
    pathname === "/en" || pathname.startsWith(localePaths.en) ? "en" : "sk";
  if (pathname === "/" || pathname === "/sk" || pathname === "/en") {
    return { redirect: localePaths[locale] };
  }

  const projects = publishedProjects(siteMode);
  if (pathname === localePaths[locale]) {
    const projectLinks: ProjectLinks = {};
    for (const project of projects) {
      const local = project.pages.find((page) => page.locale === locale);
      if (local && !projectLinks[project.category]) {
        projectLinks[project.category] = {
          title: local.detail.title,
          href: local.path,
        };
      }
    }
    return { locale, kind: "home", status: 200, projectLinks };
  }
  const canonicalPath = pathname.endsWith("/") ? pathname : pathname + "/";
  for (const project of projects) {
    const local = project.pages.find((page) => page.path === canonicalPath);
    if (!local) continue;
    if (pathname !== canonicalPath) return { redirect: canonicalPath };
    return {
      locale,
      status: 200,
      kind: "project",
      paths: Object.fromEntries(
        project.pages.map((page) => [page.locale, page.path]),
      ),
      project: local.detail,
    };
  }
  return { locale, kind: "not-found", status: 404 };
}

export const renderSitemap: RenderSitemap = (siteMode) => {
  const paths = [
    ...Object.values(localePaths),
    ...publishedProjects(siteMode).flatMap(({ pages }) =>
      pages.map(({ path }) => path),
    ),
  ];
  const entries = paths.map((path) => {
    const url = new URL(path, canonicalOrigin).href
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
    return `  <url><loc>${url}</loc></url>`;
  });
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries,
    "</urlset>",
  ].join("\n");
};
