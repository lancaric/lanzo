import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout } from "node:timers/promises";
import {
  createDatabase,
  translateDatabaseError,
} from "../../apps/api/dist/database/client.js";
import {
  applyProjectRevision,
  applyTestimonialRevision,
  changeDraft,
  resolveStoredProjectSlug,
  saveProjectDraft,
  saveTestimonialDraft,
} from "../../apps/api/dist/database/content.js";
import {
  reorderContent,
  saveTaxonomy,
  updateProjectSettings,
} from "../../apps/api/dist/database/settings.js";
import { readAdminConfig } from "../../apps/api/dist/admin/config.js";
import { disposablePostgres } from "./disposable-postgres.mjs";
import { verifyAdminAuth } from "./admin-auth.mjs";

const state = (error) =>
  error?.meta?.driverAdapterError?.cause?.originalCode ??
  error?.meta?.code ??
  error?.code;
const isConflict = (error) => translateDatabaseError(error).status === 409;
const isInvalid = (error) => translateDatabaseError(error).status === 422;
const isForbidden = (error) => translateDatabaseError(error).status === 403;

test("admin configuration selects only the active environment database", () => {
  const env = {
    LANZO_LOCAL_DATABASE_URL: "postgresql://local@127.0.0.1/lanzo_local",
    LANZO_STAGING_DATABASE_URL: "postgresql://stage@127.0.0.1/lanzo_stage",
    LANZO_ADMIN_ORIGIN: "https://lanzo.test",
  };
  assert.equal(
    readAdminConfig(env, "local").databaseUrl,
    env.LANZO_LOCAL_DATABASE_URL,
  );
  assert.equal(
    readAdminConfig(env, "staging").databaseUrl,
    env.LANZO_STAGING_DATABASE_URL,
  );
  assert.equal(readAdminConfig(env, "public"), undefined);
  assert.throws(
    () =>
      readAdminConfig(
        {
          ...env,
          LANZO_STAGING_DATABASE_URL:
            "postgresql://other@127.0.0.1:5432/lanzo_local",
        },
        "local",
      ),
    /distinct PostgreSQL/,
  );
  assert.throws(
    () =>
      readAdminConfig({ ...env, LANZO_OIDC_CLIENT_ID: "incomplete" }, "local"),
    /OIDC requires/,
  );
});

