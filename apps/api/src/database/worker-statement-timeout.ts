import type { PrismaPg } from "@prisma/adapter-pg";
import { ApiError } from "../api-error.ts";

type PgAdapter = Awaited<ReturnType<PrismaPg["connect"]>>;
type PgTransaction = Awaited<ReturnType<PgAdapter["startTransaction"]>>;

const statementTimeout = {
  sql: "SET LOCAL statement_timeout = '5000ms'",
  args: [],
  argTypes: [],
};
const commitQuery = { sql: "COMMIT", args: [], argTypes: [] };
const rollbackQuery = { sql: "ROLLBACK", args: [], argTypes: [] };

export function withWorkerStatementTimeout(
  driver: PgAdapter,
  signal?: AbortSignal,
) {
  let unusable = false;

  async function rollback(tx: PgTransaction) {
    try {
      await tx.executeRaw(rollbackQuery);
    } catch (error) {
      // The request will disconnect this pool. No further work may use it
      // when the backend transaction state is unknown.
      unusable = true;
      throw error;
    } finally {
      await tx.rollback();
    }
  }

  async function commit(tx: PgTransaction) {
    try {
      signal?.throwIfAborted();
      await tx.executeRaw(commitQuery);
    } catch (error) {
      await rollback(tx).catch(() => undefined);
      throw error;
    }
    await tx.commit();
  }

  const startTransaction: PgAdapter["startTransaction"] = async (isolation) => {
    if (unusable) throw new ApiError(503, "database_unavailable");
    signal?.throwIfAborted();
    const tx = await driver.startTransaction(isolation);
    try {
      // A caller waiting for the pool could acquire it after a failed rollback.
      if (unusable) throw new ApiError(503, "database_unavailable");
      await tx.executeRaw(statementTimeout);
    } catch {
      await rollback(tx).catch(() => undefined);
      throw new ApiError(503, "database_unavailable");
    }

    return {
      provider: tx.provider,
      adapterName: tx.adapterName,
      queryRaw: tx.queryRaw.bind(tx),
      executeRaw: tx.executeRaw.bind(tx),
      createSavepoint: tx.createSavepoint?.bind(tx),
      rollbackToSavepoint: tx.rollbackToSavepoint?.bind(tx),
      releaseSavepoint: tx.releaseSavepoint?.bind(tx),
      // The wrapper sends COMMIT/ROLLBACK and PrismaPg releases the connection.
      options: { usePhantomQuery: true },
      commit: () => commit(tx),
      rollback: () => rollback(tx),
    };
  };

  async function inTransaction<T>(work: (tx: PgTransaction) => Promise<T>) {
    const tx = await startTransaction();
    let result: T;
    try {
      result = await work(tx);
    } catch (error) {
      await tx.rollback().catch(() => undefined);
      throw error;
    }
    await tx.commit();
    return result;
  }

  return {
    provider: "postgres" as const,
    adapterName: driver.adapterName,
    startTransaction,
    queryRaw: (query: Parameters<PgAdapter["queryRaw"]>[0]) =>
      inTransaction((tx) => tx.queryRaw(query)),
    executeRaw: (query: Parameters<PgAdapter["executeRaw"]>[0]) =>
      inTransaction((tx) => tx.executeRaw(query)),
    getConnectionInfo: driver.getConnectionInfo.bind(driver),
    dispose: driver.dispose.bind(driver),
    async executeScript(): Promise<never> {
      throw new ApiError(503, "database_unavailable");
    },
  };
}
