export const localePaths = { sk: "/sk/", en: "/en/" } as const;

export type Locale = keyof typeof localePaths;

export const canonicalOrigin = "https://lanzo.sk";
export const siteModes = ["local", "staging", "public"] as const;
export type SiteMode = (typeof siteModes)[number];

export const projectSegments = { sk: "projekty", en: "projects" } as const;

export function projectPath(locale: Locale, slug: string) {
  return `${localePaths[locale]}${projectSegments[locale]}/${slug}/`;
}

export type ProjectImage = { src: string; alt: string; caption?: string };

export const projectLinkMaxLength = 2048;

export function projectHttpsUrl(value: string) {
  if (
    value.length > projectLinkMaxLength ||
    !/^https:\/\/[^/?#\\\s][^\\\s]*$/i.test(value)
  )
    return undefined;
  try {
    const url = new URL(value);
    if (
      !url.username &&
      !url.password &&
      url.href.length <= projectLinkMaxLength
    )
      return url.href;
  } catch {
    return undefined;
  }
}

export type ProjectDetail = {
  title: string;
  description: string;
  body: string;
  image?: ProjectImage;
  gallery?: ProjectImage[];
  socialImage?: ProjectImage;
  seoTitle?: string;
  seoDescription?: string;
  liveDemoUrl?: string;
  githubUrl?: string;
  category?: string;
  tags?: string[];
  previous?: ProjectLink;
  next?: ProjectLink;
  fixture: boolean;
};

export type ProjectLink = { title: string; href: string };
export type ProjectLinks = Partial<Record<string, ProjectLink>>;
export type ProjectCard = ProjectLink &
  Pick<ProjectDetail, "description" | "image" | "tags">;
export type PublicTestimonial = {
  id: string;
  quote: string;
  author: string;
  context?: string;
  portrait?: string;
};

export type PublicProjectGroup = {
  id: string;
  category: string;
  pages: { locale: Locale; path: string; detail: ProjectDetail }[];
};

export type PublicCatalog = {
  projects: PublicProjectGroup[];
  testimonials: Record<Locale, PublicTestimonial[]>;
  alias?: { from: string; to: string };
};

export type WebPageOverride =
  | { kind: "admin"; locale: Locale; status: 200; oidc: boolean }
  | (Extract<PublicPage, { kind: "project" }> & { preview: true });

export type PublicPage = { locale: Locale } & (
  | {
      kind: "home";
      status: 200;
      projectLinks: ProjectLinks;
      projects?: ProjectCard[];
      testimonials?: PublicTestimonial[];
    }
  | {
      kind: "project";
      status: 200;
      paths: Partial<Record<Locale, string>>;
      project: ProjectDetail;
      preview?: true;
    }
  | { kind: "not-found"; status: 404 }
);

export type RenderPublicPage = (
  pathname: string,
  template: string,
  siteMode: SiteMode,
  catalog?: PublicCatalog,
  override?: WebPageOverride,
) =>
  | { redirect: string; status?: 307 | 308 }
  | { page: PublicPage | WebPageOverride; html: string };

export type RenderSitemap = (
  siteMode: SiteMode,
  catalog?: PublicCatalog,
) => string;