test(
  "Phase 5 PostgreSQL and admin foundation on an isolated database",
  { timeout: 180_000 },
  async (t) => {
    const urls = await disposablePostgres(t);
    const owner = createDatabase(urls.owner);
    const app = createDatabase(urls.app);
    const purge = createDatabase(urls.purge);
    const guest = createDatabase(urls.guest);
    t.after(() =>
      Promise.all([owner, app, purge, guest].map((db) => db.$disconnect())),
    );

    const issuer = "https://issuer.lanzo.test";
    const subject = "fixture-owner";
    const actor = (
      await owner.adminUser.create({
        data: { identityIssuer: issuer, identitySubject: subject },
      })
    ).id;
    const image = await owner.mediaAsset.create({
      data: {
        storageKey: "fixtures/demo-cover.webp",
        state: "ready",
        mimeType: "image/webp",
        byteSize: 500n,
        width: 120,
        height: 90,
        createdByAdminId: actor,
      },
    });
    const category = await saveTaxonomy(app, actor, "category", {
      key: "fixture-category",
      labels: { sk: "Kategória", en: "Category" },
    });
    const tag = await saveTaxonomy(app, actor, "tag", {
      key: "fixture-tag",
      labels: { sk: "Značka", en: "Tag" },
    });
    const project = await app.project.create({
      data: { categoryId: category.id },
    });
    const other = await app.project.create({
      data: { categoryId: category.id, sortOrder: 1 },
    });
    await app.projectTag.create({
      data: { projectId: project.id, tagId: tag.id },
    });
    const taxonomy = { category, tags: { [tag.id]: tag.version } };
    const copy = (slug, body = "Fixture copy") => ({
      slug,
      title: "Example title",
      summary: "Fixture summary",
      body,
      seoTitle: null,
      seoDescription: null,
      placements: [
        {
          mediaAssetId: image.id,
          role: "cover",
          sortOrder: 0,
          altText: "Illustrative cover",
          caption: null,
        },
      ],
    });
    const draft = (id, locale, version, draftId, input) =>
      saveProjectDraft(app, actor, { id, locale, version, draftId }, input);
    const publish = (id, locale, revisionId, version, action = "publish") =>
      applyProjectRevision(app, actor, {
        id,
        locale,
        revisionId,
        version,
        parentVersion: 1,
        taxonomy: id === other.id ? { category, tags: {} } : taxonomy,
        action,
      });
    const readTranslation = (id, locale) =>
      app.projectTranslation.findUniqueOrThrow({
        where: { projectId_locale: { projectId: id, locale } },
      });
    let first, second, en, active, testimonial, testimonialDraft;

    await t.test(
      "row checks, unique keys, scoped foreign keys and partial draft indexes",
      async () => {
        first = await draft(project.id, "sk", 0, null, copy("prvy-slug"));
        en = await draft(project.id, "en", 0, null, copy("english-slug"));
        await assert.rejects(
          app.projectTranslation.create({
            data: { projectId: project.id, locale: "sk" },
          }),
          isConflict,
        );
        await assert.rejects(
          app.projectRevision.create({
            data: { projectId: project.id, locale: "sk" },
          }),
          isConflict,
        );
        await assert.rejects(
          owner.$executeRaw`UPDATE project_translation SET published_revision_id = ${en.draftId}::uuid,
      published_at = now() WHERE project_id = ${project.id}::uuid AND locale = 'sk'`,
          (error) => state(error) === "23503",
        );
        await assert.rejects(
          app.projectTranslation.update({
            where: {
              projectId_locale: { projectId: project.id, locale: "sk" },
            },
            data: {
              publishedRevisionId: first.draftId,
              publishedAt: new Date(),
            },
          }),
          isForbidden,
        );
        await assert.rejects(
          app.projectRevisionMedia.create({
            data: {
              projectRevisionId: first.draftId,
              mediaAssetId: image.id,
              role: "social",
              sortOrder: 1,
              altText: "Cover",
            },
          }),
          isInvalid,
        );
        await assert.rejects(
          app.projectRevision.update({
            where: { id: first.draftId },
            data: { slug: "Invalid_slug" },
          }),
          isInvalid,
        );
        await assert.rejects(
          app.$executeRaw`TRUNCATE project_revision CASCADE`,
          isForbidden,
        );
        await assert.rejects(
          guest.$queryRaw`SELECT lanzo_purge_revision(${actor}::uuid, 'project_revision', ${first.draftId}::uuid, 1, false)::text`,
          isForbidden,
        );
      },
    );

    await t.test(
      "publishing seals a complete locale snapshot and audit record",
      async () => {
        assert.deepEqual(
          await publish(project.id, "sk", first.draftId, first.version),
          { version: 2 },
        );
        assert.equal(
          await resolveStoredProjectSlug(app, "en", "english-slug").then(
            (r) => r.status,
          ),
          404,
        );
        await publish(project.id, "en", en.draftId, en.version);
        const row = await app.projectRevision.findUniqueOrThrow({
          where: { id: first.draftId },
        });
        assert.ok(row.sealedAt);
        assert.equal(row.basePublishedRevisionId, null);
        assert.deepEqual(
          await resolveStoredProjectSlug(app, "sk", "prvy-slug"),
          { status: 200, revisionId: first.draftId },
        );
        assert.equal(
          await app.adminAuditLog.count({
            where: {
              action: "publish",
              targetId: first.draftId,
              actorAdminId: actor,
              locale: "sk",
            },
          }),
          1,
        );
      },
    );

    await t.test(
      "sealed SQL rows and every placement mutation are blocked",
      async () => {
        await assert.rejects(
          app.projectRevision.update({
            where: { id: first.draftId },
            data: { body: "changed" },
          }),
          isForbidden,
        );
        await assert.rejects(
          owner.projectRevision.update({
            where: { id: first.draftId },
            data: { sealedAt: null },
          }),
          isForbidden,
        );
        await assert.rejects(
          app.projectRevision.delete({ where: { id: first.draftId } }),
          isForbidden,
        );
        await assert.rejects(
          app.projectRevisionMedia.create({
            data: {
              projectRevisionId: first.draftId,
              mediaAssetId: image.id,
              role: "gallery",
              sortOrder: 0,
              altText: "New",
            },
          }),
          isForbidden,
        );
        await assert.rejects(
          app.projectRevisionMedia.updateMany({
            where: { projectRevisionId: first.draftId },
            data: { altText: "changed" },
          }),
          isForbidden,
        );
        await assert.rejects(
          app.projectRevisionMedia.deleteMany({
            where: { projectRevisionId: first.draftId },
          }),
          isForbidden,
        );
        await assert.rejects(
          app.mediaAsset.update({
            where: { id: image.id },
            data: { state: "restricted" },
          }),
          isInvalid,
        );
        await assert.rejects(app.adminAuditLog.deleteMany(), isForbidden);
      },
    );

    await t.test(
      "isolated drafts, slug conflict rollback and concurrent saves",
      async () => {
        const start = await draft(project.id, "sk", 2, null);
        assert.equal(
          (
            await app.projectRevision.findUniqueOrThrow({
              where: { id: start.draftId },
              include: { placements: true },
            })
          ).placements.length,
          1,
        );
        assert.equal(
          (await readTranslation(project.id, "sk")).publishedRevisionId,
          first.draftId,
        );
        const attempts = await Promise.allSettled([
          draft(
            project.id,
            "sk",
            start.version,
            start.draftId,
            copy("druhy-slug", "Revision two"),
          ),
          draft(
            project.id,
            "sk",
            start.version,
            start.draftId,
            copy("druhy-slug", "Concurrent revision two"),
          ),
        ]);
        assert.deepEqual(attempts.map((r) => r.status).sort(), [
          "fulfilled",
          "rejected",
        ]);
        assert.ok(
          isConflict(attempts.find((r) => r.status === "rejected").reason),
        );
        second = attempts.find((r) => r.status === "fulfilled").value;
        assert.deepEqual(
          await resolveStoredProjectSlug(app, "sk", "druhy-slug"),
          { status: 404 },
        );
        const handle = await draft(other.id, "sk", 0, null, copy("prvy-slug"));
        await assert.rejects(
          publish(other.id, "sk", handle.draftId, handle.version),
          isConflict,
        );
        assert.equal(
          (
            await app.projectRevision.findUniqueOrThrow({
              where: { id: handle.draftId },
            })
          ).sealedAt,
          null,
        );
        assert.equal(
          (await readTranslation(other.id, "sk")).publishedRevisionId,
          null,
        );
        assert.equal(
          await app.adminAuditLog.count({
            where: { action: "publish", targetId: handle.draftId },
          }),
          0,
        );
        await publish(project.id, "sk", second.draftId, second.version);
        active = await readTranslation(project.id, "sk");
        assert.deepEqual(
          await resolveStoredProjectSlug(app, "sk", "prvy-slug"),
          { status: 307, canonicalSlug: "druhy-slug" },
        );
      },
    );

    await t.test(
      "alias changes, rollback, draft rebase and locale unpublish",
      async () => {
        const third = await draft(
          project.id,
          "sk",
          active.version,
          null,
          copy("treti-slug"),
        );
        await publish(project.id, "sk", third.draftId, third.version);
        assert.deepEqual(
          await resolveStoredProjectSlug(app, "sk", "prvy-slug"),
          { status: 307, canonicalSlug: "treti-slug" },
        );
        assert.deepEqual(
          await resolveStoredProjectSlug(app, "sk", "druhy-slug"),
          { status: 307, canonicalSlug: "treti-slug" },
        );
        active = await readTranslation(project.id, "sk");
        const pending = await draft(
          project.id,
          "sk",
          active.version,
          null,
          copy("stvrt-slug"),
        );
        await publish(
          project.id,
          "sk",
          first.draftId,
          pending.version,
          "rollback",
        );
        active = await readTranslation(project.id, "sk");
        assert.deepEqual(
          await resolveStoredProjectSlug(app, "sk", "treti-slug"),
          { status: 307, canonicalSlug: "prvy-slug" },
        );
        await assert.rejects(
          publish(project.id, "sk", pending.draftId, active.version),
          isConflict,
        );
        const rebased = await changeDraft(
          app,
          actor,
          "project",
          {
            id: project.id,
            locale: "sk",
            version: active.version,
            draftId: pending.draftId,
          },
          "rebase",
        );
        await publish(project.id, "sk", pending.draftId, rebased.version);
        active = await readTranslation(project.id, "sk");
        await app.$queryRaw`SELECT lanzo_unpublish(${actor}::uuid,'project_translation',${project.id}::uuid,'sk',${active.version}::integer)`;
        assert.deepEqual(
          await resolveStoredProjectSlug(app, "sk", "prvy-slug"),
          { status: 404 },
        );
        assert.equal(
          (await resolveStoredProjectSlug(app, "en", "english-slug")).status,
          200,
        );
        assert.equal(
          await app.projectSlug.count({
            where: { projectId: project.id, locale: "sk" },
          }),
          4,
        );
      },
    );

    await t.test(
      "targeted testimonial revocation retains frozen snapshot and prevents rollback",
      async () => {
        testimonial = await app.testimonial.create({ data: {} });
        testimonialDraft = await saveTestimonialDraft(
          app,
          actor,
          { id: testimonial.id, locale: "sk", version: 0, draftId: null },
          {
            quoteText: "Test-only quote",
            authorName: "Fixture display name",
            authorContext: null,
            portraitMediaId: image.id,
            approvalReference: "fixture-approval",
          },
        );
        const input = {
          id: testimonial.id,
          locale: "sk",
          revisionId: testimonialDraft.draftId,
          version: 1,
          parentVersion: 1,
          action: "publish",
        };
        await applyTestimonialRevision(app, actor, input);
        await assert.rejects(
          app.testimonialRevision.update({
            where: { id: input.revisionId },
            data: { portraitMediaId: null },
          }),
          isForbidden,
        );
        await assert.rejects(
          app.testimonialRevision.update({
            where: { id: input.revisionId },
            data: { approvalRevokedAt: new Date() },
          }),
          isForbidden,
        );
        const revoke =
          () => app.$queryRaw`SELECT lanzo_revoke_testimonial(${actor}::uuid,${testimonial.id}::uuid,1,
      ${JSON.stringify({ sk: 2 })}::jsonb,${input.revisionId}::uuid)::text`;
        await revoke();
        await assert.rejects(revoke(), isConflict);
        const record = await app.testimonialRevision.findUniqueOrThrow({
          where: { id: input.revisionId },
        });
        assert.ok(record.approvalRevokedAt);
        assert.equal(record.portraitMediaId, image.id);
        await assert.rejects(
          applyTestimonialRevision(app, actor, {
            ...input,
            version: 3,
            action: "rollback",
          }),
          isInvalid,
        );
        assert.equal(
          await app.adminAuditLog.count({
            where: { targetId: input.revisionId, action: "revoke_approval" },
          }),
          1,
        );
      },
    );

    await t.test(
      "purge grants are separate and selected history keeps slug ownership",
      async () => {
        const expected = (await readTranslation(project.id, "sk")).version;
        const target = second.draftId;
        const request = (
          db,
        ) => db.$queryRaw`SELECT lanzo_purge_revision(${actor}::uuid,'project_revision',
      ${target}::uuid,${expected}::integer,false)::text`;
        await assert.rejects(request(app), isForbidden);
        await request(purge);
        assert.equal(
          await app.projectRevision.findUnique({ where: { id: target } }),
          null,
        );
        assert.ok(
          await app.projectRevision.findUnique({
            where: { id: first.draftId },
          }),
        );
        assert.equal(
          await app.projectRevisionMedia.count({
            where: { projectRevisionId: target },
          }),
          0,
        );
        assert.equal(
          await app.projectSlug.count({
            where: { locale: "sk", slug: "druhy-slug", projectId: project.id },
          }),
          1,
        );
        assert.equal(
          await app.adminAuditLog.count({
            where: { targetId: target, action: "purge", actorAdminId: actor },
          }),
          1,
        );
        await assert.rejects(
          app.adminAuditLog.updateMany({ data: { action: "publish" } }),
          isForbidden,
        );
      },
    );

    await t.test(
      "tag-only and category label edits invalidate stale settings and order views",
      async () => {
        const order = [
          { id: project.id, version: 1 },
          { id: other.id, version: 1 },
        ];
        assert.equal(
          (
            await updateProjectSettings(app, actor, project.id, {
              version: 1,
              categoryId: category.id,
              tagIds: [],
            })
          ).version,
          2,
        );
        await assert.rejects(
          reorderContent(
            app,
            actor,
            "project",
            { expected: order, ids: [other.id, project.id] },
            category.id,
          ),
          isConflict,
        );
        await reorderContent(
          app,
          actor,
          "project",
          {
            expected: [{ id: project.id, version: 2 }, order[1]],
            ids: [other.id, project.id],
          },
          category.id,
        );
        assert.equal(
          (await app.project.findUniqueOrThrow({ where: { id: project.id } }))
            .version,
          3,
        );
        await assert.rejects(
          saveTaxonomy(
            app,
            actor,
            "category",
            { key: "fixture-category", labels: { sk: "Nová" } },
            category,
          ),
          isInvalid,
        );
        await saveTaxonomy(
          app,
          actor,
          "category",
          { key: "fixture-category", labels: { sk: "Nová", en: "New" } },
          category,
        );
        assert.equal(
          (await app.category.findUniqueOrThrow({ where: { id: category.id } }))
            .version,
          2,
        );
        await assert.rejects(
          saveTaxonomy(
            app,
            actor,
            "category",
            { key: "fixture-category", labels: { sk: "Stará", en: "Old" } },
            category,
          ),
          isConflict,
        );
      },
    );

    await t.test(
      "failure after sealing rolls back the slug claim and live pointer",
      async () => {
        const fresh = await app.project.create({
          data: { categoryId: category.id },
        });
        const staged = await draft(
          fresh.id,
          "sk",
          0,
          null,
          copy("atomic-failure"),
        );
        await owner.$executeRaw`ALTER TABLE admin_audit_log ADD CONSTRAINT disposable_reject_publish CHECK (action <> 'publish') NOT VALID`;
        try {
          await assert.rejects(
            applyProjectRevision(app, actor, {
              action: "publish",
              id: fresh.id,
              locale: "sk",
              revisionId: staged.draftId,
              version: 1,
              parentVersion: 1,
              taxonomy: { category: { id: category.id, version: 2 }, tags: {} },
            }),
            isInvalid,
          );
          assert.equal(
            (
              await app.projectRevision.findUniqueOrThrow({
                where: { id: staged.draftId },
              })
            ).sealedAt,
            null,
          );
          assert.equal(
            (await readTranslation(fresh.id, "sk")).publishedRevisionId,
            null,
          );
          assert.equal(
            await app.projectSlug.count({
              where: { locale: "sk", slug: "atomic-failure" },
            }),
            0,
          );
          assert.equal(
            await app.adminAuditLog.count({
              where: { targetId: staged.draftId, action: "publish" },
            }),
            0,
          );
        } finally {
          await owner.$executeRaw`ALTER TABLE admin_audit_log DROP CONSTRAINT disposable_reject_publish`;
        }
      },
    );
    await t.test(
      "an overlapping placement write cannot change a revision after publication",
      async () => {
        const fresh = await app.project.create({
          data: { categoryId: category.id },
        });
        const staged = await draft(
          fresh.id,
          "sk",
          0,
          null,
          copy("placement-race"),
        );
        const sealed = Promise.withResolvers();
        const commit = Promise.withResolvers();
        const publishing = app.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT lanzo_apply_project_revision(${actor}::uuid,${fresh.id}::uuid,'sk',${staged.draftId}::uuid,
          1,1,${JSON.stringify({ category: { id: category.id, version: 2 }, tags: {} })}::jsonb,false)`;
          sealed.resolve();
          await commit.promise;
        });
        await Promise.race([sealed.promise, publishing]);
        try {
          assert.equal(
            (await readTranslation(fresh.id, "sk")).publishedRevisionId,
            null,
          );
          const editing = assert.rejects(
            app.projectRevisionMedia.updateMany({
              where: { projectRevisionId: staged.draftId },
              data: { altText: "Competing write" },
            }),
            isForbidden,
          );
          assert.equal(
            await Promise.race([
              editing.then(() => "wrote"),
              setTimeout(50, "blocked"),
            ]),
            "blocked",
          );
          commit.resolve();
          await publishing;
          await editing;
          assert.equal(
            (
              await app.projectRevisionMedia.findFirstOrThrow({
                where: { projectRevisionId: staged.draftId },
              })
            ).altText,
            "Illustrative cover",
          );
          await app.$queryRaw`SELECT lanzo_unpublish(${actor}::uuid,'project_translation',${fresh.id}::uuid,'sk',2)`;
        } finally {
          commit.resolve();
          await publishing;
        }
      },
    );

    await t.test(
      "restricting media checks affected locales and withdraws live references atomically",
      async () => {
        const live = await readTranslation(project.id, "en");
        const request = (
          translations,
        ) => app.$queryRaw`SELECT lanzo_restrict_asset(${actor}::uuid,${image.id}::uuid,
        ${image.version}::integer,${JSON.stringify(translations)}::jsonb) AS version`;
        await assert.rejects(request({}), isConflict);
        assert.deepEqual(
          await request({ ["project:" + project.id + ":en"]: live.version }),
          [{ version: 2 }],
        );
        assert.equal(
          (await readTranslation(project.id, "en")).publishedRevisionId,
          null,
        );
        assert.equal(
          await app.mediaAsset.count({
            where: { id: image.id, state: "restricted" },
          }),
          1,
        );
        assert.equal(
          await app.adminAuditLog.count({
            where: { targetId: image.id, action: "restrict" },
          }),
          1,
        );
      },
    );
    await t.test(
      "logical restore retains slug ownership and sealed revision protections",
      async () => {
        const restored = createDatabase(urls.restore());
        try {
          assert.equal(
            await restored.projectSlug.count(),
            await app.projectSlug.count(),
          );
          assert.equal(
            await restored.adminAuditLog.count(),
            await app.adminAuditLog.count(),
          );
          await assert.rejects(
            restored.projectRevision.update({
              where: { id: first.draftId },
              data: { title: "Change" },
            }),
            isForbidden,
          );
          await assert.rejects(
            restored.$queryRaw`SELECT lanzo_purge_revision(${actor}::uuid,'project_revision',
          ${first.draftId}::uuid,1,false)::text`,
            isForbidden,
          );
        } finally {
          await restored.$disconnect();
        }
      },
    );
    await verifyAdminAuth(t, app, owner, { issuer, subject, actor });
  },
);
