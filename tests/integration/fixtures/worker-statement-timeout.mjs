import { Router } from "express";
import {
  createWorker,
  getWorkerRequest,
} from "../../../apps/api/src/worker-runtime.ts";

const routes = Router();

const readSettings = (db) => db.$queryRaw`
  SELECT current_setting('statement_timeout') AS timeout,
         current_setting('transaction_read_only') AS read_only,
         current_setting('transaction_isolation') AS isolation,
         current_setting('lanzo.timeout_probe', true) AS marker,
         pg_backend_pid() AS pid,
         (SELECT count(*)::int FROM pg_stat_activity
           WHERE datname = current_database() AND usename = current_user
             AND state IN ('idle in transaction', 'idle in transaction (aborted)')) AS idle_in_tx
`;

routes.get("/timeout-proof", async (_req, res) => {
  const { database, id } = getWorkerRequest();
  const [settings] = await database.run(readSettings);
  res.json({ id, ...settings });
});

routes.get("/timeout-proof/cancel", async (_req, res) => {
  const { database } = getWorkerRequest();
  await database.run(async (db) => {
    try {
      await db.$queryRaw`SELECT true FROM pg_sleep(5.3)`;
    } catch (error) {
      const sqlstate =
        error.meta?.driverAdapterError?.cause?.originalCode ?? error.meta?.code;
      if (sqlstate === "57014") res.set("X-Timeout-Proof-Canceled", "true");
      throw error;
    }
  });
  res.sendStatus(204);
});

routes.get("/timeout-proof/recover", async (_req, res) => {
  const { database } = getWorkerRequest();
  const [before] = await database.run(readSettings);
  let failure;
  try {
    await database.run((db) =>
      db.$transaction(async (tx) => {
        await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        await tx.$executeRaw`SET LOCAL statement_timeout = '50ms'`;
        await tx.$queryRaw`SELECT true FROM pg_sleep(0.3)`;
      }),
    );
  } catch (error) {
    failure = { status: error.status, code: error.code };
  }
  const [after] = await database.run(readSettings);
  res.json({ before, failure, after });
});

routes.get("/timeout-proof/parallel", async (_req, res) => {
  const { database, id } = getWorkerRequest();
  const result = await database.run((db) =>
    db.$transaction(
      async (tx) => {
        await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        const [before] = await readSettings(tx);
        await tx.$queryRaw`SELECT set_config('lanzo.timeout_probe', ${id}, true)`;
        await tx.$queryRaw`SELECT true FROM pg_sleep(0.25)`;
        const [after] = await readSettings(tx);
        return { before, after, scope: getWorkerRequest()?.id };
      },
      { isolationLevel: "RepeatableRead" },
    ),
  );
  res.json({ id, ...result });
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
    if (request.method !== "GET")
      return new globalThis.Response(null, { status: 405 });
    return worker.fetch(request, env, ctx);
  },
};
