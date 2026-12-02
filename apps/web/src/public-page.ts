import { canonicalOrigin, localePaths } from "@lanzo/shared";
import type {
  Locale,
  ProjectLinks,
  PublicCatalog,
  PublicProjectGroup,
  PublicPage,
  RenderSitemap,
  SiteMode,
} from "@lanzo/shared";
import { publishedProjects } from "./content/projects.server";

export function resolvePublicPage(
  pathname: string,
  siteMode: SiteMode,
  catalog?: PublicCatalog,
): PublicPage | { redirect: string; status?: 307 | 308 } {
  const locale: Locale =
    pathname === "/en" || pathname.startsWith(localePaths.en) ? "en" : "sk";
  if (pathname === "/" || pathname === "/sk" || pathname === "/en") {
    return { redirect: localePaths[locale] };
  }

  const projects: PublicProjectGroup[] =
    catalog?.projects ?? publishedProjects(siteMode);
  const localPages = projects.flatMap((project) =>
    project.pages.filter((page) => page.locale === locale),
  );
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
    return {
      locale,
      kind: "home",
      status: 200,
      projectLinks,
      projects:
        catalog &&
        localPages.map(({ path, detail }) => ({
          href: path,
          title: detail.title,
          description: detail.description,
          image: detail.image,
          tags: detail.tags,
        })),
      testimonials: catalog?.testimonials[locale],
    };
  }
  const canonicalPath = pathname.endsWith("/") ? pathname : pathname + "/";
  if (catalog?.alias?.from === canonicalPath)
    return { redirect: catalog.alias.to, status: 307 };
  for (const project of projects) {
    const local = project.pages.find((page) => page.path === canonicalPath);
    if (!local) continue;
    if (pathname !== canonicalPath) return { redirect: canonicalPath };
    const index = localPages.findIndex((page) => page.path === local.path);
    const previous = localPages[index - 1],
      next = localPages[index + 1];
    return {
      locale,
      status: 200,
      kind: "project",
      paths: Object.fromEntries(
        project.pages.map((page) => [page.locale, page.path]),
      ),
      project: {
        ...local.detail,
        previous: previous && {
          href: previous.path,
          title: previous.detail.title,
        },
        next: next && { href: next.path, title: next.detail.title },
      },
    };
  }
  return { locale, kind: "not-found", status: 404 };
}

export const renderSitemap: RenderSitemap = (siteMode, catalog) => {
  const paths = [
    ...Object.values(localePaths),
    ...(catalog?.projects ?? publishedProjects(siteMode)).flatMap(({ pages }) =>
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
