import { defineConfig } from "prisma/config";
import process from "node:process";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url: process.env.LANZO_MIGRATION_DATABASE_URL },
});
