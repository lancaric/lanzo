import type { Locale } from "@lanzo/shared";
import { ApiError, serializable } from "./client.ts";
import type { Database, DatabaseTransaction } from "./client.ts";

export async function audit(
  tx: DatabaseTransaction,
  actorAdminId: string,
  action: string,
  targetEntity: string,
  targetId: string,
  locale?: Locale,
) {
  await tx.adminAuditLog.create({
    data: { actorAdminId, action, targetEntity, targetId, locale },
  });
}

export function actorTransaction<T>(
  database: Database,
  actor: string,
  work: (tx: DatabaseTransaction) => Promise<T>,
) {
  return serializable(database, async (tx) => {
    const [owner] = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM admin_user WHERE id = ${actor}::uuid AND disabled_at IS NULL FOR SHARE`;
    if (!owner) throw new ApiError(401, "authentication_required");
    return work(tx);
  });
}

function conflict(): never {
  throw new ApiError(409, "conflicting_change");
}

type DraftKey = {
  id: string;
  locale: Locale;
  version: number;
  draftId: string | null;
};

type ProjectCopy = {
  slug: string | null;
  title: string;
  summary: string;
  body: string;
  seoTitle: string | null;
  seoDescription: string | null;
  showLiveDemo?: boolean;
  liveDemoUrl?: string | null;
  showGitHub?: boolean;
  githubUrl?: string | null;
  placements: {
    mediaAssetId: string;
    role: "cover" | "social" | "gallery";
    sortOrder: number;
    altText: string;
    caption: string | null;
  }[];
};

type TestimonialCopy = {
  quoteText: string;
  authorName: string;
  authorContext: string | null;
  portraitMediaId: string | null;
  approvalReference: string | null;
};

export function saveProjectDraft(
  database: Database,
  actor: string,
  key: DraftKey,
  copy?: ProjectCopy,
) {
  return actorTransaction(database, actor, async (tx) => {
    const { id, locale, version, draftId } = key;
    const [parent] = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM project WHERE id = ${id}::uuid FOR SHARE`;
    if (!parent) throw new ApiError(404, "not_found");
    const identity = { projectId: id, locale };
    const where = { projectId_locale: identity };
    let translation = await tx.projectTranslation.findUnique({ where });
    if (!translation && version === 0 && !draftId) {
      translation = await tx.projectTranslation.create({ data: identity });
    } else {
      const updated = await tx.projectTranslation.updateMany({
        where: { ...identity, version },
        data: { version: { increment: 1 }, updatedAt: new Date() },
      });
      if (!updated.count || !translation) conflict();
    }
    const draft = await tx.projectRevision.findFirst({
      where: { ...identity, sealedAt: null },
    });
    if ((draft?.id ?? null) !== draftId) conflict();
    if (draft && !copy) conflict();
    let input = copy;
    if (!draft && !input && translation.publishedRevisionId) {
      const live = await tx.projectRevision.findUniqueOrThrow({
        where: { id: translation.publishedRevisionId },
        include: { placements: true },
      });
      input = {
        slug: live.slug,
        title: live.title,
        summary: live.summary,
        body: live.body,
        seoTitle: live.seoTitle,
        seoDescription: live.seoDescription,
        showLiveDemo: live.showLiveDemo,
        liveDemoUrl: live.liveDemoUrl,
        showGitHub: live.showGitHub,
        githubUrl: live.githubUrl,
        placements: live.placements.map(
          ({ mediaAssetId, role, sortOrder, altText, caption }) => ({
            mediaAssetId,
            role,
            sortOrder,
            altText,
            caption,
          }),
        ),
      };
    }
    const { placements = [], ...data } = input ?? {};
    const result = draft
      ? await tx.projectRevision.update({
          where: { id: draft.id },
          data: { ...data, updatedAt: new Date() },
        })
      : await tx.projectRevision.create({
          data: {
            ...identity,
            ...data,
            basePublishedRevisionId: translation.publishedRevisionId,
          },
        });
    if (draft)
      await tx.projectRevisionMedia.deleteMany({
        where: { projectRevisionId: draft.id },
      });
    if (placements.length)
      await tx.projectRevisionMedia.createMany({
        data: placements.map((placement) => ({
          ...placement,
          projectRevisionId: result.id,
        })),
      });
    await audit(
      tx,
      actor,
      draft ? "draft_save" : "draft_create",
      "project_revision",
      result.id,
      locale,
    );
    return { draftId: result.id, version: version + 1 };
  });
}

