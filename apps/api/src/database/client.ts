import { PrismaPg } from "@prisma/adapter-pg";
import { Prisma, PrismaClient } from "../generated/prisma/client.ts";
import { ApiError } from "../api-error.ts";

export { ApiError };

export function createDatabase(connectionString: string) {
  const adapter = new PrismaPg({
    connectionString,
    connectionTimeoutMillis: 3_000,
    statement_timeout: 5_000,
  });
  return new PrismaClient({ adapter });
}

export type Database = PrismaClient;
export type DatabaseTransaction = Prisma.TransactionClient;

export function databaseCode(error: unknown) {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return;
  const adapterError = error.meta?.driverAdapterError;
  const cause = adapterError instanceof Error ? adapterError.cause : undefined;
  if (
    typeof cause === "object" &&
    cause &&
    "originalCode" in cause &&
    typeof cause.originalCode === "string"
  ) {
    return cause.originalCode;
  }
  return error.code === "P2010" ? (error.meta?.code ?? error.code) : error.code;
}

export async function serializable<T>(
  database: Database,
  work: (tx: DatabaseTransaction) => Promise<T>,
) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await database.$transaction(work, {
        isolationLevel: "Serializable",
      });
    } catch (error) {
      if (
        attempt >= 2 ||
        !["40001", "40P01", "P2034"].includes(String(databaseCode(error)))
      )
        throw error;
    }
  }
}

const conflicts = new Set([
  "LZ409",
  "23505",
  "P2002",
  "40001",
  "40P01",
  "P2034",
]);
const invalid = new Set(["LZ422", "23503", "23514", "P2003", "P2004"]);
const unavailable = new Set([
  // Prisma preserves the Worker adapter's setup failure code.
  "database_unavailable",
  "08001",
  "08003",
  "08004",
  "08006",
  "28000",
  "28P01",
  "53300",
  "P1000",
  "P1001",
  "P1002",
  "P1010",
  "P1017",
  "P2024",
  "P2028",
  "57014",
  "57P01",
]);

export function translateDatabaseError(error: unknown) {
  if (error instanceof ApiError) return error;
  const code = String(databaseCode(error));
  if (conflicts.has(code)) return new ApiError(409, "conflicting_change");
  if (invalid.has(code)) return new ApiError(422, "invalid_content");
  if (code === "LZ404" || code === "P2025")
    return new ApiError(404, "not_found");
  if (code === "LZ403" || code === "42501")
    return new ApiError(403, "forbidden");
  if (code === "LZ401") return new ApiError(401, "authentication_required");
  if (
    unavailable.has(code) ||
    error instanceof Prisma.PrismaClientInitializationError
  )
    return new ApiError(503, "database_unavailable");
  return new ApiError(500, "internal_error");
}
