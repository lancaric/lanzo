import { Router } from "express";
import type { Request } from "express";
import { projectHttpsUrl, projectLinkMaxLength } from "@lanzo/shared";
import { z } from "zod";
import { ApiError, serializable } from "../database/client.ts";
import type { Database } from "../database/client.ts";
import {
  actorTransaction,
  applyProjectRevision,
  applyTestimonialRevision,
  audit,
  changeDraft,
  saveProjectDraft,
  saveTestimonialDraft,
} from "../database/content.ts";
import {
  reorderContent,
  saveTaxonomy,
  updateProjectSettings,
} from "../database/settings.ts";

const uuid = z.uuid().transform((value) => value.toLowerCase());
const locale = z.enum(["sk", "en"]);
const version = z.number().int().min(1).max(2147483646);
const sortOrder = z.number().int().min(0).max(1_000_000);
const positiveText = (max: number) => z.string().trim().min(1).max(max);
const projectUrl = positiveText(projectLinkMaxLength)
  .transform((value) => projectHttpsUrl(value))
  .pipe(z.string())
  .nullable()
  .optional();
const translationKey = z.object({ id: uuid, locale }).strict();
const identity = z.object({ id: uuid }).strict();

const placement = z
  .object({
    mediaAssetId: uuid,
    role: z.enum(["cover", "social", "gallery"]),
    sortOrder,
    altText: z.string().max(500),
    caption: z.string().max(1000).nullable(),
  })
  .strict();
const projectCopy = z
  .object({
    slug: z
      .string()
      .max(100)
      .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
      .nullable(),
    title: z.string().max(200),
    summary: z.string().max(1000),
    body: z.string().max(35_000),
    seoTitle: positiveText(200).nullable(),
    seoDescription: positiveText(1000).nullable(),
    showLiveDemo: z.boolean().optional(),
    liveDemoUrl: projectUrl,
    showGitHub: z.boolean().optional(),
    githubUrl: projectUrl,
    placements: z.array(placement).max(32),
  })
  .strict()
  .refine((copy) => copy.showLiveDemo !== true || Boolean(copy.liveDemoUrl), {
    path: ["liveDemoUrl"],
  })
  .refine((copy) => copy.showGitHub !== true || Boolean(copy.githubUrl), {
    path: ["githubUrl"],
  });
const testimonialCopy = z
  .object({
    quoteText: z.string().max(5000),
    authorName: z.string().max(200),
    authorContext: z.string().max(500).nullable(),
    portraitMediaId: uuid.nullable(),
    approvalReference: positiveText(500).nullable(),
  })
  .strict();
const draft = z
  .object({
    version: z.union([version, z.literal(0)]),
    draftId: uuid.nullable(),
  })
  .strict();
const draftAction = z
  .object({ draftId: uuid, version, action: z.enum(["discard", "rebase"]) })
  .strict();
const publication = z
  .object({
    action: z.enum(["publish", "rollback"]),
    revisionId: uuid,
    parentVersion: version,
    version,
  })
  .strict();
const taxonomyVersions = z
  .object({
    category: z.object({ id: uuid, version }).strict(),
    tags: z.record(uuid, version),
  })
  .strict();
const localeVersions = z
  .object({ sk: version.optional(), en: version.optional() })
  .strict();
const labelInput = z
  .object({
    key: z
      .string()
      .min(1)
      .max(100)
      .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
    labels: z
      .object({
        sk: positiveText(150).optional(),
        en: positiveText(150).optional(),
      })
      .strict(),
  })
  .strict();
const orderView = z.array(z.object({ id: uuid, version }).strict()).max(500);
const listOrder = z
  .object({
    expected: orderView,
    ids: z.array(uuid).max(500),
    categoryId: uuid.nullable().default(null),
  })
  .strict();

