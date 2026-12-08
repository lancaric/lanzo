import { Router, json } from "express";
import {
  applyProjectRevision,
  resolveStoredProjectSlug,
  saveProjectDraft,
} from "../../../apps/api/src/database/content.ts";
import {
  createWorker,
  getWorkerRequest,
} from "../../../apps/api/src/worker-runtime.ts";

const routes = Router();
routes.use("/database-proof", json());

routes.get("/database-proof", async (_req, res) => {
  const { database, id } = getWorkerRequest();
  const first = await database.run(async (db) => {
    const [row] = await db.$queryRaw`
      SELECT current_user AS role, pg_backend_pid() AS pid,
             current_setting('statement_timeout') AS timeout,
             pg_has_role(current_user, 'lanzo_app', 'MEMBER') AS app,
             pg_has_role(current_user, 'lanzo_revision_writer', 'MEMBER') AS writer,
             pg_has_role(current_user, 'lanzo_purge_operator', 'MEMBER') AS purge
    `;
    return { db, row };
  });
  const sameClient = await database.run(async (db) => db === first.db);
  res.json({ ...first.row, id, sameClient });
});

routes.get("/database-proof/parallel", async (_req, res) => {
  const { database, id } = getWorkerRequest();
  const result = await database.run((db) =>
    db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT set_config('lanzo.workerd_probe', ${id}, true)`;
        await tx.$queryRaw`SELECT true FROM pg_sleep(0.5)`;
        const [row] = await tx.$queryRaw`
        SELECT current_setting('lanzo.workerd_probe') AS observed,
               pg_backend_pid() AS pid,
               current_setting('transaction_isolation') AS isolation
      `;
        return row;
      },
      { isolationLevel: "Serializable" },
    ),
  );
  res.json({ id, ...result });
});

routes.post("/database-proof/abort", async (req, res) => {
  const result = await getWorkerRequest().database.run((db, signal) =>
    db.$transaction(async (tx) => {
      await tx.project.createMany({ data: req.body.ids.map((id) => ({ id })) });
      await tx.$queryRaw`SELECT true FROM pg_sleep(1.5) /* workerd-abort-test */`;
      signal.throwIfAborted();
      return { committed: true };
    }),
  );
  res.json(result);
});

routes.get("/database-proof/timeout", async (_req, res) => {
  await getWorkerRequest().database.run((db) =>
    db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT set_config('statement_timeout', '50ms', true)`;
      await tx.$queryRaw`SELECT true FROM pg_sleep(0.3)`;
    }),
  );
  res.sendStatus(204);
});

routes.post("/database-proof/draft", async (req, res) => {
  const { actor, key, copy } = req.body;
  const draft = await getWorkerRequest().database.run((db) =>
    saveProjectDraft(db, actor, key, copy),
  );
  res.json(draft);
});

routes.post("/database-proof/publish", async (req, res) => {
  const { actor, input } = req.body;
  const result = await getWorkerRequest().database.run((db) =>
    applyProjectRevision(db, actor, input),
  );
  res.json(result);
});

routes.post("/database-proof/publish-and-fail", async (req, res) => {
  const { actor, input } = req.body;
  await getWorkerRequest().database.run((db) =>
    db.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT lanzo_apply_project_revision(${actor}::uuid, ${input.id}::uuid, ${input.locale}::locale,
          ${input.revisionId}::uuid, ${input.version}::integer, ${input.parentVersion}::integer,
          ${JSON.stringify(input.taxonomy)}::jsonb, false)
      `;
      throw new Error("Intentional failure after publication");
    }),
  );
  res.sendStatus(204);
});

routes.post("/database-proof/change-sealed", async (req, res) => {
  const { id } = req.body;
  await getWorkerRequest().database.run((db) =>
    db.projectRevision.update({ where: { id }, data: { title: "Blocked" } }),
  );
  res.sendStatus(204);
});

routes.get("/database-proof/slug/:locale/:slug", async (req, res) => {
  const { locale, slug } = req.params;
  const result = await getWorkerRequest().database.run((db) =>
    resolveStoredProjectSlug(db, locale, slug),
  );
  res.status(result.status).json(result);
});

const worker = createWorker(
  () => ({
    render: () => ({ status: 404, html: "", locale: "en" }),
    sitemap: () => "",
  }),
  routes,
);

export default {
  fetch(request, env, ctx) {
    if (new globalThis.URL(request.url).searchParams.has("deadline")) {
      request = new globalThis.Request(request, {
        signal: globalThis.AbortSignal.any([
          request.signal,
          globalThis.AbortSignal.timeout(600),
        ]),
      });
    }
    return worker.fetch(request, env, ctx);
  },
};
