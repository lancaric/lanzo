import type { Locale } from "@lanzo/shared";

export type ItemKind = "projects" | "testimonials";
export type Placement = {
  mediaAssetId: string;
  role: "cover" | "social" | "gallery";
  sortOrder: number;
  altText: string;
  caption: string | null;
};
export type Revision = {
  id: string;
  sealedAt: string | null;
  createdAt: string;
  basePublishedRevisionId: string | null;
  slug?: string | null;
  title?: string;
  summary?: string;
  body?: string;
  seoTitle?: string | null;
  seoDescription?: string | null;
  showLiveDemo?: boolean;
  liveDemoUrl?: string | null;
  showGitHub?: boolean;
  githubUrl?: string | null;
  placements?: Placement[];
  quoteText?: string;
  authorName?: string;
  authorContext?: string | null;
  portraitMediaId?: string | null;
  approvalReference?: string | null;
  approvalRevokedAt?: string | null;
  approvedAt?: string | null;
};
export type Translation = {
  locale: Locale;
  version: number;
  publishedRevisionId: string | null;
  publishedRevision?: { title?: string; authorName?: string };
  revisions: Revision[];
};
export type Label = { locale: Locale; label: string };
export type Term = {
  id: string;
  key: string;
  version: number;
  sortOrder?: number;
  translations: Label[];
};
export type Taxonomy = { categories: Term[]; tags: Term[] };
export type Entry = {
  id: string;
  version: number;
  sortOrder: number;
  archivedAt?: string | null;
  withdrawnAt?: string | null;
  categoryId?: string | null;
  category?: Term | null;
  tags?: { tag: Term }[];
  translations: Translation[];
};
export type Asset = {
  id: string;
  width: number | null;
  height: number | null;
  version: number;
  state: "ready" | "restricted" | "pending" | "deleting";
  translations: Record<string, number>;
};
export type Request = <T>(
  path: string,
  data?: unknown,
  method?: string,
) => Promise<T>;
export type Action = (work: () => Promise<void>) => Promise<void>;