export function saveTestimonialDraft(
  database: Database,
  actor: string,
  key: DraftKey,
  copy?: TestimonialCopy,
) {
  return actorTransaction(database, actor, async (tx) => {
    const { id, locale, version, draftId } = key;
    const [parent] = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM testimonial WHERE id = ${id}::uuid FOR SHARE`;
    if (!parent) throw new ApiError(404, "not_found");
    const identity = { testimonialId: id, locale };
    const where = { testimonialId_locale: identity };
    let translation = await tx.testimonialTranslation.findUnique({ where });
    if (!translation && version === 0 && !draftId) {
      translation = await tx.testimonialTranslation.create({ data: identity });
    } else {
      const updated = await tx.testimonialTranslation.updateMany({
        where: { ...identity, version },
        data: { version: { increment: 1 }, updatedAt: new Date() },
      });
      if (!updated.count || !translation) conflict();
    }
    const draft = await tx.testimonialRevision.findFirst({
      where: { ...identity, sealedAt: null },
    });
    if ((draft?.id ?? null) !== draftId) conflict();
    if (draft && !copy) conflict();
    let input = copy;
    if (!draft && !input && translation.publishedRevisionId) {
      const live = await tx.testimonialRevision.findUniqueOrThrow({
        where: { id: translation.publishedRevisionId },
      });
      input = {
        quoteText: live.quoteText,
        authorName: live.authorName,
        authorContext: live.authorContext,
        portraitMediaId: live.portraitMediaId,
        approvalReference: null,
      };
    }
    // A revoked approval stays attached to the old draft. A fresh approval needs a fresh draft.
    if (draft?.approvalRevokedAt)
      throw new ApiError(409, "discard_revoked_draft");
    const content = input && {
      ...input,
      approvedAt: input.approvalReference ? new Date() : null,
    };
    const result = draft
      ? await tx.testimonialRevision.update({
          where: { id: draft.id },
          data: { ...content, updatedAt: new Date() },
        })
      : await tx.testimonialRevision.create({
          data: {
            ...identity,
            ...content,
            basePublishedRevisionId: translation.publishedRevisionId,
          },
        });
    await audit(
      tx,
      actor,
      draft ? "draft_save" : "draft_create",
      "testimonial_revision",
      result.id,
      locale,
    );
    return { draftId: result.id, version: version + 1 };
  });
}

export function changeDraft(
  database: Database,
  actor: string,
  kind: "project" | "testimonial",
  key: DraftKey & { draftId: string },
  action: "rebase" | "discard",
) {
  return actorTransaction(database, actor, async (tx) => {
    const { id, locale, version, draftId } = key;
    const updatedAt = new Date();
    if (kind === "project") {
      const translation = await tx.projectTranslation
        .update({
          where: { projectId_locale: { projectId: id, locale }, version },
          data: { version: { increment: 1 }, updatedAt },
        })
        .catch(onStale);
      const where = { id: draftId, projectId: id, locale, sealedAt: null };
      const result =
        action === "rebase"
          ? await tx.projectRevision.updateMany({
              where,
              data: {
                basePublishedRevisionId: translation.publishedRevisionId,
                updatedAt,
              },
            })
          : await tx.projectRevision.deleteMany({ where });
      if (!result.count) conflict();
    } else {
      const translation = await tx.testimonialTranslation
        .update({
          where: {
            testimonialId_locale: { testimonialId: id, locale },
            version,
          },
          data: { version: { increment: 1 }, updatedAt },
        })
        .catch(onStale);
      const where = { id: draftId, testimonialId: id, locale, sealedAt: null };
      const result =
        action === "rebase"
          ? await tx.testimonialRevision.updateMany({
              where,
              data: {
                basePublishedRevisionId: translation.publishedRevisionId,
                updatedAt,
              },
            })
          : await tx.testimonialRevision.deleteMany({ where });
      if (!result.count) conflict();
    }
    await audit(
      tx,
      actor,
      action === "rebase" ? "draft_rebase" : "draft_discard",
      kind + "_revision",
      draftId,
      locale,
    );
    return { version: version + 1 };
  });
}

function onStale(error: unknown): never {
  if (
    typeof error === "object" &&
    error &&
    "code" in error &&
    error.code === "P2025"
  )
    conflict();
  throw error;
}

export type TaxonomyVersions = {
  category: { id: string; version: number };
  tags: Record<string, number>;
};

export type Publication = {
  id: string;
  locale: Locale;
  revisionId: string;
  version: number;
  parentVersion: number;
  action: "publish" | "rollback";
};

export function applyProjectRevision(
  database: Database,
  actor: string,
  input: Publication & { taxonomy: TaxonomyVersions },
) {
  return serializable(database, async (tx) => {
    const [result] = await tx.$queryRaw<{ version: number }[]>`
      SELECT lanzo_apply_project_revision(${actor}::uuid, ${input.id}::uuid, ${input.locale}::locale,
        ${input.revisionId}::uuid, ${input.version}::integer, ${input.parentVersion}::integer,
        ${JSON.stringify(input.taxonomy)}::jsonb, ${input.action === "rollback"}) AS version
    `;
    return result;
  });
}

export function applyTestimonialRevision(
  database: Database,
  actor: string,
  input: Publication,
) {
  return serializable(database, async (tx) => {
    const [result] = await tx.$queryRaw<{ version: number }[]>`
      SELECT lanzo_apply_testimonial_revision(${actor}::uuid, ${input.id}::uuid, ${input.locale}::locale,
        ${input.revisionId}::uuid, ${input.version}::integer, ${input.parentVersion}::integer,
        ${input.action === "rollback"}) AS version
    `;
    return result;
  });
}

// This projection stays server-only until the Phase 6 SSR integration.
export async function resolveStoredProjectSlug(
  database: Database,
  locale: Locale,
  slug: string,
) {
  const [live] = await database.$queryRaw<{ id: string; slug: string }[]>`
    SELECT r.id, r.slug FROM project_slug s
    JOIN project p ON p.id = s.project_id
    JOIN project_translation t ON t.project_id = s.project_id AND t.locale = s.locale
    JOIN project_revision r ON r.id = t.published_revision_id AND r.sealed_at IS NOT NULL
    WHERE s.locale = ${locale}::locale AND s.slug = ${slug} AND p.archived_at IS NULL
  `;
  if (!live) return { status: 404 as const };
  return live.slug === slug
    ? { status: 200 as const, revisionId: live.id }
    : { status: 307 as const, canonicalSlug: live.slug };
}
