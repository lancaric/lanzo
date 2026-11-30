export const localePaths = { sk: "/sk/", en: "/en/" } as const;

export type Locale = keyof typeof localePaths;

export const canonicalOrigin = "https://lanzo.sk";
export const siteModes = ["local", "staging", "public"] as const;
export type SiteMode = (typeof siteModes)[number];

export type ProjectDetail = {
  title: string;
  description: string;
  body: string;
  image: { src: string; alt: string };
  fixture: boolean;
};

export type ProjectLink = { title: string; href: string };
export type ProjectLinks = Partial<Record<string, ProjectLink>>;

export type PublicPage = { locale: Locale } & (
  | { kind: "home"; status: 200; projectLinks: ProjectLinks }
  | {
      kind: "project";
      status: 200;
      paths: Partial<Record<Locale, string>>;
      project: ProjectDetail;
    }
  | { kind: "not-found"; status: 404 }
);

export type RenderPublicPage = (
  pathname: string,
  template: string,
  siteMode: SiteMode,
) => { redirect: string } | { page: PublicPage; html: string };

export type RenderSitemap = (siteMode: SiteMode) => string;
