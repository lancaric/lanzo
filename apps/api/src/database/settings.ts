import type { Locale } from "@lanzo/shared";
import { ApiError } from "./client.ts";
import type { Database, DatabaseTransaction } from "./client.ts";
import { actorTransaction, audit } from "./content.ts";

type OrderedItem = { id: string; version: number };

function stale(): never {
  throw new ApiError(409, "conflicting_change");
}

function verifyOrder(current: OrderedItem[], expected: OrderedItem[]) {
  if (
    current.length !== expected.length ||
    current.some(
      (row, i) =>
        row.id !== expected[i].id || row.version !== expected[i].version,
    )
  )
    stale();
}

async function projectOrder(
  tx: DatabaseTransaction,
  categoryId: string | null,
) {
  return tx.project.findMany({
    where: { categoryId },
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    select: { id: true, version: true, sortOrder: true },
  });
}

type ProjectSettings = {
  version: number;
  categoryId: string | null;
  tagIds: string[];
  sourceOrder?: OrderedItem[];
  targetOrder?: OrderedItem[];
};

export function updateProjectSettings(
  database: Database,
  actor: string,
  id: string,
  input: ProjectSettings,
) {
  return actorTransaction(database, actor, async (tx) => {
    const project = await tx.project.findUnique({
      where: { id },
      include: {
        translations: {
          where: { publishedRevisionId: { not: null } },
          select: { locale: true },
        },
      },
    });
    if (!project) throw new ApiError(404, "not_found");
    if (project.version !== input.version) stale();
    let sortOrder = project.sortOrder;
    if (project.categoryId !== input.categoryId) {
      const source = await projectOrder(tx, project.categoryId);
      const target = await projectOrder(tx, input.categoryId);
      if (!input.sourceOrder || !input.targetOrder) stale();
      verifyOrder(source, input.sourceOrder);
      verifyOrder(target, input.targetOrder);
      sortOrder = target.length ? target[target.length - 1].sortOrder + 1 : 0;
    }
    const locales = project.translations.map(
      (translation) => translation.locale,
    );
    const categoryLabels =
      input.categoryId &&
      (await tx.categoryTranslation.count({
        where: { parentId: input.categoryId, locale: { in: locales } },
      }));
    const tagLabels = await tx.tagTranslation.count({
      where: { parentId: { in: input.tagIds }, locale: { in: locales } },
    });
    if (
      locales.length &&
      (categoryLabels !== locales.length ||
        tagLabels !== locales.length * input.tagIds.length)
    ) {
      throw new ApiError(422, "missing_live_taxonomy_labels");
    }
    await tx.project.update({
      where: { id, version: input.version },
      data: {
        categoryId: input.categoryId,
        sortOrder,
        version: { increment: 1 },
        updatedAt: new Date(),
      },
    });
    await tx.projectTag.deleteMany({ where: { projectId: id } });
    if (input.tagIds.length)
      await tx.projectTag.createMany({
        data: input.tagIds.map((tagId) => ({ projectId: id, tagId })),
      });
    await audit(tx, actor, "update", "project", id);
    return { version: input.version + 1 };
  });
}

type TaxonomyInput = { key: string; labels: Partial<Record<Locale, string>> };
type TaxonomyKey = { id: string; version: number };

export function saveTaxonomy(
  database: Database,
  actor: string,
  kind: "category" | "tag",
  input: TaxonomyInput,
  target?: TaxonomyKey,
) {
  return actorTransaction(database, actor, async (tx) => {
    const updatedAt = new Date();
    const labels = (["sk", "en"] as const).flatMap((locale) => {
      const label = input.labels[locale];
      return label === undefined ? [] : [{ locale, label }];
    });
    if (!target) {
      const data = { key: input.key, translations: { create: labels } };
      const record =
        kind === "category"
          ? await tx.category.create({ data })
          : await tx.tag.create({ data });
      await audit(tx, actor, "create", kind, record.id);
      return { id: record.id, version: record.version };
    }
    const { id, version } = target;
    const where = { id, version };
    const locales = await tx.projectTranslation.findMany({
      where: {
        publishedRevisionId: { not: null },
        project:
          kind === "category"
            ? { categoryId: id }
            : { tags: { some: { tagId: id } } },
      },
      select: { locale: true },
      distinct: ["locale"],
    });
    if (locales.some(({ locale }) => input.labels[locale] === undefined)) {
      throw new ApiError(422, "missing_live_taxonomy_labels");
    }
    const data = { key: input.key, version: { increment: 1 }, updatedAt };
    const updated =
      kind === "category"
        ? await tx.category.updateMany({ where, data })
        : await tx.tag.updateMany({ where, data });
    if (!updated.count) stale();
    if (kind === "category") {
      await tx.categoryTranslation.deleteMany({ where: { parentId: id } });
      if (labels.length)
        await tx.categoryTranslation.createMany({
          data: labels.map((label) => ({ ...label, parentId: id })),
        });
    } else {
      await tx.tagTranslation.deleteMany({ where: { parentId: id } });
      if (labels.length)
        await tx.tagTranslation.createMany({
          data: labels.map((label) => ({ ...label, parentId: id })),
        });
    }
    await audit(tx, actor, "update", kind, id);
    return { id, version: version + 1 };
  });
}

type OrderInput = { expected: OrderedItem[]; ids: string[] };

export function reorderContent(
  database: Database,
  actor: string,
  kind: "project" | "category" | "testimonial",
  input: OrderInput,
  categoryId: string | null,
) {
  return actorTransaction(database, actor, async (tx) => {
    const orderBy = [{ sortOrder: "asc" }, { id: "asc" }] as const;
    const select = { id: true, version: true, sortOrder: true } as const;
    const current =
      kind === "project"
        ? await projectOrder(tx, categoryId)
        : kind === "category"
          ? await tx.category.findMany({ orderBy: [...orderBy], select })
          : await tx.testimonial.findMany({ orderBy: [...orderBy], select });
    verifyOrder(current, input.expected);
    const byId = new Map(current.map((row) => [row.id, row]));
    if (
      input.ids.length !== byId.size ||
      new Set(input.ids).size !== byId.size ||
      input.ids.some((id) => !byId.has(id))
    )
      throw new ApiError(422, "invalid_order");
    for (const [sortOrder, id] of input.ids.entries()) {
      const row = byId.get(id)!;
      if (row.sortOrder === sortOrder) continue;
      const where = { id, version: row.version };
      const data = {
        sortOrder,
        version: { increment: 1 },
        updatedAt: new Date(),
      };
      const write =
        kind === "project"
          ? await tx.project.updateMany({ where, data })
          : kind === "category"
            ? await tx.category.updateMany({ where, data })
            : await tx.testimonial.updateMany({ where, data });
      if (!write.count) stale();
      await audit(tx, actor, "reorder", kind, id);
    }
  });
}
