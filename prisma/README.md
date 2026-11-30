# LANZO database

The approved data model is in [DATABASE_SCHEMA.md](../docs/DATABASE_SCHEMA.md). Prisma 7 represents the tables, relations and partial indexes. The SQL migrations also install checks, triggers, guarded routines and grants. Apply the migrations with `pnpm db:migrate`.

## Provision an environment

1. Create a separate PostgreSQL database and distinct logins for each environment. Use PostgreSQL 16 or a version verified with the migration suite. Run `roles.sql` as a cluster administrator to provision the four non-login roles.
2. Give the migration login ownership of the app database and membership in `lanzo_revision_writer` and `lanzo_purge_writer` so the migrations can transfer routine ownership. Set `LANZO_MIGRATION_DATABASE_URL` for the migration process and run `pnpm db:migrate`.
3. Grant the runtime login membership in `lanzo_app` only. Configure the matching `LANZO_LOCAL_DATABASE_URL`, `LANZO_STAGING_DATABASE_URL` or `LANZO_PUBLIC_DATABASE_URL` and an exact HTTPS `LANZO_ADMIN_ORIGIN`. Keep the migration credentials in the deployment process.
4. Provision approved owners through the operator account by inserting their exact issuer and subject in `admin_user`. Set the OIDC variables after the provider is approved. Register the exact callback at `<LANZO_ADMIN_ORIGIN>/api/admin/auth/callback`.
5. Restrict the `lanzo_purge_operator` membership to authorized maintenance logins. The guarded routine accepts one snapshot ID, its entity type, the expected translation version and explicit consent to discard a dependent draft. The runtime login has separate privileges. Validate the requested purge against retention policy and perform it only on the affected environment.

Use a dedicated database per environment, distinguish deployment and application credentials, and take a backup before applying migrations to an existing database. On a shared cluster, revoke the default `CONNECT` grant from `PUBLIC` on each dedicated LANZO database and grant it only to that environment's logins.

## Local verification

- `pnpm db:generate` generates the TypeScript Prisma Client.
- `pnpm test:database` builds the workspace and runs the database suite. It starts a dedicated Docker `postgres:16` container on a random loopback port, applies migrations as a non-superuser and exercises distinct runtime and purge logins. It removes the container after the run.
- `pnpm test` runs the homepage, SSR, fixture and browser suite. See the [Phase 5 implementation report](../docs/PHASE_5_REPORT.md) for test coverage and unresolved deployment items.
