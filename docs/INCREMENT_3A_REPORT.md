# LANZO Migration Increment 3A report

**7 December 2026 · Staging ownership and all three migrations verified**

The corrected provisioning committed the four group roles, three restricted logins and reviewed database CONNECT grants. Neon and PostgreSQL agree that `lanzo_staging_migrate` owns the staging database. Following separate owner approval, Prisma applied all three migrations and the resulting schema and privileges passed read-only verification. All 18 application tables are empty. [Increment 3B execution results](#increment-3b--prisma-migration-execution) · [Increment 3 technical plan](INCREMENT_3_REPORT.md) · [Approved database runbook](../prisma/README.md)

## Increment 3A.2 · Ownership transfer execution

The final read-only preflight matched the approved snapshot. The authenticated operator was an Admin of `org-orange-queen-72840313`. The project was `lanzo-staging` (`round-shadow-41388347`), its branch was `br-late-poetry-bgmus1oj`, and the database was `lanzo_staging` (ID `141590`) in Frankfurt, `aws-eu-central-1`. Both owner lookups returned `lanzo_staging_bootstrap`. The schema owner, ACLs, role attributes, memberships, effective role paths, DDL forwarding, PostgreSQL version and empty state matched preflight. There was no active migration or pending project operation. A fresh migration login authenticated using SCRAM over hostname-verified TLS 1.3 and confirmed it initially lacked CREATE on `public`.

At **12:02:55.789 CET (11:02:55.789 UTC)** on 7 December 2026, the operator sent exactly one request with the following body.

```http
PATCH https://console.neon.tech/api/v2/projects/round-shadow-41388347/branches/br-late-poetry-bgmus1oj/databases/lanzo_staging
Content-Type: application/json

{"database":{"owner_name":"lanzo_staging_migrate"}}
```

Neon returned **HTTP 200** with database ID `141590`, name `lanzo_staging`, branch ID `br-late-poetry-bgmus1oj` and owner `lanzo_staging_migrate`. Both operation IDs were polled. [Neon database update](https://neon.com/docs/manage/databases#update-a-database) · [Neon operation status](https://neon.com/docs/manage/operations)

| Action           | Operation ID                           | Initial status | Terminal status | Failures |
| ---------------- | -------------------------------------- | -------------- | --------------- | -------: |
| `update_catalog` | `1b72bc00-1df8-4ccc-be18-93a93afeb452` | `running`      | `finished`      |        0 |
| `epc_sync`       | `3af023f2-2166-4778-afb0-e2ef271d6985` | `scheduling`   | `finished`      |        0 |

### Post-transfer verification

All post-transfer checks passed by **12:02:57.456 CET (11:02:57.456 UTC)**.

| Check                         | Result                                                                                                                                                                                                                                                                                               |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Neon and PostgreSQL ownership | Fresh management API and direct PostgreSQL reads independently returned `lanzo_staging_migrate` for the same database. PostgreSQL still reported `16.16 (96fad2e)`.                                                                                                                                  |
| Migration owner rights        | A fresh migration login independently confirmed effective `pg_database_owner` membership, CREATE on the database, and CREATE and USAGE on `public`. Its explicit and effective LANZO memberships remain limited to the revision and purge writer groups, in addition to implicit database ownership. |
| Schema owner and ACL          | `public` still names `pg_database_owner` as its catalog owner. The schema ACL matched the preflight snapshot.                                                                                                                                                                                        |
| Bootstrap login               | A fresh direct login succeeded with SCRAM and verified TLS 1.3. The bootstrap retains effective database CONNECT, CREATE and TEMPORARY through the existing `neon_superuser` role. It lost implicit database ownership and CREATE on `public`, as expected.                                          |
| Runtime and purge             | Each retained direct CONNECT without grant option and neither gained database or schema CREATE. Their role paths remain limited to `lanzo_app` and `lanzo_purge_operator`, respectively.                                                                                                             |
| Provider roles and PUBLIC     | Role attributes, direct memberships and all 30 effective LANZO role paths matched preflight. The effective privileges checked for `cloud_admin`, `neon_service` and `neon_superuser` were unchanged. `PUBLIC` still has TEMPORARY at database level and USAGE on `public`, with no CONNECT.          |
| Database contents             | Read-only checks found zero objects in `public`, no application relations in other non-system schemas and no `_prisma_migrations` table.                                                                                                                                                             |

### Database ACL comparison

The ACL matched the predicted owner and grantor substitutions. Every recorded grantor changed from `lanzo_staging_bootstrap` to `lanzo_staging_migrate`. The old owner's CONNECT, CREATE and TEMPORARY entry moved to the new owner and merged with its existing direct CONNECT entry. Runtime, purge, provider and PUBLIC privileges were preserved. No grant option was added. [PostgreSQL ACL rewrite](https://github.com/postgres/postgres/blob/REL_16_STABLE/src/backend/utils/adt/acl.c)

| Grantee                   | Before                     | After                                                                       |
| ------------------------- | -------------------------- | --------------------------------------------------------------------------- |
| `lanzo_staging_bootstrap` | CONNECT, CREATE, TEMPORARY | No direct database ACL entry. Effective access comes from `neon_superuser`. |
| `lanzo_staging_migrate`   | CONNECT                    | CONNECT, CREATE, TEMPORARY                                                  |
| `lanzo_staging_app`       | CONNECT                    | CONNECT                                                                     |
| `lanzo_staging_purge`     | CONNECT                    | CONNECT                                                                     |
| `neon_superuser`          | CONNECT, CREATE, TEMPORARY | CONNECT, CREATE, TEMPORARY                                                  |
| `PUBLIC`                  | TEMPORARY                  | TEMPORARY                                                                   |

There were no failed checks, operation failures, unexpected ACL differences or rollback actions. No role memberships or privileges were changed manually. No migrations, application SQL, Cloudflare resources or deployments were executed. No credentials were printed or recorded in the report. The approved ownership transfer is complete.

## Increment 3A.2 · Ownership transfer preflight

### Verified state

Authenticated Neon reads and PostgreSQL read-only transactions confirmed the owner-approved target. The organization is `org-orange-queen-72840313`, the project is `round-shadow-41388347` (`lanzo-staging`), and the branch is `br-late-poetry-bgmus1oj`. The branch contains database `lanzo_staging` with ID `141590` in `aws-eu-central-1`. PostgreSQL reported `16.16 (96fad2e)`. Fresh bootstrap and migration logins both completed SCRAM authentication over a direct TLS 1.3 connection with certificate and hostname verification. The login check used the authenticated operator session and did not output or store a database URI in the workspace.

| Item                                  | Observed                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database owner                        | `lanzo_staging_bootstrap`, consistent between Neon and PostgreSQL.                                                                                                                                                                                                                                                                                                                                  |
| Effective owner of `public`           | `pg_namespace.nspowner` is `pg_database_owner`. The bootstrap inherits that role's database-local privileges today. The schema ACL grants CREATE and USAGE to `pg_database_owner` and only USAGE to `PUBLIC`.                                                                                                                                                                                       |
| Database ACL                          | Bootstrap and `neon_superuser` have CONNECT, CREATE and TEMPORARY. The three restricted logins each have direct CONNECT. `PUBLIC` has only TEMPORARY. The bootstrap is the recorded grantor and no entry carries a grant option.                                                                                                                                                                    |
| Role inventory and separation         | All four approved groups are NOLOGIN. All three restricted logins lack CREATEDB, CREATEROLE, superuser, replication and BYPASSRLS. Across 30 role pairs, the only membership, USAGE and SET paths from the restricted logins were migration to the two writer groups, runtime to `lanzo_app`, and purge to `lanzo_purge_operator`. No restricted login can assume the bootstrap or a provider role. |
| Provider and bootstrap administration | The bootstrap inherits Neon's existing `neon_superuser` grants. The provider also grants that role to `neon_service`. The bootstrap's creator ADMIN grants on LANZO roles have INHERIT and SET disabled. Both Neon DDL-forwarding settings are on.                                                                                                                                                  |
| DDL access and database contents      | The three restricted logins have CONNECT and `public` USAGE, with CREATE denied at both database and schema level. There are zero objects in `public` and no `_prisma_migrations` table.                                                                                                                                                                                                            |

### Supported request and expected effects

Neon's current public API specification defines a bearer-authenticated Update database endpoint. An HTTP 200 response contains `database` metadata and an `operations` list. The request names the database in the path. Its numeric ID is a preflight and response identity check. The documented `database.owner_name` field supports the requested change. The authenticated operator's organization membership was verified as Admin, which gives project write authority. Use the existing authenticated operator session or a bearer credential with write access to this project. The migration and bootstrap SQL credentials serve their separate database purposes. This preflight verified endpoint documentation, access level and target eligibility. The write and its response on this project remain untested. [Neon database ownership API](https://neon.com/docs/manage/databases#update-a-database) · [Neon organization permissions](https://neon.com/docs/manage/organizations#user-roles-and-permissions) · [API specification](https://neon.com/api_spec/release/v2.json)

```http
PATCH https://console.neon.tech/api/v2/projects/round-shadow-41388347/branches/br-late-poetry-bgmus1oj/databases/lanzo_staging
Authorization: Bearer <operator credential supplied securely>
Content-Type: application/json
Accept: application/json

{"database":{"owner_name":"lanzo_staging_migrate"}}
```

Changing the database owner is expected to give `lanzo_staging_migrate` database CREATE and control of the existing `public` schema through its implicit membership in `pg_database_owner`. The schema's recorded owner should stay `pg_database_owner`. The initial migration creates types, tables, indexes and constraints. The guard migration briefly grants schema CREATE to the two writer groups while transferring routine ownership, then revokes that grant. The links migration alters an application table. The migration role already has the required SET paths to both writer groups. Ownership therefore addresses the observed permission gap without a separate schema grant or schema ownership change. The transfer leaves cluster-wide role attributes and explicit memberships in place. [PostgreSQL database-owner role](https://www.postgresql.org/docs/16/predefined-roles.html) · [Prisma runbook](../prisma/README.md) · [Initial migration](../prisma/migrations/20261129180000_initial_content/migration.sql) · [Guard migration](../prisma/migrations/20261129181000_content_guards/migration.sql) · [Links migration](../prisma/migrations/20261130180000_project_revision_links/migration.sql)

Neon's published compute code applies database owner changes through PostgreSQL's ownership operation. PostgreSQL rewrites old-owner references in the database ACL and merges duplicate entries. The bootstrap's owner entry is expected to move to the migration role and merge with its existing direct CONNECT entry. The bootstrap should still reach the database through the existing `neon_superuser` grant. Runtime and purge should keep their direct CONNECT grants and lack CREATE, with the ACL grantor potentially changing to the new owner. Provider-managed roles and their effective privileges should remain as observed. `PUBLIC` should still lack CONNECT. These are expected effects to verify after a transfer. [Neon compute ownership implementation](https://github.com/neondatabase/neon/blob/main/compute_tools/src/spec_apply.rs) · [PostgreSQL database ownership implementation](https://github.com/postgres/postgres/blob/REL_16_STABLE/src/backend/commands/dbcommands.c) · [PostgreSQL ACL rewrite](https://github.com/postgres/postgres/blob/REL_16_STABLE/src/backend/utils/adt/acl.c)

### Proposed execution after explicit approval

1. Recheck the authenticated organization, project, branch, database name and ID. Verify that both API and PostgreSQL show the bootstrap owner, the database remains empty, the migration login is present and authenticates, and effective role paths and ACLs match this preflight. Record sanitized owner, ACL and membership rows to compare against the result. Use a staging maintenance window and ensure no conflicting project operation or migration is running.
2. Send the one PATCH shown above with the owner field only. If using the authenticated Neon CLI, its `neon api` command can submit the JSON on stdin with `-X PATCH -d -`. Record the HTTP status, returned database identity and operation IDs with no credential material. A 200 response acknowledges the request.
3. Poll `GET https://console.neon.tech/api/v2/projects/round-shadow-41388347/operations/{operation_id}` for each returned operation every five seconds, up to two minutes for initial verification. Require terminal success (`finished` or `skipped`) and verify the resulting state independently. A timeout, ambiguous response or 423 conflict calls for read-only inspection of operations and ownership before deciding what happened. Avoid repeating a PATCH while status or owner is uncertain. [Neon operation status and conflict handling](https://neon.com/docs/manage/operations)
4. Require the database detail GET and a fresh SQL connection to agree on `lanzo_staging_migrate` as owner of the same database. Verify its effective `pg_database_owner` membership, database CREATE and `public` schema CREATE using read-only privilege checks. Confirm `public` still names `pg_database_owner` as its catalog owner. Verify both writer SET paths, a fresh bootstrap connection, the runtime and purge effective CONNECT and lack of CREATE or unintended role paths, the same provider effective privileges, and PUBLIC CONNECT denial. Compare the ACL against the snapshot allowing the expected owner and grantor substitutions. Confirm the schema remains empty and no migration history exists.
5. Record the verified ownership result and stop. Applying Prisma migrations needs its own approval and the migration login's direct, protected connection.

### Proposed rollback before any migration

If a completed transfer fails verification, pause further writes and confirm both owner records and the absence of migration history or newly created objects. If the bootstrap is still the confirmed owner in both records, a reverse change is unnecessary. If Neon and PostgreSQL disagree or an operation is pending, continue read-only reconciliation before considering rollback.

For a confirmed transfer with the database still empty, rollback requires authorization for the reverse request and, if needed, the single baseline ACL repair below. Send the same PATCH once with this body, then poll its operations and verify that both owner records return to `lanzo_staging_bootstrap`.

```json
{ "database": { "owner_name": "lanzo_staging_bootstrap" } }
```

A reverse ownership transfer can move the merged owner ACL back to the bootstrap without recreating the migration login's original independent CONNECT entry. Compare the complete baseline ACL with the result. If the sole difference is that missing grant, restore only the original explicit privilege as the bootstrap after authorization for this rollback step.

```sql
GRANT CONNECT ON DATABASE lanzo_staging TO lanzo_staging_migrate;
```

Verify the original owner, schema owner, effective access, role memberships, provider grants and PUBLIC CONNECT denial. Also recheck the migration login's fresh authentication. Any other difference or failed reverse operation requires review. This rollback only covers ownership and its ACL effects on the empty database. It cannot undo objects or migration history created later. [PostgreSQL ACL rewrite](https://github.com/postgres/postgres/blob/REL_16_STABLE/src/backend/utils/adt/acl.c)

This preflight made read-only provider and SQL requests only. No ownership update, grant, migration, Cloudflare resource or deployment was executed.

## Corrected password provisioning · 7 December 2026

### Mandatory read-only preflight

Neon verified organization `org-orange-queen-72840313`, project `round-shadow-41388347` (`lanzo-staging`), branch `br-late-poetry-bgmus1oj`, Frankfurt region `aws-eu-central-1` and database ID `141590` (`lanzo_staging`). The direct, unpooled endpoint passed certificate and hostname verification over TLS 1.3. PostgreSQL reported `16.16 (96fad2e)`. The client verified TLS to the Neon endpoint. The managed backend session again reported `pg_stat_ssl.ssl=false`.

A read-only catalog check matched the previous rollback state. The bootstrap was the only LANZO role and owned the database. The `public` schema was owned by `pg_database_owner` and contained zero objects, including no migration history. The owner and `neon_superuser` had CONNECT, CREATE and TEMPORARY. `PUBLIC` had CONNECT and TEMPORARY. The bootstrap and provider role attributes and memberships matched the recorded setup. Both `neon.forward_ddl` and `neon.forward_database_ddl` were `on`. The effective `password_encryption` was `scram-sha-256` before and inside the provisioning transaction.

### Executed transaction

The password assignment followed the method confirmed by Neon Support. Each login started without a password. Node generated a different password from 32 cryptographically secure random bytes per login. The client bound the role name and plaintext password over TLS, and PostgreSQL formatted them as an identifier and a literal with `%I` and `%L`. PostgreSQL performed SCRAM password encryption. Client-side credential material was kept in memory for provisioning and the fresh authentication checks. It was never written to a file or printed. [Neon SQL role and password guidance](https://neon.com/docs/manage/roles#manage-roles-with-sql) · [PostgreSQL password authentication](https://www.postgresql.org/docs/16/auth-password.html)

The transaction executed the following sequence. The login and password statements ran once each for `lanzo_staging_migrate`, `lanzo_staging_app` and `lanzo_staging_purge`. The SQL below uses the migration login for the role-creation example. `$1` and `$2` were bound values.

```sql
BEGIN;
-- Execute the existing prisma/roles.sql.
CREATE ROLE lanzo_staging_migrate LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE INHERIT NOREPLICATION NOBYPASSRLS;
SELECT set_config('lanzo.provision_role',$1,true) IS NOT NULL,
       set_config('lanzo.provision_password',$2,true) IS NOT NULL;
DO $password$
BEGIN
  EXECUTE format('ALTER ROLE %I PASSWORD %L',
                 current_setting('lanzo.provision_role'),
                 current_setting('lanzo.provision_password'));
  PERFORM set_config('lanzo.provision_password','',true);
  PERFORM set_config('lanzo.provision_role','',true);
END
$password$;
-- Repeat the CREATE ROLE, bind and ALTER ROLE operations for the other two logins.
GRANT lanzo_purge_writer, lanzo_revision_writer TO lanzo_staging_migrate;
GRANT lanzo_app TO lanzo_staging_app;
GRANT lanzo_purge_operator TO lanzo_staging_purge;
GRANT CONNECT ON DATABASE lanzo_staging TO lanzo_staging_migrate, lanzo_staging_app, lanzo_staging_purge;
REVOKE CONNECT ON DATABASE lanzo_staging FROM PUBLIC;
COMMIT;
```

Every provisioning statement passed, including `COMMIT`. The connection stayed under the bootstrap login throughout. The client ran the original `roles.sql` without changes. No manual verifier, ownership transfer, ownership API call or additional write attempt was used. The client checked that statement and duration logging were disabled, error parameter logging was zero, and query statistics tracked top-level statements only. The password binding returned booleans and the static `DO` statement contained no secret values. Neon-internal telemetry was outside the verification. [Role bootstrap SQL](../prisma/roles.sql) · [PostgreSQL logging settings](https://www.postgresql.org/docs/16/runtime-config-logging.html)

### Post-commit verification

| Check                                     | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Exact role inventory                      | Passed. PostgreSQL and the Neon API showed the bootstrap, all four `NOLOGIN` groups and all three restricted login roles. None of the seven new roles has superuser, database creation, role creation, replication or RLS bypass privileges.                                                                                                                                                                                                                                                                |
| Password authentication                   | Passed. Each restricted login opened a fresh verified TLS 1.3 connection, completed SCRAM authentication and reported `password_encryption=scram-sha-256`.                                                                                                                                                                                                                                                                                                                                                  |
| Effective role separation                 | Passed by read-only PostgreSQL checks. Across 30 role pairs, membership, inherited privileges and the ability to assume a role matched the four approved memberships. The migration login can assume the two writer groups. Runtime can assume `lanzo_app` only. Purge can assume `lanzo_purge_operator` only. PostgreSQL's automatic administrator grants to the bootstrap carry ADMIN with neither INHERIT nor SET.                                                                                       |
| Runtime active denial probes              | Passed for all six tested LANZO targets, including the migration and purge logins and both writer groups. Each returned SQLSTATE `42501`. Neon separately rejected `SET LOCAL ROLE neon_superuser` with SQLSTATE `XX000` from `restrictSetRole`. That different error ended the active test loop. The follow-up catalog check confirmed the runtime has no effective membership, inheritance or SET path to the provider role. The remaining active probes, including the purge login probes, were not run. |
| Database owner, grants and provider roles | Passed. Bootstrap ownership and the provider role attributes, memberships and ACLs were preserved. Each new login has a direct CONNECT grant without grant option. `PUBLIC` has only TEMPORARY at database level and USAGE on `public`. No new login has CREATE on the database or the schema.                                                                                                                                                                                                              |
| Unexpected objects                        | Passed. Fresh reads confirmed zero objects in `public` and no `_prisma_migrations` table.                                                                                                                                                                                                                                                                                                                                                                                                                   |

### Migration gate and current state

**Blocked before execution.** The approved migration workflow uses the migration login as owner. This attempt expressly preserved `lanzo_staging_bootstrap` as database owner and left `public` owned by `pg_database_owner`. The migration login can CONNECT and has USAGE on `public`, with no CREATE on either the database or `public`. The existing migrations need to create types and tables and transfer ownership of guarded routines. Running them under the bootstrap login or granting additional privileges would change the approved workflow. Neither was attempted.

The three existing migration files were inspected and their local SHA-256 values matched before and after the operation. No hosted migrations ran. Hosted checksum comparison and tests of migrated indexes, constraints, triggers, routine ownership and grants remain pending. No schema or migration files were changed. No Hyperdrive or Worker was created or bound, nothing was deployed, and no production resources were touched. The database and committed role setup are reserved for later approval. [Approved database runbook](../prisma/README.md)

## Previous scoped retry · 3 December 2026

The pre-generated-verifier retry failed at `COMMIT` with SQLSTATE `XX000` from `SendDeltasToControlPlane` and HTTP 400. The checks below describe the state before the corrected attempt.

### Read-only preflight

The Neon API returned the approved organization, project, branch, Frankfurt region, and database ID `141590`. A fresh connection to the direct, unpooled endpoint verified its hostname and negotiated TLS 1.3. PostgreSQL reported `16.16 (96fad2e)`. The client-to-Neon endpoint TLS was verified. The backend row in `pg_stat_ssl` again reported `false`.

The PostgreSQL and Neon API catalogs identified `lanzo_staging_bootstrap` as the database owner. The `public` schema owner was `pg_database_owner`. There were zero application tables and no `_prisma_migrations` table. The bootstrap was the only LANZO role. It had login, inheritance, `CREATEDB`, `CREATEROLE`, replication and `BYPASSRLS`, with `rolsuper=false`. Its `neon_superuser` membership was granted by `cloud_admin` with inheritance and SET enabled and no ADMIN option.

The previous report recorded the default `PUBLIC` CONNECT grant. The fuller inspection also found database-level grants to the provider's `neon_superuser` group, whose direct members were the bootstrap login and Neon-managed `neon_service`. Neon's provisioning source explicitly grants its privileged role these privileges at database creation. The earlier inspection had not enumerated that ACL entry. The verified database owner, LANZO roles and absence of migrations matched the previous report. [Neon database creation source](https://github.com/neondatabase/neon/blob/main/compute_tools/src/spec_apply.rs) · [Neon role management](https://neon.com/docs/manage/roles)

### Diagnosis and sequence

The existing `roles.sql` is a conditional creation block for four `NOLOGIN` groups. The separate login memberships and database ACL changes are independent of the later ownership transfer. The retry kept group creation, restricted login creation, their reviewed memberships, named CONNECT grants and revocation of `PUBLIC` CONNECT in one transaction. The bootstrap remained the effective role and database owner throughout that transaction. The existing migration would still assign routine ownership and EXECUTE permissions after the role gate passed.

Both Neon DDL-forwarding settings were enabled. Neon's published extension source queues database and role changes for its pre-commit callback. That gave a reason to isolate role and ACL provisioning from ownership changes. PostgreSQL 16 requires `CREATEDB` and the ability to assume the recipient role for a SQL ownership transfer. The documented Neon database update endpoint also accepts `database.owner_name`. The retry reserved that endpoint for after the role transaction committed and the migration login appeared in Neon's catalog. No ownership request was sent. [Neon DDL forwarding source](https://github.com/neondatabase/neon/blob/main/pgxn/neon/neon_ddl_handler.c) · [PostgreSQL ownership requirements](https://www.postgresql.org/docs/16/sql-alterdatabase.html) · [Neon database ownership API](https://neon.com/docs/manage/databases#update-a-database)

| Operation                                                                              | Result                                                                                        |
| -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Begin role and CONNECT transaction                                                     | Succeeded.                                                                                    |
| Run `prisma/roles.sql` for the four `NOLOGIN` groups                                   | Succeeded within the transaction.                                                             |
| Bind SCRAM verifiers and create the migration, runtime and purge logins                | All three statements of each type succeeded within the transaction.                           |
| Grant migration membership in `lanzo_revision_writer` and `lanzo_purge_writer`         | Succeeded within the transaction.                                                             |
| Grant runtime membership in `lanzo_app` and purge membership in `lanzo_purge_operator` | Both statements succeeded within the transaction.                                             |
| Grant CONNECT to the three restricted logins and revoke CONNECT from `PUBLIC`          | Both statements succeeded within the transaction.                                             |
| Commit role and CONNECT transaction                                                    | Failed with SQLSTATE `XX000`, routine `SendDeltasToControlPlane`, control-plane HTTP **400**. |
| Roll back and inspect through a fresh hostname-verified connection                     | Rollback completed. SQL and Neon API inventory both showed only the original bootstrap role.  |

The retry established the failing operation as `COMMIT`. The rejection reproduced without an ownership transfer in the transaction or a switch to the migration role. The exact statement that failed in the first attempt was never captured. The specific reason Neon rejected the forwarded role delta remains unknown. Diagnostics captured operation names, SQLSTATE, routine and HTTP status. Passwords and verifiers were held in the local process and sent in the database protocol without being printed. The database reported `log_statement=none`, `log_min_error_statement=panic` and `log_parameter_max_length_on_error=0`. Provider-internal telemetry was outside the verification.

### Final state and verification gates

The owner, roles and memberships match preflight. There is no migration, runtime, purge or LANZO group role in the database. The effective database grants also match preflight.

| Grantee                   | Database privileges        |
| ------------------------- | -------------------------- |
| `lanzo_staging_bootstrap` | CONNECT, CREATE, TEMPORARY |
| `neon_superuser`          | CONNECT, CREATE, TEMPORARY |
| `PUBLIC`                  | CONNECT, TEMPORARY         |

All three ACL entries were granted by `lanzo_staging_bootstrap`, with no grant option recorded. The rollback restored the prior CONNECT policy. Restricted-login verification, migrations, checksum comparison, indexes, constraints, triggers and routine ownership tests are blocked. No Hyperdrive or Worker was created or bound, nothing was deployed, and no production resources, schema files or migrations were changed.

The authorized retry is exhausted. The next decision is whether to seek Neon's explanation for the HTTP 400 on this specific project. The documented ownership API would address an ownership operation only after the restricted roles exist.

## Initial provisioning record

### Verified accounts and initial inventory

| Provider   | Verified identity                           | Inventory before creation                                                                                                                                                                                                                |
| ---------- | ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cloudflare | `b9699188809b79cbb029e021e31aa0cd`          | Wrangler 4.170.0 authenticated to the owner-confirmed account. Authenticated API results showed zero Hyperdrive configurations and zero Workers. The name `lanzo-staging-db` was available and no hosted `lanzo-staging` Worker existed. |
| Neon       | `org-orange-queen-72840313`, Kristián, Free | Neon CLI 9.12.0 confirmed the owner-selected organization and returned zero projects. The name `lanzo-staging` was available.                                                                                                            |

The owner resolved both account blockers from the 2 December attempt before any resource was created. [Wrangler identity check](https://developers.cloudflare.com/workers/wrangler/commands/general/#whoami) · [Neon organization listing](https://neon.com/docs/cli/orgs#neon-orgs-list)

### Resources and effective configuration

| Resource                            | Identifier and state                                                                                                                                                                          |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Neon project `lanzo-staging`        | `round-shadow-41388347`, AWS Europe (Frankfurt), `aws-eu-central-1`                                                                                                                           |
| Default Neon branch `main`          | `br-late-poetry-bgmus1oj`                                                                                                                                                                     |
| PostgreSQL database `lanzo_staging` | Database ID `141590`, server version `16.16 (96fad2e)`. The database contains no LANZO migrations or fixture data.                                                                            |
| Bootstrap identity                  | `lanzo_staging_bootstrap`, the provider-created database owner. The bootstrapping transaction left no migration, runtime, purge or LANZO group roles.                                         |
| Cloudflare Hyperdrive and binding   | The final authenticated inventory returned HTTP 200 and zero configurations. No Hyperdrive ID or binding exists. The local staging and production Wrangler configurations were left as found. |

The PostgreSQL client connected directly to the Neon endpoint without a `-pooler` suffix, required the server certificate to validate, and explicitly verified the certificate hostname. The client negotiated TLS 1.3. Neon PostgreSQL's `pg_stat_ssl` reported `false` for the backend session, so this evidence applies to the client-to-Neon endpoint. The provider's internal connection and the future Hyperdrive-to-Neon connection remain unverified. [Cloudflare origin TLS modes](https://developers.cloudflare.com/hyperdrive/reference/supported-databases-and-features/#supported-tls-ssl-modes)

### Initial role bootstrap and stop condition

The bootstrap attempt opened a single transaction using the administrator connection. It ran the existing `prisma/roles.sql`, set up separate SQL-created migration, runtime and purge roles with SCRAM verifiers, granted their approved memberships, and issued the database ownership transfer to the migration role. PostgreSQL returned `XX000` after the ownership-transfer statement, during the final database connectivity grant and transaction completion stage. The diagnostic captured the stage and SQLSTATE only. The exact failing statement and Neon-side cause are unconfirmed.

A fresh read-only session verified that `lanzo_staging_bootstrap` still owns `lanzo_staging`, the default `PUBLIC` CONNECT grant remains, and the bootstrap role is the only LANZO role. The `_prisma_migrations` table is absent. Provisioning stopped with the approved role model unverified. No database credentials were printed, written into project files or sent to Cloudflare. [Role bootstrap SQL](../prisma/roles.sql) · [Database runbook](../prisma/README.md)

### Initial verification results

| Check                                                                                                                                                           | Result                                                                                                             |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Account IDs, project, branch, database, region and PostgreSQL version                                                                                           | Passed. Verified via live provider APIs and a direct database connection.                                          |
| Direct Neon endpoint hostname and TLS                                                                                                                           | Passed for the PostgreSQL client connection. TLS 1.3 with certificate and hostname verification.                   |
| Database owner, login separation, CONNECT grants, routine ownership and runtime denial of writer or purge roles                                                 | Blocked. Bootstrap transaction failed and rolled back. Post-failure role and database checks passed.               |
| Apply existing migrations and compare checksums, indexes, constraints and triggers                                                                              | Not run. Role verification must pass first.                                                                        |
| Hyperdrive cache disabled, verified TLS and staging-only binding                                                                                                | Not run. Hyperdrive creation was gated on the approved roles.                                                      |
| Hosted parameterized reads, transaction-local settings, Serializable writes, RepeatableRead reads and read-after-write                                          | Not run.                                                                                                           |
| Guarded draft, publish, rollback, forced audit failure, concurrent publishing, session revocation, slug history, sealed revision denial and purge authorization | Not run.                                                                                                           |
| Cold and warm connections, timeouts, resets, concurrency, SQL counts, Worker CPU, latency and connection behaviour                                              | Not run. The Cloudflare inventory had no hosted staging Worker. Worker deployment is excluded from this increment. |

**Free-tier snapshot.** Neon confirmed the organization remains on Free. The project API returned `0` for active seconds, compute seconds, bytes written and bytes transferred when sampled after provisioning. The live SQL connections confirm activity, so those counters may lag. No paid plan changes were made. There was no Hyperdrive or Worker test traffic. [Neon Free plan allowances](https://neon.com/pricing)

No schema or migration files were edited. No production resources, Worker uploads or deployments, DNS changes, data cleanup, emails, commits or pushes occurred.

## Increment 3B · Prisma migration preflight · 7 December 2026

**Read-only preflight passed.** The owner approved execution separately after this preflight. The results are recorded below.

### Verified target and access

Authenticated Neon reads confirmed organization `org-orange-queen-72840313`, project `lanzo-staging` (`round-shadow-41388347`), branch `br-late-poetry-bgmus1oj`, Frankfurt region `aws-eu-central-1` and database `lanzo_staging` (ID `141590`). The API and a fresh PostgreSQL connection independently reported owner `lanzo_staging_migrate`. PostgreSQL reported `16.16 (96fad2e)`. The verified session and current roles were both `lanzo_staging_migrate`. Authentication used SCRAM over TLS 1.3 to the direct, unpooled Neon hostname with certificate and hostname verification. The live checks used a read-only transaction. Credentials were handled in process memory and omitted from output and files.

| Check                | Result                                                                                                                                                                                                                                                                                       |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Migration scope      | Effective `pg_database_owner` membership, database CREATE and `public` USAGE and CREATE. Schema CREATE with grant option also passed, as required for the temporary writer grants in migration 2.                                                                                            |
| Schema owner         | `public` remains owned by `pg_database_owner`. Its ACL grants CREATE and USAGE to that role and only USAGE to `PUBLIC`.                                                                                                                                                                      |
| Restricted roles     | Across 30 effective role pairs, the only membership, inheritance and SET paths were migration to `lanzo_revision_writer` and `lanzo_purge_writer`, runtime to `lanzo_app`, and purge to `lanzo_purge_operator`. Runtime and purge retained direct CONNECT without database or schema CREATE. |
| Database access      | `PUBLIC` still lacks CONNECT. The ACL matched the post-transfer result, including the owner and grantor substitutions and the provider-managed grants.                                                                                                                                       |
| Contents and history | Zero objects in `public`, zero application relations in other non-system schemas and no `public._prisma_migrations` table. All three migrations are pending.                                                                                                                                 |

### Migration inventory and dependencies

The SHA-256 values are hashes of the exact on-disk files. All three matched the corrected Increment 3A preflight records and their tracked Git contents. The directory lock declares PostgreSQL. All three scripts have their own `BEGIN` and `COMMIT`.

| Order | Migration directory                     | SHA-256                                                            | Applied to this database |
| ----: | --------------------------------------- | ------------------------------------------------------------------ | ------------------------ |
|     1 | `20261129180000_initial_content`        | `900137b0adf700190cfa10c106e848a5a430385731c5fc8b13b40f464b06b4e3` | No                       |
|     2 | `20261129181000_content_guards`         | `c72322a2a8757e5e2ac0c7a82f74159a9db84b6951592a523ca7cf348610f558` | No                       |
|     3 | `20261130180000_project_revision_links` | `14dda75e09c3914585ebeaa60f6dccf84e3a27ad2ab3d7e82f36ce63e21fb242` | No                       |

1. **Initial content.** Creates or reuses `public`, then creates enum types `locale`, `media_state` and `media_role`. Creates 18 tables consisting of taxonomy (`category`, `category_translation`, `tag`, `tag_translation`, `project_tag`), projects (`project`, `project_translation`, `project_revision`, `project_slug`), media (`media_asset`, `project_revision_media`), testimonials (`testimonial`, `testimonial_translation`, `testimonial_revision`) and admin (`admin_user`, `admin_session`, `admin_audit_log`, `admin_sign_in_attempt`). Main columns include UUID identities, locale keys, live and base revision IDs, version and seal state, slug, media state and location, testimonial approval, session digest and expiry, and audit actor/action/target. Adds 18 primary keys, 20 foreign keys and 31 explicit indexes. The four partial indexes constrain a single draft and index live translations for projects and testimonials. There are no triggers, routines or explicit grants in this file. It requires the empty staging schema and migration CREATE rights. It contains no application row writes or destructive DDL. Existing conflicting objects could cause it to fail. [Initial migration](../prisma/migrations/20261129180000_initial_content/migration.sql)
2. **Content guards.** Depends on migration 1 and the four provisioned NOLOGIN groups. Adds 21 CHECK constraints covering publication pointers, sealed and approved content, slug form, media, ordering, version and admin metadata. Adds eight triggers for initial-state rules, immutable sealed revisions and placements, and ready media. Creates 13 routines: four trigger helpers, `lanzo_assert_actor` and eight SECURITY DEFINER operations for publishing, revocation, unpublishing, archive, media restriction, admin disable and scoped purge. Transfers seven operational functions to `lanzo_revision_writer` and purge to `lanzo_purge_writer`. Grants schema USAGE, table and column privileges and scoped EXECUTE. Revokes PUBLIC schema CREATE and EXECUTE on the sensitive routines and removes the temporary writer CREATE grants. There are no table or column drops or top-level application row mutations. The purge routine contains DELETE logic that runs only if invoked later by an authorized operator. Constraint validation can reject incompatible pre-existing rows and take table locks. Staging is empty. [Guard migration](../prisma/migrations/20261129181000_content_guards/migration.sql)
3. **Project revision links.** Depends on the revision table from migration 1 and the immutability trigger and application grant model from migration 2. Adds non-null `show_live_demo` and `show_github` flags defaulting to false and nullable `live_demo_url` and `github_url` as `varchar(2048)`. Adds two CHECK constraints requiring a URL for enabled links and checking HTTPS URL form for populated values. Grants UPDATE on the four columns to `lanzo_app`. The existing revision trigger covers these columns. It adds no tables, indexes, functions or triggers, and contains no deletion or destructive DDL. The ALTER TABLE requires a table lock and would validate existing rows. [Project links migration](../prisma/migrations/20261130180000_project_revision_links/migration.sql)

### Execution path

- The installed CLI `prisma`, `@prisma/client` and `@prisma/adapter-pg` are all **7.10.1**. The Windows native Schema Engine reported revision `d1b3f377ca835d73fd50954a5e22128b9ebdd6b8`. The application uses `PrismaPg` for runtime queries. The proposed migration invokes the CLI and its native Schema Engine through the PostgreSQL datasource in `prisma.config.ts`, independently of the app adapter and its runtime timeouts. [Workspace configuration](../package.json) · [API dependencies](../apps/api/package.json) · [Runtime client](../apps/api/src/database/client.ts) · [Prisma configuration](../prisma.config.ts)
- The runbook's `pnpm db:migrate` wraps `prisma migrate deploy`. The configuration selects `prisma/schema.prisma` and `prisma/migrations` and reads only `LANZO_MIGRATION_DATABASE_URL` for the datasource. It does not import environment files or select a runtime URL by site mode. The URL slot itself can accept an arbitrary target, so the approved execution must reject any ambient URL and set the one CLI variable from the validated staging credential. The repository has no target-identity guard in this CLI script. [Database runbook](../prisma/README.md) · [Prisma configuration reference](https://www.prisma.io/docs/orm/reference/prisma-config-reference)
- Prepare the native engine URI with `schema=public`, `sslmode=require` and `sslaccept=strict` and preserve `channel_binding=require` if supplied by Neon. Rebuild the URI from the verified host, port, database name, user and credential, allowing only reviewed parameters. The pinned native engine recognizes `require` and `strict`. Its parser can fall back to `prefer` for an unrecognized `sslmode`, including `verify-full`. The application driver's TLS URL conventions are separate. The live read-only check verified the endpoint through pg. The native engine's hosted migration connection has yet to run. [Pinned native URL parser](https://github.com/prisma/prisma-engines/blob/d1b3f377ca835d73fd50954a5e22128b9ebdd6b8/quaint/src/connector/postgres/url.rs) · [Pinned TLS implementation](https://github.com/prisma/prisma-engines/blob/d1b3f377ca835d73fd50954a5e22128b9ebdd6b8/quaint/src/connector/postgres/native/mod.rs)

### Proposed execution sequence after approval

1. **Read-only.** Use the repository root `C:\Users\lancaric\Documents\webstranky\lanzo`. Recompute the three raw file hashes and check the pinned versions and configuration. Use authenticated Neon project, branch and database reads to obtain the specific direct endpoint and the migration login secret under the protected migration workflow. Use a fresh direct PostgreSQL connection to check the exact host and verified TLS, `session_user`, `current_user`, database, owner, ACL, schema CREATE and grant option, writer SET paths, empty schema and absent migration history. Reject an unknown host, pooler, user, database, conflicting operation or drift. Stop if the snapshot differs.
2. **Database write, separately authorized.** Spawn the exact command below directly from the protected runner. Give the child a clean environment with only the validated staging URI in `LANZO_MIGRATION_DATABASE_URL`. Omit inherited database URLs, endpoint, TLS, engine and advisory-lock overrides. Keep Prisma's default migration locking. Pass no credential in arguments or shell history. Keep verbose engine logging disabled and capture output privately for sanitized status and diagnostics. Apply pending files in the order listed above in one invocation. Prisma also writes `_prisma_migrations`. [Prisma deployment and advisory locks](https://www.prisma.io/docs/orm/v7/prisma-migrate/workflows/development-and-production)

   ```powershell
   node .\node_modules\prisma\build\index.js migrate deploy --config .\prisma.config.ts
   ```

3. **Read-only.** On successful exit, reconnect directly and verify the completed migration history and catalog using the checks below. Expect the initial schema, then its guards and scoped grants, then the four link fields and two checks. Keep staging traffic and provisioning gated until verification passes. Prisma deploy alone does not detect schema drift. [Prisma deployment behavior](https://www.prisma.io/docs/orm/v7/prisma-migrate/workflows/development-and-production)

### Proposed read-only post-migration queries

Execute the catalog checks in a fresh read-only transaction as the migration login. The inventory excludes Prisma's tracking table from application index and constraint counts.

```sql
BEGIN READ ONLY;

SELECT migration_name, checksum, finished_at, rolled_back_at, applied_steps_count
FROM public._prisma_migrations
ORDER BY migration_name;

SELECT table_name, column_name, udt_name, is_nullable, column_default,
       character_maximum_length
FROM information_schema.columns
WHERE table_schema = 'public'
ORDER BY table_name, ordinal_position;

SELECT t.typname, e.enumlabel
FROM pg_type t JOIN pg_enum e ON e.enumtypid = t.oid
WHERE t.typnamespace = 'public'::regnamespace
ORDER BY t.typname, e.enumsortorder;

SELECT tbl.relname AS table_name, idx.relname AS index_name,
       i.indisvalid, i.indisready, i.indisunique,
       pg_get_expr(i.indpred, i.indrelid) AS predicate, pg_get_indexdef(i.indexrelid)
FROM pg_index i JOIN pg_class tbl ON tbl.oid = i.indrelid
JOIN pg_class idx ON idx.oid = i.indexrelid
WHERE tbl.relnamespace = 'public'::regnamespace AND tbl.relname <> '_prisma_migrations'
ORDER BY tbl.relname, idx.relname;

SELECT c.conrelid::regclass AS target, c.conname, c.contype, c.convalidated,
       pg_get_constraintdef(c.oid)
FROM pg_constraint c
WHERE c.connamespace = 'public'::regnamespace
  AND c.conrelid <> 'public._prisma_migrations'::regclass
ORDER BY target, c.conname;

SELECT c.relname AS table_name, t.tgname, t.tgenabled,
       t.tgfoid::regprocedure AS routine, pg_get_triggerdef(t.oid)
FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
WHERE c.relnamespace = 'public'::regnamespace AND NOT t.tgisinternal
ORDER BY c.relname, t.tgname;

SELECT p.oid::regprocedure AS routine, pg_get_userbyid(p.proowner) AS owner,
       p.prosecdef, p.proconfig,
       has_function_privilege('lanzo_staging_app', p.oid, 'EXECUTE') AS app_exec,
       has_function_privilege('lanzo_staging_purge', p.oid, 'EXECUTE') AS purge_exec,
       has_function_privilege('lanzo_revision_writer', p.oid, 'EXECUTE') AS revision_writer_exec,
       has_function_privilege('lanzo_purge_writer', p.oid, 'EXECUTE') AS purge_writer_exec,
       EXISTS (
         SELECT FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
         WHERE a.grantee = 0 AND a.privilege_type = 'EXECUTE'
       ) AS public_exec
FROM pg_proc p
WHERE p.pronamespace = 'public'::regnamespace
ORDER BY p.proname, p.oid;

SELECT role,
       has_database_privilege(role, current_database(), 'CONNECT') AS db_connect,
       has_database_privilege(role, current_database(), 'CREATE') AS db_create,
       has_schema_privilege(role, 'public', 'CREATE') AS public_create,
       has_table_privilege(role, 'public._prisma_migrations',
         'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') AS migration_history_access
FROM (VALUES ('lanzo_staging_app'), ('lanzo_staging_purge')) roles(role);

SELECT r.rolname AS member, t.rolname AS target,
       pg_has_role(r.oid, t.oid, 'MEMBER') AS member_path,
       pg_has_role(r.oid, t.oid, 'USAGE') AS inherits,
       pg_has_role(r.oid, t.oid, 'SET') AS can_set
FROM pg_roles r CROSS JOIN pg_roles t
WHERE r.rolname IN ('lanzo_staging_app', 'lanzo_staging_migrate', 'lanzo_staging_purge')
  AND (t.rolname LIKE 'lanzo_%' OR t.rolname IN ('cloud_admin', 'neon_superuser', 'neon_service'))
  AND r.oid <> t.oid
ORDER BY 1, 2;

ROLLBACK;
```

**Acceptance for these results**

- Require exactly three finished, non-rolled-back history entries with the listed checksums. Compare table names and column definitions to the migration SQL. Require the three enums and their ordered labels, 49 application indexes including 18 backing primary keys, all four declared partial predicates, and valid, ready indexes. Match 18 primary keys, 20 foreign keys and 23 validated CHECK constraints by name or expression, including composite parent/locale keys and both link rules.
- Require the eight enabled non-internal triggers on the expected tables, with matching event timing and helper routines. Require 13 routines, with the eight SECURITY DEFINER entry points using the reviewed `pg_catalog, public, pg_temp` search path. Verify the seven revision-writer owners and single purge-writer owner. Runtime can execute the seven application entry points and purge can execute only the scoped purge entry point among those eight. PUBLIC cannot execute those eight or `lanzo_assert_actor`. Only the two writer groups receive the explicit helper EXECUTE grant. The trigger-returning helpers are a separate PostgreSQL function class and are checked against the SQL file's actual grants.
- Compare the database and schema ACLs and all role paths against preflight. Check with `has_column_privilege` that runtime can edit the four link columns but cannot change `project_translation.published_revision_id`, `testimonial_translation.published_revision_id`, `project_revision.sealed_at` or `testimonial_revision.approval_revoked_at`. Verify with `has_table_privilege` that runtime cannot modify slug history or update/delete audit rows, and neither runtime nor purge can access migration history or create in the schema. Confirm both writer groups lost temporary schema CREATE, and PUBLIC still has no database CONNECT. These checks do not invoke mutating routines or seed staging.
- Behavioral tests for duplicate or cross-locale revisions, trigger enforcement, audit rollback and guarded publish/purge belong in the existing disposable PostgreSQL integration suite, using its loopback database and synthetic data. They are outside this read-only preflight. [Database integration suite](../tests/integration/database.test.mjs)

### Recovery boundary and remaining risks

The schema and access gates passed. The ownership-transfer proof and local SQL tests do not prove that the hosted native engine can apply all three files. The first hosted invocation must prove TLS and permissions through the pinned engine, PostgreSQL DDL and routine-owner transfers. Keep the staging environment isolated for that invocation.

On any nonzero exit, TLS or lock error, or ambiguous interruption, stop and preserve the sanitized Prisma and SQLSTATE diagnostics. Reconnect read-only to compare migration history, object counts, ownership and ACLs with the expected stage. Earlier migrations can remain committed if a later one fails. Each SQL file has its own transaction, but Prisma records its history separately. An interrupted or uncertain commit requires checking both the catalog and history before deciding whether a migration rolled back. Do not retry blindly, edit history or files, manually apply SQL or run a repair/resolve command under this preflight. Report the observed landed state and seek separate approval for any recovery. [Prisma failed migration recovery](https://www.prisma.io/docs/orm/prisma-migrate/workflows/patching-and-hotfixing)

No ownership, grants, roles, schemas, migration files, application objects or production configuration were changed. No Hyperdrive or Worker was created and nothing was deployed.

## Increment 3B · Prisma migration execution

**7 December 2026 · All three migrations applied and verified on Neon staging.**

At 12:20:09.477 CET, the final check confirmed the approved Frankfurt project `round-shadow-41388347`, branch `br-late-poetry-bgmus1oj` and database `lanzo_staging` (ID `141590`). Neon and PostgreSQL both reported `lanzo_staging_migrate` as owner. PostgreSQL 16.16 confirmed the session and current login, implicit database-owner membership, `CREATE` privileges, unchanged restricted role paths and database ACL, and an empty schema with no migration history or competing client. The direct connection negotiated certificate- and hostname-verified TLS 1.3 with channel-bound SCRAM. The three raw SHA-256 values matched the preflight table, and Prisma CLI 7.10.1 and its native Schema Engine matched the approved versions.

From the repository root, the protected runner invoked this command once at **12:20:09.529 CET (11:20:09.529 UTC)**. Only the child process received `LANZO_MIGRATION_DATABASE_URL`, constructed from the verified direct staging credential with `schema=public`, `sslmode=require`, `sslaccept=strict` and the provider's `channel_binding=require`. The runner kept Prisma's default migration locking and omitted inherited database and engine overrides.

```powershell
node .\node_modules\prisma\build\index.js migrate deploy --config .\prisma.config.ts
```

Prisma finished at **12:20:22.968 CET (11:20:22.968 UTC)** after **13.439 s**. It exited with code `0`, reported successful application of all three migrations and returned no Prisma error code or SQLSTATE.

| Order | Migration directory                     | History finished at (CET) | Applied steps | SHA-256 matches preflight | Rolled back |
| ----: | --------------------------------------- | ------------------------- | ------------: | ------------------------- | ----------- |
|     1 | `20261129180000_initial_content`        | 12:20:22.427747           |             1 | Yes                       | No          |
|     2 | `20261129181000_content_guards`         | 12:20:22.625134           |             1 | Yes                       | No          |
|     3 | `20261130180000_project_revision_links` | 12:20:22.845046           |             1 | Yes                       | No          |

### Read-only verification results

A fresh direct TLS and SCRAM session opened a `BEGIN READ ONLY` transaction. All catalog checks passed at **12:23:15.802 CET**, and the transaction ended with `ROLLBACK`.

| Check                     | Observed result                                                                                                                                                                                                                                                                                               |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Migration history         | Exactly three finished entries in the approved order with matching checksums and no rollback entries.                                                                                                                                                                                                         |
| Tables, columns and enums | 18 application tables, 128 columns and three enums. Column names, types, sizes, defaults and nullability matched the SQL, including all four project link fields. Enum labels and order matched. All 18 application tables had zero rows.                                                                     |
| Indexes and constraints   | All 49 application indexes were valid and ready. Their columns, uniqueness and four partial predicates matched the SQL. All 18 primary keys, 20 foreign keys and 23 CHECK constraints matched, including composite parent and locale keys and both HTTPS link checks.                                         |
| Triggers and routines     | Eight enabled triggers matched the expected events, timings and helper routines. The 13 routine signatures and bodies matched. The seven application `SECURITY DEFINER` routines are owned by `lanzo_revision_writer` and the purge routine by `lanzo_purge_writer`, with the approved search path.           |
| Routine permissions       | Runtime can execute the seven application entry points. Purge can execute only its designated entry point among the eight. `PUBLIC` lacks `EXECUTE` on those eight and `lanzo_assert_actor`. The two writer grants on `lanzo_assert_actor` and the four trigger helpers' default ACLs match the reviewed SQL. |
| Database and schema ACLs  | Database ownership, the database ACL and all 30 effective role paths matched preflight. `PUBLIC` still lacks `CONNECT`. The schema owner remains `pg_database_owner`. The four expected group `USAGE` grants were added on `public`, and neither writer retained temporary `CREATE`.                          |
| Restricted data access    | Runtime and purge kept `CONNECT` and lack database and schema `CREATE` and access to migration history. Runtime can update the four link fields and cannot update the checked publication and moderation fields, write slug history, or change or delete audit rows. Its audit `INSERT` grant remains intact. |

The catalog checks invoked no protected routines and added no fixture data. Hosted behavioral tests and any Hyperdrive, Worker or deployment activity remain outside this approval. The migration command was the only database write operation. No recovery, retry, production change or provisioning was performed.
