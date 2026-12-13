import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.ts";
import { ApiError, databaseCode, translateDatabaseError } from "./client.ts";
import type { Database } from "./client.ts";
import { withWorkerStatementTimeout } from "./worker-statement-timeout.ts";

// pg-pool 3.14 emits plain Errors without a SQLSTATE for these deadlines.
const poolTimeouts = new Set([
  "Connection terminated due to connection timeout",
  "timeout exceeded when trying to connect",
]);

export type WorkerDatabase = {
  // Await database work before sending response headers. For a cancellable
  // write, check the signal inside its transaction before returning to commit.
  run<T>(
    work: (db: Database, signal: AbortSignal) => Promise<T>,
    mapError?: (error: unknown) => unknown,
  ): Promise<T>;
};

export async function checkStagingDatabase(db: Pick<Database, "$queryRaw">) {
  const [result] = await db.$queryRaw<{ ready: boolean }[]>`
    SELECT current_database() = 'lanzo_staging'
       AND current_user = 'lanzo_staging_app'
       AND session_user = 'lanzo_staging_app'
       AND current_setting('statement_timeout') IN ('5s', '5000ms') AS ready
  `;
  if (!result?.ready) throw new ApiError(503, "database_unavailable");
}

export async function probeApexDatabase(
  db: Database,
  marker: string,
  testTimeout: boolean,
) {
  try {
    await db.$transaction(
      async (tx) => {
        await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        await checkStagingDatabase(tx);
        await tx.$queryRaw`SELECT set_config('lanzo.apex_probe', ${marker}, true)`;
        const [result] = await tx.$queryRaw<{ ready: boolean }[]>`
        SELECT current_setting('transaction_read_only') = 'on'
           AND current_setting('transaction_isolation') = 'repeatable read'
           AND current_setting('lanzo.apex_probe', true) = ${marker} AS ready
      `;
        if (!result?.ready) throw new ApiError(503, "database_unavailable");
        if (testTimeout) await tx.$queryRaw`SELECT true FROM pg_sleep(5.3)`;
      },
      { isolationLevel: "RepeatableRead" },
    );
  } catch (error) {
    if (testTimeout && databaseCode(error) === "57014") {
      throw new ApiError(503, "statement_timeout");
    }
    throw error;
  }
  if (testTimeout) throw new ApiError(503, "database_unavailable");
}

export function createWorkerDatabase(
  connectionString: string | undefined,
  signal: AbortSignal,
) {
  let database: Database | undefined;
  const active = new Set<Promise<unknown>>();
  let close: Promise<void> | undefined;

  const run: WorkerDatabase["run"] = async (
    work,
    mapError = translateDatabaseError,
  ) => {
    if (close || signal.aborted || !connectionString) {
      throw new ApiError(503, "database_unavailable");
    }

    const operation = Promise.resolve().then(() => {
      signal.throwIfAborted();
      if (!database) {
        const pg = new PrismaPg({
          connectionString,
          max: 1,
          connectionTimeoutMillis: 3_000,
        });
        database = new PrismaClient({
          adapter: {
            provider: pg.provider,
            adapterName: pg.adapterName,
            connect: async () =>
              withWorkerStatementTimeout(await pg.connect(), signal),
          },
          // Leave time for the server to cancel a five-second statement.
          transactionOptions: { maxWait: 3_000, timeout: 10_000 },
        });
      }
      return work(database, signal);
    });
    active.add(operation);
    try {
      return await operation;
    } catch (error) {
      if (
        signal.aborted ||
        (error instanceof Error && poolTimeouts.has(error.message))
      ) {
        throw new ApiError(503, "database_unavailable");
      }
      throw mapError(error);
    } finally {
      active.delete(operation);
    }
  };

  return {
    access: Object.freeze({ run }),
    close() {
      close ??= Promise.allSettled(active)
        .then(() => database?.$disconnect())
        .catch(() => console.error("Worker database cleanup failed"));
      return close;
    },
  };
}
