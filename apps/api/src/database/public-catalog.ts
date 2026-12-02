import { projectHttpsUrl, projectPath } from "@lanzo/shared";
import type {
  Locale,
  ProjectDetail,
  ProjectImage,
  PublicCatalog,
  PublicPage,
  PublicProjectGroup,
} from "@lanzo/shared";
import type { Prisma } from "../generated/prisma/client.ts";
import { ApiError } from "./client.ts";
import type { Database } from "./client.ts";

const locales = ["sk", "en"] as const;
const revisionSelect = {
  title: true,
  summary: true,
  body: true,
  seoTitle: true,
  seoDescription: true,
  showLiveDemo: true,
  liveDemoUrl: true,
  showGitHub: true,
  githubUrl: true,
  slug: true,
  sealedAt: true,
  placements: {
    orderBy: { sortOrder: "asc" },
    select: {
      role: true,
      altText: true,
      caption: true,
      asset: { select: { id: true, state: true } },
    },
  },
} as const satisfies Prisma.ProjectRevisionSelect;

const projectTaxonomy = {
  category: {
    select: {
      key: true,
      translations: { select: { locale: true, label: true } },
    },
  },
  tags: {
    orderBy: { tag: { key: "asc" } },
    select: {
      tag: {
        select: { translations: { select: { locale: true, label: true } } },
      },
    },
  },
} as const satisfies Prisma.ProjectSelect;

export const publicImagePath = (id: string) => "/project-media/" + id;
export const privateImagePath = (id: string) =>
  "/api/admin/media/" + id + "/content";

function projectDetail(
  revision: Prisma.ProjectRevisionGetPayload<{ select: typeof revisionSelect }>,
  project: Prisma.ProjectGetPayload<{ select: typeof projectTaxonomy }>,
  locale: Locale,
  mediaAvailable: boolean,
  preview = false,
): ProjectDetail {
  const media = (role: "cover" | "social" | "gallery"): ProjectImage[] =>
    mediaAvailable
      ? revision.placements
          .filter((p) => p.role === role && p.asset.state === "ready")
          .map((p) => ({
            src: (preview ? privateImagePath : publicImagePath)(p.asset.id),
            alt: p.altText,
            caption: p.caption ?? undefined,
          }))
      : [];
  return {
    title: revision.title,
    description: revision.summary,
    body: revision.body,
    category: project.category?.translations.find(
      (label) => label.locale === locale,
    )?.label,
    tags: project.tags.flatMap(({ tag }) => {
      const label = tag.translations.find((entry) => entry.locale === locale);
      return label ? [label.label] : [];
    }),
    image: media("cover")[0],
    gallery: media("gallery"),
    socialImage: media("social")[0],
    seoTitle: revision.seoTitle ?? undefined,
    seoDescription: revision.seoDescription ?? undefined,
    liveDemoUrl:
      revision.showLiveDemo && revision.liveDemoUrl
        ? projectHttpsUrl(revision.liveDemoUrl)
        : undefined,
    githubUrl:
      revision.showGitHub && revision.githubUrl
        ? projectHttpsUrl(revision.githubUrl)
        : undefined,
    fixture: false,
  };
}

export function loadPublicCatalog(
  database: Database,
  mediaAvailable: boolean,
  pathname?: string,
): Promise<PublicCatalog> {
  return database.$transaction(
    async (tx) => {
      const rows = await tx.project.findMany({
        where: {
          archivedAt: null,
          translations: {
            some: { publishedRevision: { sealedAt: { not: null } } },
          },
        },
        orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
        select: {
          id: true,
          ...projectTaxonomy,
          translations: {
            where: { publishedRevision: { sealedAt: { not: null } } },
            select: {
              locale: true,
              publishedRevision: { select: revisionSelect },
            },
          },
        },
      });
      const projects: PublicProjectGroup[] = rows.map((row) => ({
        id: row.id,
        category: row.category?.key ?? "",
        pages: row.translations.flatMap(
          ({ locale, publishedRevision: revision }) =>
            revision?.slug
              ? [
                  {
                    locale,
                    path: projectPath(locale, revision.slug),
                    detail: projectDetail(
                      revision,
                      row,
                      locale,
                      mediaAvailable,
                    ),
                  },
                ]
              : [],
        ),
      }));
      const quotes = await tx.testimonial.findMany({
        where: {
          withdrawnAt: null,
          translations: {
            some: {
              publishedRevision: {
                sealedAt: { not: null },
                approvalRevokedAt: null,
              },
            },
          },
        },
        orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
        select: {
          id: true,
          translations: {
            where: {
              publishedRevision: {
                sealedAt: { not: null },
                approvalRevokedAt: null,
              },
            },
            select: {
              locale: true,
              publishedRevision: {
                select: {
                  quoteText: true,
                  authorName: true,
                  authorContext: true,
                  portrait: { select: { id: true, state: true } },
                },
              },
            },
          },
        },
      });
      const testimonials: PublicCatalog["testimonials"] = { sk: [], en: [] };
      for (const row of quotes)
        for (const {
          locale,
          publishedRevision: revision,
        } of row.translations) {
          if (revision)
            testimonials[locale].push({
              id: row.id,
              quote: revision.quoteText,
              author: revision.authorName,
              context: revision.authorContext ?? undefined,
              portrait:
                mediaAvailable && revision.portrait?.state === "ready"
                  ? publicImagePath(revision.portrait.id)
                  : undefined,
            });
        }

      const match = pathname?.match(
        /^\/(sk\/projekty|en\/projects)\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?$/,
      );
      const locale = locales.find((language) =>
        match?.[1].startsWith(language + "/"),
      );
      if (!match || !locale || match[2].length > 100)
        return { projects, testimonials };
      const slug = match[2];
      const from = projectPath(locale, slug);
      const historical = await tx.projectSlug.findUnique({
        where: { locale_slug: { locale, slug } },
        select: { projectId: true },
      });
      const to = projects
        .find((project) => project.id === historical?.projectId)
        ?.pages.find((page) => page.locale === locale)?.path;
      return {
        projects,
        testimonials,
        alias: to && to !== from ? { from, to } : undefined,
      };
    },
    { isolationLevel: "RepeatableRead" },
  );
}

export async function loadProjectPreview(
  database: Database,
  revisionId: string,
  mediaAvailable: boolean,
): Promise<Extract<PublicPage, { kind: "project" }> & { preview: true }> {
  const revision = await database.projectRevision.findUnique({
    where: { id: revisionId },
    select: {
      ...revisionSelect,
      locale: true,
      translation: { select: { project: { select: projectTaxonomy } } },
    },
  });
  if (!revision) throw new ApiError(404, "not_found");
  const { locale } = revision;
  return {
    kind: "project",
    status: 200,
    locale,
    paths: {},
    preview: true,
    project: projectDetail(
      revision,
      revision.translation.project,
      locale,
      mediaAvailable,
      true,
    ),
  };
}