export function contentRoutes(
  database: Database,
  actorFor: (req: Request) => string,
) {
  const router = Router();

  router.get("/projects", async (_req, res) => {
    res.json(
      await database.project.findMany({
        orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
        select: {
          id: true,
          categoryId: true,
          sortOrder: true,
          version: true,
          archivedAt: true,
          translations: {
            select: {
              locale: true,
              publishedRevisionId: true,
              version: true,
              revisions: {
                where: { sealedAt: null },
                select: { title: true },
              },
              publishedRevision: { select: { title: true } },
            },
          },
        },
      }),
    );
  });
  router.get("/testimonials", async (_req, res) => {
    res.json(
      await database.testimonial.findMany({
        orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
        select: {
          id: true,
          sortOrder: true,
          version: true,
          withdrawnAt: true,
          translations: {
            select: {
              locale: true,
              publishedRevisionId: true,
              version: true,
              revisions: {
                where: { sealedAt: null },
                select: { authorName: true },
              },
              publishedRevision: { select: { authorName: true } },
            },
          },
        },
      }),
    );
  });

  router.get("/projects/:id", async (req, res) => {
    const { id } = identity.parse(req.params);
    const project = await database.project.findUnique({
      where: { id },
      include: {
        category: { include: { translations: true } },
        tags: { include: { tag: { include: { translations: true } } } },
        translations: {
          include: {
            revisions: {
              include: { placements: true },
              orderBy: { createdAt: "desc" },
            },
          },
        },
      },
    });
    if (!project) throw new ApiError(404, "not_found");
    res.json(project);
  });

  router.get("/testimonials/:id", async (req, res) => {
    const { id } = identity.parse(req.params);
    const result = await database.testimonial.findUnique({
      where: { id },
      include: {
        translations: {
          include: { revisions: { orderBy: { createdAt: "desc" } } },
        },
      },
    });
    if (!result) throw new ApiError(404, "not_found");
    res.json(result);
  });

  const rootInput = z.object({ sortOrder: sortOrder.default(0) }).strict();
  router.post("/projects", async (req, res) => {
    const actor = actorFor(req);
    const data = rootInput.parse(req.body);
    const project = await actorTransaction(database, actor, async (tx) => {
      const result = await tx.project.create({ data });
      await audit(tx, actor, "create", "project", result.id);
      return result;
    });
    res.status(201).json(project);
  });
  router.post("/testimonials", async (req, res) => {
    const actor = actorFor(req);
    const data = rootInput.parse(req.body);
    const testimonial = await actorTransaction(database, actor, async (tx) => {
      const result = await tx.testimonial.create({ data });
      await audit(tx, actor, "create", "testimonial", result.id);
      return result;
    });
    res.status(201).json(testimonial);
  });
  router.put("/projects/:id/settings", async (req, res) => {
    const { id } = identity.parse(req.params);
    const input = z
      .object({
        version,
        categoryId: uuid.nullable(),
        tagIds: z
          .array(uuid)
          .max(50)
          .refine((ids) => new Set(ids).size === ids.length, "Duplicate tag"),
        sourceOrder: orderView.optional(),
        targetOrder: orderView.optional(),
      })
      .strict()
      .parse(req.body);
    res.json(await updateProjectSettings(database, actorFor(req), id, input));
  });
  router.post("/projects/:id/:locale/draft", async (req, res) => {
    const key = translationKey.parse(req.params);
    const { copy, ...expected } = draft
      .extend({ copy: projectCopy.optional() })
      .parse(req.body);
    res.json(
      await saveProjectDraft(
        database,
        actorFor(req),
        { ...key, ...expected },
        copy,
      ),
    );
  });
  router.post("/testimonials/:id/:locale/draft", async (req, res) => {
    const key = translationKey.parse(req.params);
    const { copy, ...expected } = draft
      .extend({ copy: testimonialCopy.optional() })
      .parse(req.body);
    res.json(
      await saveTestimonialDraft(
        database,
        actorFor(req),
        { ...key, ...expected },
        copy,
      ),
    );
  });
  router.post("/projects/:id/:locale/publication", async (req, res) => {
    const key = translationKey.parse(req.params);
    const input = publication
      .extend({ taxonomy: taxonomyVersions })
      .parse(req.body);
    res.json(
      await applyProjectRevision(database, actorFor(req), { ...key, ...input }),
    );
  });
  router.post("/testimonials/:id/:locale/publication", async (req, res) => {
    const input = {
      ...translationKey.parse(req.params),
      ...publication.parse(req.body),
    };
    res.json(await applyTestimonialRevision(database, actorFor(req), input));
  });

  for (const kind of ["project", "testimonial"] as const) {
    const path = `/${kind}s/:id/:locale`;
    router.post(path + "/draft-action", async (req, res) => {
      const { action, ...expected } = draftAction.parse(req.body);
      res.json(
        await changeDraft(
          database,
          actorFor(req),
          kind,
          { ...translationKey.parse(req.params), ...expected },
          action,
        ),
      );
    });
    router.post(path + "/unpublish", async (req, res) => {
      const actor = actorFor(req);
      const key = translationKey.parse(req.params);
      const input = z.object({ version }).strict().parse(req.body);
      const result = await serializable(
        database,
        (tx) => tx.$queryRaw<{ version: number }[]>`
        SELECT lanzo_unpublish(${actor}::uuid, ${kind + "_translation"}, ${key.id}::uuid,
          ${key.locale}::locale, ${input.version}::integer) AS version
      `,
      );
      res.json(result[0]);
    });
  }

  router.post("/projects/:id/archive", async (req, res) => {
    const actor = actorFor(req);
    const { id } = identity.parse(req.params);
    const input = z
      .object({ version, translations: localeVersions, archive: z.boolean() })
      .strict()
      .parse(req.body);
    const result = await serializable(
      database,
      (tx) => tx.$queryRaw<{ version: number }[]>`
      SELECT lanzo_archive_project(${actor}::uuid, ${id}::uuid, ${input.version}::integer,
        ${JSON.stringify(input.translations)}::jsonb, ${input.archive}) AS version
    `,
    );
    res.json(result[0]);
  });

  router.post("/testimonials/:id/revoke", async (req, res) => {
    const actor = actorFor(req);
    const { id } = identity.parse(req.params);
    const input = z
      .object({
        version,
        translations: localeVersions,
        revisionId: uuid.nullable(),
      })
      .strict()
      .parse(req.body);
    await serializable(
      database,
      (tx) => tx.$queryRaw`
      SELECT lanzo_revoke_testimonial(${actor}::uuid, ${id}::uuid, ${input.version}::integer,
        ${JSON.stringify(input.translations)}::jsonb, ${input.revisionId}::uuid)::text
    `,
    );
    res.sendStatus(204);
  });

  router.post("/media/:id/restrict", async (req, res) => {
    const actor = actorFor(req);
    const { id } = identity.parse(req.params);
    const key = z
      .string()
      .regex(/^(project|testimonial):[0-9a-f-]{36}:(sk|en)$/);
    const input = z
      .object({ version, translations: z.record(key, version) })
      .strict()
      .parse(req.body);
    const result = await serializable(
      database,
      (tx) => tx.$queryRaw<{ version: number }[]>`
      SELECT lanzo_restrict_asset(${actor}::uuid, ${id}::uuid, ${input.version}::integer,
        ${JSON.stringify(input.translations)}::jsonb) AS version
    `,
    );
    res.json(result[0]);
  });

  router.get("/taxonomy", async (_req, res) => {
    const [categories, tags] = await database.$transaction([
      database.category.findMany({
        orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
        include: { translations: true },
      }),
      database.tag.findMany({
        orderBy: { key: "asc" },
        include: { translations: true },
      }),
    ]);
    res.json({ categories, tags });
  });
  router.post("/taxonomy/:kind", async (req, res) => {
    const kind = z.enum(["category", "tag"]).parse(req.params.kind);
    res
      .status(201)
      .json(
        await saveTaxonomy(
          database,
          actorFor(req),
          kind,
          labelInput.parse(req.body),
        ),
      );
  });
  router.put("/taxonomy/:kind/:id", async (req, res) => {
    const { kind, id } = identity
      .extend({ kind: z.enum(["category", "tag"]) })
      .parse(req.params);
    const { version: expected, ...input } = labelInput
      .extend({ version })
      .parse(req.body);
    res.json(
      await saveTaxonomy(database, actorFor(req), kind, input, {
        id,
        version: expected,
      }),
    );
  });

  router.put("/order/:kind", async (req, res) => {
    const kind = z
      .enum(["project", "category", "testimonial"])
      .parse(req.params.kind);
    const { categoryId, ...input } = listOrder.parse(req.body);
    await reorderContent(database, actorFor(req), kind, input, categoryId);
    res.sendStatus(204);
  });
  return router;
}
