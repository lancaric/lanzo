# LANZO — Cloudflare hosting feasibility assessment

**Assessment date: 2 December 2026. Assessment only.**

Repository baseline: `353335d` (`Phase-6-COMPLETE`), plus the existing uncommitted first Phase 7 increment. This document evaluates the working tree, not an assumed deployment. Official provider documentation was checked on the assessment date. Account entitlements and limits must be reconfirmed before provisioning.

## 1. Executive summary

**Cloudflare Workers is a realistic adaptation target, but the current application is not ready to deploy there unchanged.** Express can be retained using Cloudflare's supported Node HTTP bridge. React SSR, the frontend, Three.js and the PostgreSQL data model can also remain. The substantial work concerns media processing/storage, request-scoped database connections, distributed abuse controls and a different production bootstrap. Cloudflare provides an Express tutorial and `httpServerHandler` in `cloudflare:node`. [Express support](https://developers.cloudflare.com/workers/tutorials/deploy-an-express-app/) · [HTTP bridge](https://developers.cloudflare.com/workers/runtime-apis/nodejs/http/)

**Recommend Option C, Cloudflare Tunnel + the existing home server, as the lowest-risk initial path**, conditional on the owner accepting its operational responsibilities and confirming suitable hardware, connectivity and backups. It preserves the native Node/Express/Sharp/PostgreSQL implementation. It can avoid a new hosting subscription, but electricity, hardware, domain renewal and recovery storage still have costs.

**For a fully managed cloud target, investigate Option A, Workers Free + Neon Free, first.** Approve only a bounded staging feasibility exercise initially. Passing CPU, media-security, database-role and transaction tests is a prerequisite to choosing it for production. A free-tier deployment can preserve security while accepting limited availability; a guarantee of uninterrupted service for €0 cannot be established from the present evidence.

**Option B, Pages + Functions, offers no meaningful compatibility advantage.** Functions have the Workers execution model. Static hosting alone cannot replace current database-driven SSR and immediate editorial publication. Workers already supports static assets with similar pricing. [Workers/Pages comparison](https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/)

### Important discrepancy in the request

The inspected repository does **not** contain a completed Phase 7 or a Resend integration. `docs/PHASE_7_REPORT.md` describes a first increment and outstanding owner decisions. The server calls `publicForms()` without delivery handlers, so both public submission endpoints return `503`. No Resend dependency, Resend configuration, newsletter tables, token workflows, webhook handler or campaign sending implementation was found. The email integration directory contains only a planning README.

This assessment includes Resend as the requested prospective service. It does not certify missing functionality as implemented or change the prior provider proposal. If completed Phase 7 code exists on another branch or checkout, reconcile it before estimating the final migration or deploying.

## 2. Current architecture and evidence

| Area            | Actual implementation                                                                                                                                                                                              | Hosting implication                                                                                                                                        |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Workspace       | pnpm `10.0.0`, `apps/web`, `apps/api`, `packages/shared`, shared configuration in `packages/config`                                                                                                                | Preserve workspace build order and lockfile. No monorepo conversion needed.                                                                                |
| Runtime         | Root `package.json` requires Node `>=22.19.0 <23`; `.node-version` is `22`. Development runs TypeScript using Node. Production executes emitted ESM.                                                               | Use a supported patched Node 22 satisfying the range for builds/home server. Workers is a separate runtime with Node compatibility, not a Node 22 process. |
| Server          | Express `5.3.0` resolved in the lockfile. `apps/api/src/server.ts` creates `node:http` server, reads process configuration, initializes services, attaches middleware and listens.                                 | Requires a Worker entry and lifecycle adapter. Native Node launch is already available.                                                                    |
| Rendering       | React `^19.3.1`, Vite `^8.4.0`. `web-runtime.ts` reads the built HTML file and dynamically imports the SSR entry via a filesystem URL.                                                                             | Bundle/import the template and SSR entry explicitly for Workers. Keep Vite/HMR development local.                                                          |
| SSR content     | `entry-server.tsx` uses `renderToString` and `renderToStaticMarkup`, inserts metadata and serialized page data. Client hydrates the result.                                                                        | Keep actual HTML content, localized status codes and metadata. No client-only replacement.                                                                 |
| Catalog         | `database/public-catalog.ts` reads published project/testimonial snapshots in a `RepeatableRead` transaction, including localized metadata/media and historical slug resolution.                                   | Each dynamic request can execute multiple SQL statements. Measure database demand and regional round trips, not just page views.                           |
| Hero            | `sections/hero/hero-artwork.tsx` outputs responsive poster images, then dynamically imports `three/hero-scene` after visibility checks. Handles reduced motion and failure/cleanup. Direct Three.js `0.187.0`.     | WebGL stays in the browser. Serve existing assets and preserve lazy loading, fallback, localized labels and themes.                                        |
| Database        | Prisma CLI/client/`adapter-pg` `7.10.1`, generated TypeScript client, PostgreSQL, lockfile `pg` `8.23.1`. `PrismaPg` currently has 3-second connection and 5-second statement timeouts.                            | PostgreSQL remains external to Workers. Test the pinned driver and timeout behavior through any pooler.                                                    |
| SQL protections | Three migration directories, `roles.sql`, restricted grants, composite FKs/checks/partial indexes, immutable sealed revisions and placements, guarded publication/revocation/purge, audits and optimistic versions | Generic ORM connectivity is insufficient. Provider must support the complete SQL privilege model unchanged.                                                |
| CMS media       | `database/media.ts` uses Sharp `0.35.6`, a private persistent directory outside the checkout, per-mode subdirectories and UUID WebP files                                                                          | Both native processing and disk storage need replacement or relocation for Workers/Pages.                                                                  |
| Image safety    | 8 MiB request limit, signature/type checks, 20-million-pixel decode limit, rejection of multiple pages, auto-orientation, bounded resizing, WebP re-encoding, metadata omitted by the output pipeline              | Preserve these controls and test malformed/adversarial images after adaptation.                                                                            |
| Authentication  | `openid-client` `6.9.1`, provider configuration optional. PKCE S256, state, nonce, issuer/audience/algorithm checks, required MFA `acr`, exact configured callback, allowlisted owner identity                     | Design is portable. Actual provider MFA mapping and deployed behavior still need verification.                                                             |
| Sessions        | PostgreSQL-backed hashed tokens, secure host-only cookies, idle/absolute expiry, rotation/revocation, disabled-account checks, CSRF token and exact Origin                                                         | Keep shared database authority and no-cache behavior. No need to substitute edge cookies for durable sessions.                                             |
| Abuse limits    | Maps in OIDC and public forms; process-local active upload count                                                                                                                                                   | Useful within one process, not global protection across isolates. Proxy client identity must be adapted on all hosted options.                             |
| Phase 7         | Separate validated contact/newsletter endpoints with injected test handlers only                                                                                                                                   | Complete delivery and consent workflows separately after owner decisions.                                                                                  |
| Deployment      | `infra/deployment`, Docker/nginx folders are planning placeholders; CI checks exist, no Wrangler configuration found                                                                                               | No existing Cloudflare deployment to validate or migrate in this assessment.                                                                               |

Primary code evidence: [server](../apps/api/src/server.ts), [web runtime](../apps/api/src/web-runtime.ts), [SSR](../apps/web/src/entry-server.tsx), [catalog](../apps/api/src/database/public-catalog.ts), [database client](../apps/api/src/database/client.ts), [media](../apps/api/src/database/media.ts), [OIDC](../apps/api/src/admin/oidc.ts), [sessions](../apps/api/src/admin/sessions.ts), [public forms](../apps/api/src/public-forms.ts), [database provisioning](../prisma/README.md).

### Production request lifecycle

1. Node loads `apps/api/dist/server.js --production` through `pnpm start`. Runtime mode is independent of the production build flag.
2. Security headers and site-access controls run first. Staging requires Basic Auth and sends private/noindex headers. Local mode restricts host access.
3. API routes handle health, configured admin/OIDC/CMS services and the currently unavailable public forms. Unknown API routes return genuine `404` responses.
4. Public media requests check current database publication/access state before reading private files. Admin previews require authentication.
5. Built assets are served by Express. Dynamic public pages load the catalog and render localized HTML. Sitemap uses current public content. SSR HTML and project media currently use `no-store`.
6. The browser hydrates React and progressively loads the Hero. Server errors return controlled failure responses.

The database client is currently constructed once and disconnected on server close. Admin routes close over that client. A Worker adaptation must change dependency provisioning without placing mutable per-request clients into shared global variables.

### Configuration inventory

Existing names, with no values inspected or disclosed:

- Runtime: `LANZO_HOST`, `API_PORT`, `LANZO_SITE_MODE`, `LANZO_STAGING_PASSWORD`.
- Database/media: `LANZO_LOCAL_DATABASE_URL`, `LANZO_STAGING_DATABASE_URL`, `LANZO_PUBLIC_DATABASE_URL`, `LANZO_MIGRATION_DATABASE_URL`, `LANZO_MEDIA_DIR`.
- Admin: `LANZO_ADMIN_ORIGIN`, `LANZO_OIDC_ISSUER`, `LANZO_OIDC_CLIENT_ID`, `LANZO_OIDC_CLIENT_SECRET`, `LANZO_OIDC_REQUIRED_ACR`, `LANZO_OIDC_ID_TOKEN_ALG`.

There are no implemented Resend environment variables. Future names such as `RESEND_API_KEY`, a webhook secret, sender address and staging recipient allowlist would be a **proposal**, not existing configuration. Cloudflare bindings would also be new. Never include these secrets in browser-exposed Vite variables.

### Existing verification commands

```text
pnpm install --frozen-lockfile
pnpm format:check
pnpm lint
pnpm typecheck
pnpm build
pnpm start
pnpm dev
pnpm test
pnpm test:database
node --test --test-concurrency=1 tests/integration/foundation.test.mjs tests/integration/database.test.mjs tests/integration/phase-6.test.mjs tests/integration/public-forms.test.mjs
```

`pnpm test` builds and runs the foundation suite; it is not the whole integration suite. CI additionally runs database, Phase 6 and public-form suites. Database/browser integration requires Docker PostgreSQL and Chromium. `pnpm db:generate` generates the client; `pnpm db:migrate` applies migrations using the separate migration URL. These commands are inventoried, not executed for this documentation-only assessment.

## 3. Workers compatibility matrix

Effort labels concern migration of existing functionality. Phase 7 completion is additional work.

| Component                    | Exact mismatch or uncertainty                                                                      | Supported approach / required work                                                                                                                                                                                                  | Effort and effect                                                                                                                                                                                                 |
| ---------------------------- | -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Express 5                    | Current bootstrap exposes a listening Node process, not a Worker handler                           | Keep routers/middleware. Extract app assembly and introduce a Worker entry using `httpServerHandler` or `handleAsNodeRequest`. Validate headers, cookies, errors, request streams and routing.                                      | Small-to-medium adaptation. No backend rewrite required. [HTTP support](https://developers.cloudflare.com/workers/runtime-apis/nodejs/http/)                                                                      |
| Node compatibility           | Uses `http`, `crypto`, `fs/promises`, `path`, `url`, `net.isIP`, `Buffer`, `process.env/argv/exit` | Crypto/Buffer and several Node APIs have supported implementations. Replace CLI mode/listener/error-exit assumptions with explicit runtime configuration. Pin a tested compatibility date.                                          | Small configuration/entry changes plus tests. Supported imports do not prove package behavior. [Node APIs](https://developers.cloudflare.com/workers/runtime-apis/nodejs/)                                        |
| Filesystem                   | Current sibling-directory lookup and absolute media directory assume a host filesystem             | Worker VFS has read-only bundle files and request-local temporary storage. Import the HTML template and bundle the SSR entry. Replace uploaded-file storage with private object storage.                                            | Small SSR adaptation; significant media adaptation. `/tmp` cannot preserve CMS uploads. [Worker filesystem](https://developers.cloudflare.com/workers/runtime-apis/nodejs/fs/)                                    |
| Vite/React SSR               | Default production output leaves Node imports/external packages and runtime dynamic file loading   | Create a Worker-targeted server bundle, statically include template/SSR modules, resolve workspace packages, exclude Vite dev server and native media imports. Retain `renderToString` initially.                                   | Medium. Measure actual bundle, startup and request CPU. Streaming is optional, not a required rewrite.                                                                                                            |
| Prisma 7                     | App owns a long-lived client; generated bundle/runtime and pg sockets need Worker testing          | Prisma's versioned v7 guide supports `adapter-pg` on Workers. Use a request-scoped client and bounded cleanup, with Hyperdrive or a provider pooler. Retain generated model and SQL migrations.                                     | Medium integration. Must preserve interactive transactions and errors. [Prisma v7 guide](https://www.prisma.io/docs/orm/v7/prisma-client/deployment/edge/deploy-to-cloudflare)                                    |
| PostgreSQL                   | Workers does not host this PostgreSQL server                                                       | External PostgreSQL over verified TLS. Candidate path is pg/PrismaPg → cache-disabled Hyperdrive → Neon direct endpoint. Avoid layering two poolers without evidence. Direct provider pooling is an alternative.                    | Configuration plus connection lifecycle changes. Database role proof is mandatory.                                                                                                                                |
| Migrations                   | CLI and privileged role bootstrap are operational jobs, not HTTP work                              | Run existing SQL/bootstrap and `prisma migrate deploy` from protected Node CI/operator environment using a direct/session connection. Keep migration/purge credentials out of Workers.                                              | Configuration. Retains triggers, grants and routines.                                                                                                                                                             |
| Sharp                        | Current native libvips/Node addon cannot be bundled as an ordinary Worker module                   | Evaluate Cloudflare Images binding plus private R2, preserving all validation guarantees. Alternatively keep processing on a secured Node service. Sharp's Wasm build requires multithreaded Wasm; it is not a proven drop-in here. | Significant. Upload safety and output parity are release gates. [Sharp requirements](https://sharp.pixelplumbing.com/install/) · [Images binding](https://developers.cloudflare.com/images/optimization/binding/) |
| Persistent media             | Disk writes/permissions/atomic file creation cannot map directly to VFS                            | Private per-environment R2 bucket, UUID object keys, guarded retrieval and compensating deletion on failed DB write. Verify no overwrite of referenced objects and orphan cleanup.                                                  | Significant storage work. A public bucket would bypass revocation and preview protection.                                                                                                                         |
| OIDC/session/CSRF            | Fetch/crypto logic is portable; proxy headers and cold discovery behavior differ                   | Preserve exact HTTPS origin/callback, validated identity and MFA assurance. Keep session/attempt state in PostgreSQL. Re-test duplicate callback and revocation across isolates.                                                    | Small-to-medium. Provider-specific configuration still outstanding.                                                                                                                                               |
| Rate limits/upload semaphore | Memory maps and counters reset and multiply across isolates                                        | Durable shared counters for authoritative budgets, plus optional edge filtering. PostgreSQL atomic counters or separately approved Durable Objects are candidates.                                                                  | Medium and requires reviewed design. Global counters must not silently become approximate local limits.                                                                                                           |
| Resend                       | No SDK/adapter exists locally to test                                                              | Official Workers SDK example exists; HTTPS API is also possible. Implement timeouts, idempotency, durable retries and signed webhooks during Phase 7.                                                                               | Integration work, not migration of completed code. [Resend on Workers](https://resend.com/docs/send-with-cloudflare-workers)                                                                                      |
| Three.js/static assets       | Browser scene has no server GPU requirement                                                        | Publish existing client assets. Preserve URLs, MIME types, responsive posters, hydration and lazy chunk loading.                                                                                                                    | Configuration only. No redesign or scene replacement.                                                                                                                                                             |

Current Cloudflare documentation enables Node compatibility by default for dates from `2026-08-04`; earlier dates need the flags documented for that runtime. Choose and test one pinned date rather than copying an old tutorial configuration. The current Hyperdrive Prisma example has moved to Prisma 8 APIs; use the **versioned Prisma 7 documentation** for LANZO. No dependency upgrade is implied. [Compatibility dates](https://developers.cloudflare.com/workers/runtime-apis/nodejs/) · [Current Hyperdrive example](https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/postgres-drivers-and-libraries/prisma-orm/)

### Database pooling and consistency

Hyperdrive uses transaction pooling. Existing `Serializable` writes and `RepeatableRead` catalog reads must retain one connection for each transaction. Validate isolation, retry handling, row locks, prepared statements, statement timeouts and `SECURITY DEFINER` routine execution through the exact adapter. Session settings must not be assumed to survive between transactions. [Pooling semantics](https://developers.cloudflare.com/hyperdrive/concepts/connection-pooling/)

**Disable Hyperdrive query caching for the initial LANZO integration.** Its default eligible-read cache lasts 60 seconds and writes do not invalidate it. Stale publication, restricted media or revoked testimonial reads would undermine existing behavior. Keep the current database checks and `no-store` responses. Any future public-content cache requires its own approved invalidation design. [Caching behavior](https://developers.cloudflare.com/hyperdrive/get-started/)

### Media replacement feasibility

Cloudflare's Images binding accepts raw image bytes, so it can process authenticated uploads without publishing originals. A proposed pipeline validates type/size, inspects dimensions/frame count, transforms to bounded WebP, validates the result, writes a private object, then commits the audited media record. A failed transform must reject the upload; serving the original is not an acceptable fallback. [Binding capabilities](https://developers.cloudflare.com/images/optimization/binding/)

This remains unproven for LANZO's exact checks, especially multiple-frame rejection, decode limits, orientation and metadata removal. If equivalent enforcement cannot be demonstrated, retain the existing Node processor. Client-side checks alone do not preserve the security boundary. Do not select an untested Wasm codec or disable uploads to claim migration completion.

### Asset routing and SSR

Only intended frontend assets belong in the static asset directory. Never upload server bundles, Prisma output, source environments, backups or private uploads there. The current `dist/client/index.html` is an SSR template, so returning it directly would bypass meaningful rendering. Configure HTML requests for the Worker, avoid an SPA fallback, and keep localized `404`, historical-slug redirects, sitemap and robots under application control.

Production `/assets/*` and approved `/media/*` can use static delivery. Staging must run its access gate before assets, including alternate preview hostnames. Worker-first paths consume invocation quota even for assets and must fail closed on exhaustion. [Asset routing and billing](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/)

## 4. Hosting options comparison

| Dimension            | A — Workers + external PostgreSQL                                                              | B — Pages + Functions + external PostgreSQL                                     | C — Cloudflare + home server + local PostgreSQL                                                                   |
| -------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| App service bill     | €0 within Free limits                                                                          | €0 within Free limits                                                           | €0 Cloudflare subscription within included service limits; host costs remain                                      |
| Runtime fit          | Express adapter feasible; media/storage/lifecycle need changes                                 | Same runtime obstacles plus Pages routing adapter                               | Native Node/Express/Sharp behavior retained                                                                       |
| SSR                  | Retained with adapted entry and assets                                                         | Requires Functions; static frontend alone insufficient                          | Current SSR runs as built                                                                                         |
| Performance          | Excellent static delivery; uncached SSR depends on DB region, query count and CPU              | Similar dynamic behavior to Workers                                             | CDN assets fast; SSR depends on home upload link, machine and visitor distance                                    |
| Reliability          | Managed edge; free quota errors, database suspends/exhaustion and external dependencies remain | Same backend limits; static assets may remain available during dynamic failure  | Power, ISP, disk and operator response are failure points; Tunnel does not add origin HA                          |
| Security             | Strong model possible with shared state, private objects and least privilege                   | Equivalent controls needed; preview URLs and static fallback add routing checks | Existing controls retained; secure host, patching, closed inbound ports, backup access and trusted ingress needed |
| Maintenance          | Less host administration, more platform bindings and service coordination                      | Similar plus Pages-specific structure                                           | Highest operational ownership; lowest application migration work                                                  |
| Scalability          | Edge scales automatically; DB/quotas/concurrency still cap it                                  | Similar                                                                         | Bounded by home hardware/uplink; multi-instance operation adds coordination                                       |
| Migration complexity | Significant adapters; no full rewrite                                                          | Significant; no compensating advantage for LANZO                                | Mostly deployment configuration plus proxy/rate-limit hardening                                                   |
| Overall rank         | 2; preferred cloud feasibility candidate                                                       | 3                                                                               | 1 for preserving the present application                                                                          |

### Relevant free limits

Workers Free currently lists 100,000 dynamic requests/day, 10 ms CPU/request, 128 MB isolate memory, 50 subrequests/request and six simultaneous outgoing connections/request. Startup limit is one second. The current published script-size limit is 64 MiB. Static assets allow 20,000 files, each up to 25 MiB. These are current limits, not older 3 MiB bundle guidance. Network wait does not count as CPU, while rendering, validation, serialization and cryptography do. [Workers limits](https://developers.cloudflare.com/workers/platform/limits/)

Cloudflare describes heavier SSR/authentication workloads as typically using 10–20 ms CPU. That is a warning to **measure LANZO**, not a LANZO benchmark. Low traffic alone does not solve a per-request CPU overrun. Exceeding capacity must produce an honest failure, not bypass authentication, return draft data or silently downgrade SSR.

Hyperdrive Free allows 100,000 database statements/day, including modifications. This is separate from the Worker request allowance. Staging and production consumption must be budgeted together wherever account quotas are shared. [Hyperdrive pricing](https://developers.cloudflare.com/hyperdrive/platform/pricing/)

Pages Free allows 500 builds/month, one concurrent build, 20-minute build timeout and 20,000 files. Functions count against Workers quotas. Workers Builds currently includes 3,000 build minutes/month, one concurrent build and a 20-minute timeout. Existing Docker/browser CI should remain in GitHub rather than assuming these build environments replace it. [Pages limits](https://developers.cloudflare.com/pages/platform/limits/) · [Functions pricing](https://developers.cloudflare.com/pages/functions/pricing/) · [Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/)

Cloudflare Tunnel uses outbound connections from `cloudflared` and does not require a publicly reachable origin address. Use named tunnels and exact hostname routing for staging/production. Current account allowance includes 1,000 tunnels at no cost; this portfolio needs only a small fraction. Tunnel is connectivity, not application hosting or a database backup. [Tunnel architecture](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/) · [Included capacity](https://developers.cloudflare.com/tunnel/features/tunnels-for-platforms/)

## 5. Free PostgreSQL candidates

All candidates below speak PostgreSQL and are plausible PrismaPg targets. None has passed LANZO's migration/privilege suite in this assessment. Preserve PostgreSQL rather than substituting D1/SQLite, whose role and guarded routine model differs materially.

| Provider                  | Storage / compute / connections                                                                                                                                                                                                                              | Idle behavior and recovery                                                                                                                                         | LANZO suitability                                                                                                                                                                              |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Neon Free**             | 1 GB/project, 100 CU-hours/project/month, compute up to 2 CU, 5 GB public transfer/project/month. 100 projects advertised. At 0.25 CU, 112 direct connections include seven reserved; pooler accepts up to 10,000 clients, not concurrent executing queries. | Scale-to-zero after five idle minutes. Short restore history up to six hours or 1 GB of changes and one snapshot. Maintain independent logical exports.            | Best external candidate for two isolated environments and intermittent traffic. Cold wake-up and monthly compute exhaustion need acceptance. No free availability SLA established.             |
| **Supabase Free**         | Two active projects, 500 MB DB/project, shared CPU and up to 0.5 GB RAM, 5 GB egress. Nano connection defaults are 60 direct / 200 pooler clients.                                                                                                           | Low-activity projects can pause after seven days. Free does not include user-accessible automatic backups/PITR; export regularly. Rehearse manual restore/unpause. | Good development/staging candidate; a quiet public portfolio may pause. Extra platform services are unnecessary for LANZO. Disable unneeded Data API exposure rather than exposing CMS tables. |
| **Aiven PostgreSQL Free** | Single node, one CPU, 1 GB RAM, 1 GB storage, 20 connections; no built-in pooling. One free PostgreSQL service per organization.                                                                                                                             | May power off inactive services. Includes backups, but verify usable restore procedure/retention on the actual Free service. No HA or free SLA.                    | Credible alternative for a tiny workload, but connection cap and one-service limit complicate two isolated managed environments. Free pricing page does not offer region choice.               |

Sources for Neon quotas/recovery: [current pricing](https://neon.com/pricing). Sources for connections: [pooling and direct limits](https://neon.com/docs/connect/connection-pooling). Neon search results and old posts still contain 0.5 GB or 50 CU-hours; the table uses the current pricing page.

Sources for Supabase: [pricing](https://supabase.com/pricing), [compute/connection limits](https://supabase.com/docs/guides/platform/compute-and-disk), [pausing](https://supabase.com/docs/guides/platform/free-project-pausing), [backup guidance](https://supabase.com/docs/guides/platform/backups).

Sources for Aiven: [Free tier specification](https://aiven.io/docs/products/postgresql/concepts/pg-free-tier), [current pricing](https://aiven.io/pricing/postgresql), [connection limits](https://aiven.io/docs/products/postgresql/reference/pg-connection-limits).

**Exclude Render Free PostgreSQL for ongoing production.** Its database expires after 30 days, has 1 GB storage and lacks managed backups/pooling. It is a trial/development option, not indefinite free LANZO storage. [Render Free limitations](https://render.com/docs/free)

### Production acceptance criteria

Neon Free is reasonably plausible for a small non-critical public portfolio only if the owner accepts quota downtime and cold starts, and independent backups work. At a hypothetical continuously active 0.25 CU, a 30-day month consumes `0.25 × 720 = 180 CU-hours`, beyond the advertised 100. Conversely, 100 CU-hours permits 400 hours at that size. Bots, monitoring, repeated catalog/media checks and polling can keep compute active. These are arithmetic scenarios, not measured LANZO usage.

Do not treat Supabase's inactive-project pause as Neon-style transparent cold-start behavior. Aiven's inactivity shutdown is also operationally different from automatic scale-to-zero. None of these Free plans establishes the availability of a paid HA production database.

### Roles, migrations and exports

1. Provision clean separate provider projects for staging and production. Keep development in disposable/local PostgreSQL. Do not branch production subscriber/admin data into staging.
2. Prove `CREATE ROLE`, memberships, routine ownership transfers, `SECURITY DEFINER`, triggers, grants and restricted purge using the actual provider operator role. The LANZO migration harness already exercises a non-superuser migration login, which is promising but does not prove provider acceptance.
3. For Neon, create runtime roles through SQL with explicit LANZO grants. Console/API-created roles normally inherit powerful `neon_superuser` membership. They must not be reused as application credentials. [Neon role behavior](https://neon.com/docs/manage/roles)
4. For Supabase, retain LANZO's explicit privileges and inspect default grants/Data API exposure. Do not copy broad tutorial `BYPASSRLS` or owner permissions into the runtime account. Its Prisma guide demonstrates connectivity, not LANZO's security design. [Supabase Prisma guide](https://supabase.com/docs/guides/database/prisma)
5. Run migration and backup operations against an appropriate direct/session endpoint. Preserve routines, ownership and grants in the recovery procedure. Managed services may require recreating roles separately rather than restoring unrestricted cluster globals.
6. Export with `pg_dump`; restore into a clean isolated target with `pg_restore`, then verify application access and inability to edit sealed rows or invoke purge. Encrypt exports and back up media separately. A database export does not contain image objects.

If any provider cannot preserve the approved privilege design, stop and request a different provider or approved design change. Never grant the runtime migration privileges as a shortcut.

## 6. Environment separation

| Concern     | Local                                                               | Staging                                                                  | Production                                       |
| ----------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------ |
| Origin      | Loopback localhost; HTTPS test proxy where secure auth is exercised | `https://staging.lanzo.sk`                                               | `https://lanzo.sk`                               |
| Site mode   | `local`                                                             | `staging`                                                                | `public`                                         |
| Database    | Local/disposable PostgreSQL with fixtures                           | Separate provider project/database and independent logins                | Separate project/database and independent logins |
| Media       | Existing private local directory                                    | Separate private bucket or volume                                        | Separate private bucket or volume                |
| Email       | Mock transport, no live key by default                              | Distinct send-scoped key and explicitly designated single test recipient | Production key and approved recipients/consent   |
| OIDC        | Test issuer/harness                                                 | Separate client and exact staging callback                               | Separate client and exact production callback    |
| Deployments | Developer build                                                     | Separate Worker/Pages project or Node service                            | Owner-approved release of tested artifact        |
| Logs        | Synthetic data                                                      | Separate stream, redacted request metadata                               | Separate stream, reviewed retention/access       |

The current configuration rejects duplicate database host/port/database targets when multiple mode URLs are supplied. It cannot detect every provider alias or prevent mistakes when only one URL is present. Add deployment checks for actual project/database identities before migration or sending. A different schema in the same production database is not the recommended separation for destructive tests.

Worker secrets and bindings must be supplied separately for each environment. Keep only the active environment's runtime credentials in a deployment. GitHub protected environments should hold deployment/migration credentials separately; forked pull requests must never receive them. Default `workers.dev`, preview URLs and Pages previews must be disabled or carry equivalent staging protection. DNS names alone do not establish isolation.

### Staging email must fail closed

These are required future controls; none is claimed to exist in the current adapter-free Phase 7 increment:

- Enforce the designated recipient inside the final server-side email adapter for **every** mail type, retry, batch, scheduled job and manual resend. Reject any other recipient, including CC/BCC. Do not rely on the frontend or operator memory.
- No production subscriber import or production audience identifiers in staging. Disable provider broadcast access unless a separate test audience and destination restriction are proven.
- Require a staging key and nonempty test-recipient configuration before enabling delivery. A missing/mismatched environment configuration must prevent sending.
- Separate webhook signing secrets and reject events for unrelated environment resources. Verify fail-closed behavior with deliberately mismatched secrets/recipient inputs.
- Test application mail with a fake transport first, then Resend's test mechanisms, then an explicitly authorized send to the designated inbox. Sandbox acceptance does not prove real inbox delivery.

Production sends remain disabled until approved sender/domain, DNS authentication, consent wording, retention, unsubscribe and provider terms are in place. Resend selection in this assessment does not authorize real sends or DNS changes.

## 7. Security and reliability assessment

| Control             | Required preservation/adaptation                                                                                                                                                                                                                                                                                                                                                                  |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| OIDC and MFA        | Preserve PKCE S256, single-use state/nonce/browser-bound attempt, signature/issuer/audience validation and exact required `acr`. Select an IdP that issues the needed MFA assurance. Cloudflare account MFA/Access alone does not satisfy application OIDC checks.                                                                                                                                |
| Sessions            | Retain hash-only tokens, `__Host-` Secure/HttpOnly/SameSite cookies, DB expiry/revocation and disabled-owner checks. No stale cache for authentication. Test revoke on one instance then access on another.                                                                                                                                                                                       |
| CSRF                | Preserve exact configured Origin and session-derived token for admin mutations. Keep public form Origin checks. Do not derive trusted origins from arbitrary Host/forwarded headers.                                                                                                                                                                                                              |
| Trusted proxy       | Current Express does not enable `trust proxy`. Behind Tunnel, default clients may collapse into one peer address; under the HTTP bridge, socket identity may be synthetic. Normalize client identity only at a trusted ingress and test spoofed headers. Avoid blanket `trust proxy = true`.                                                                                                      |
| Rate limits         | Move OIDC/form limits and relevant upload concurrency budgets into a reviewed shared mechanism before multiple isolates/instances. Cloudflare's rate-limit binding is location-local and eventually consistent, so it is supplementary rather than a strict global email budget. [Binding semantics](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)                 |
| Signed webhooks     | Preserve exact raw body before JSON parsing, verify provider signature/timestamp, deduplicate event IDs durably and handle retry/out-of-order events. A separate exact staging callback route can use signature authentication without removing Basic Auth from the rest of staging. This route does not yet exist. [Resend verification](https://resend.com/changelog/managing-webhooks-via-api) |
| Confirmation tokens | Future implementation must use unpredictable tokens with stored digests, expiry and atomic consumption. GET displays a page; explicit POST confirms. Avoid token-bearing access logs, cache entries, analytics and referrer leakage.                                                                                                                                                              |
| Unsubscribe         | Future durable suppression must survive re-subscription history, retries and provider webhook delays. Stop campaign sends using current authoritative state. A restored older database must not resurrect unsubscribed recipients; reconcile suppression before resuming mail.                                                                                                                    |
| Database            | Keep least-privilege app credentials, separate migration/purge credentials, TLS certificate validation and unchanged guards. DB failure must fail closed for session/media/publication checks.                                                                                                                                                                                                    |
| Media/privacy       | Private object storage, authenticated preview route, current-publication lookup for public image access, no permanent public object URL. Test asset restriction/unpublish/approval revocation immediately after a previously successful read.                                                                                                                                                     |
| CDN cache           | Preserve no-store for admin, previews, tokens, dynamic public media and initial SSR. Never use a blanket cache-everything rule. Do not allow origin failure to expose cached private pages.                                                                                                                                                                                                       |
| Secrets             | Server-only secrets/bindings, scoped deployment API tokens, independent environments, rotation procedures. Avoid build logs and artifacts containing connection strings or keys.                                                                                                                                                                                                                  |
| Background work     | A Worker may stop after response completion; `waitUntil` is bounded, not a durable delivery queue. Future email retries/cleanup need durable job state and a scheduler. On a home server, a managed service/timer must survive restarts.                                                                                                                                                          |
| Observability       | Record status, timing, quota/error counts and sanitized request identifiers. Redact OIDC codes, token URLs, cookies, email addresses and form bodies at application, proxy, provider and tracing layers. Provider request-event logs require explicit review too.                                                                                                                                 |

### Backup and disaster recovery

Proposed minimum for owner review is a daily encrypted logical database export plus media backup, with extra snapshots before migrations. This implies up to 24 hours of data loss unless a stronger backup mechanism is chosen. Retention and target recovery time require owner approval. A free provider's short restore window is supplementary, not the sole recovery plan.

Store an independent off-host copy with separately protected credentials. Include role/grant recreation, SQL functions/triggers, publication pointers, slug history, audit history, media manifests and future consent/suppression records. Backups must not expose the database through a public bucket. Rehearse a clean restore and corruption/missing-media scenario. Verify the app role remains restricted after recovery.

A home server needs service restart supervision, disk monitoring, security updates, limited process permissions, isolated PostgreSQL networking and a power/ISP recovery plan. Do not expose port 5432 or the Node origin directly to the Internet. Tunnel connectors on the same host do not protect against that host failing. A separate backup disk in the same building is useful but does not address site loss.

## 8. Monthly cost analysis

### Cost categories

There is no defensible promise that all third-party infrastructure will remain free forever. Distinguish software with no license fee, currently included platform services, quota-limited free tiers, and unavoidable owner costs.

Cloudflare DNS is available on all plans and Universal SSL includes certificates for the apex and first-level subdomains on a full zone setup. Domain registration/renewal remains separate. No registrar transfer or paid certificate feature is required by this proposal. [DNS availability](https://developers.cloudflare.com/dns/) · [Universal SSL](https://developers.cloudflare.com/ssl/edge-certificates/universal-ssl/)

| Component                    | A — Workers                                                                                        | B — Pages                         | C — home server                                                               |
| ---------------------------- | -------------------------------------------------------------------------------------------------- | --------------------------------- | ----------------------------------------------------------------------------- |
| Application                  | €0 within Workers Free                                                                             | €0 static/Functions within quotas | No new hosting subscription on existing hardware                              |
| Database                     | €0 Neon Free candidate                                                                             | €0 Neon Free candidate            | PostgreSQL has no service subscription; compute/disk cost is part of the host |
| DNS/TLS/Tunnel               | Cloudflare Free plan configuration, no paid add-ons proposed                                       | Same                              | Cloudflare Free + included Tunnel capacity                                    |
| Registered `lanzo.sk` domain | Existing registrar renewal divided by 12, amount unknown                                           | Same                              | Same                                                                          |
| Transactional email          | €0 Resend Free within quotas, once approved/integrated                                             | Same                              | Same                                                                          |
| Immutable build assets       | Included static asset hosting                                                                      | Included static asset hosting     | Existing disk + CDN under applicable plan terms                               |
| CMS object storage           | R2 Standard free allowance, billing risk beyond it                                                 | Same                              | Existing private disk, capacity/replacement cost                              |
| Image transformation         | Images Free candidate within quota, pending parity proof                                           | Same adaptation or Node service   | Existing Sharp on host                                                        |
| Backups                      | €0 additional service bill only if suitable existing independent storage suffices                  | Same                              | Same; local-only copy is insufficient                                         |
| CI                           | Existing GitHub included allowance or qualifying public-repo runner usage; monitor storage/compute | Same                              | Same; protected artifact deployment to host                                   |
| OIDC/MFA                     | Provider not selected; a suitable free entitlement is unverified                                   | Same                              | Same                                                                          |
| Monitoring                   | Included metrics/logging and existing operator checks; retention/export may add cost               | Same                              | Existing host tooling plus external availability checks to choose             |
| Energy / connectivity        | Owner's ordinary development costs; no home origin needed                                          | Same                              | Incremental power, ISP constraints, UPS/disk replacement and maintenance      |

**A/B target:** €0/month in additional application/database/mail service charges within allowances, plus domain renewal and any unresolved identity/backup costs. This target is conditional on complete media/security compatibility and measured load. It is not a quote for a fully operational guaranteed-free system.

**C target:** €0/month in new hosting subscriptions if the server, connection and independent backup storage already exist. Full operating cost is `domain renewal/12 + incremental watts × 24 × days/1000 × electricity tariff + any extra storage/connectivity costs`. For illustration only, 20 W over 30 days is 14.4 kWh; at a hypothetical €0.25/kWh it is €3.60/month. Owner measurements and tariff replace these assumptions.

### Quotas and cost risks

- **Resend:** current Free transactional allowance is 3,000 emails/month and 100/day, with three domains. Count confirmations, contact notifications, retries that become new sends and any per-recipient newsletter sends. Broadcasts use separate contact-based pricing; confirm the selected entitlement before campaign design. API-sent newsletters need visible unsubscribe and List-Unsubscribe headers. Leave tracking off unless separately approved. [Resend pricing and sending distinctions](https://resend.com/pricing)
- **R2 Standard:** 10 GB-month storage, one million Class A and ten million Class B operations/month are included; egress is free. Beyond the allowance, published rates include $0.015/GB-month, $4.50/million Class A and $0.36/million Class B. This is metered storage, not a guaranteed hard €0 cap. Obtain approval before billing activation; use application bounds/monitoring and verify available spending controls. [R2 pricing](https://developers.cloudflare.com/r2/pricing/)
- **Images:** Free offers 5,000 unique transformations/month. Additional new transformations fail on the Free plan. Hosted Cloudflare Images storage/delivery is paid, so it is not proposed. Private R2 plus transformation binding is the candidate. [Images pricing](https://developers.cloudflare.com/images/pricing/)
- **CI:** GitHub currently expresses Free included compute as $12/month with 500 MB artifact storage; standard public-repository runners remain free. Actual repository visibility/account entitlement is unverified. Keep retention small and disable unapproved overages. [GitHub billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions)
- **Future upgrades:** Workers Paid starts at $5/month; paid database, email, identity or backup plans would break the target. They require a new decision rather than silent activation. USD figures remain USD; no exchange-rate or tax assumption is used. [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/)

For a capacity rehearsal, model both normal load and bot bursts. A hypothetical 1,000 dynamic requests/day may fit request quotas while failing CPU limits. If each page triggers ten database statements, that is 10,000 statements/day before media, admin and monitoring requests. Actual statement count, transfer, compute duty cycle and image operations must be measured from LANZO.

## 9. Migration effort and recommended architecture

Estimates are engineering judgment for one developer familiar with LANZO, including targeted regression work. They exclude owner wait time, provider account approval, content work and completion of Phase 7.

| Change class              | C — home server                                                                        | A — Workers                                                                                  | B — Pages                                                                              |
| ------------------------- | -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| No functional changes     | Frontend, SSR renderer, Hero, CMS model/SQL and native image processor                 | Frontend/Hero, core routers/services and PostgreSQL model                                    | Frontend/Hero and core services/model                                                  |
| Configuration             | Host service, TLS ingress/Tunnel, secrets, separate databases/media, backup scheduling | Worker/build/assets/bindings/secrets, external DB and migration job                          | Pages build/Functions routing, bindings, DB and migration job                          |
| Small code adaptations    | Trusted proxy/client identity and any required durable abuse budgets                   | Express bootstrap, static SSR imports, request-scoped service access                         | Similar plus Pages handler integration                                                 |
| Significant changes       | Operational recovery automation where missing                                          | Private object media pipeline, processor replacement, distributed counters/lifecycle         | Same media and distributed issues; SSG would add publication/invalidation architecture |
| Full rewrite / unsuitable | No rewrite                                                                             | No rewrite necessary. Unchanged drop-in deployment is unsuitable.                            | Static-only deployment is unsuitable for approved behavior.                            |
| Indicative effort         | 2–5 working days plus recovery rehearsal                                               | 2–3-day feasibility spike, then roughly 7–15 working days total if image/security gates pass | Roughly 8–16 working days with no clear benefit over A                                 |

### Recommended initial deployment shape

```text
Browser
  -> Cloudflare DNS / HTTPS proxy
  -> named Tunnel
  -> isolated LANZO Node service (Express + Vite SSR + Sharp)
       -> private local PostgreSQL
       -> private persistent media volume
       -> approved Resend HTTPS delivery, when Phase 7 is complete

Separate staging service + database + media + OIDC client + email restrictions
Independent encrypted database/media backups and tested restore procedure
```

Choose C only after verifying the home host. It is the simplest architecture that matches the actual application's requirements. It is not automatically more available than managed hosting. If continuous home operation is unsuitable, choose the A feasibility exercise instead.

### Cloud-only candidate after proof

```text
Cloudflare Worker + static assets
  -> Express HTTP bridge + existing React SSR
  -> Prisma 7 / pg -> cache-disabled Hyperdrive -> Neon PostgreSQL
  -> private R2 + equivalent validated image transformation pipeline
  -> approved Resend API and signed webhooks
  -> shared abuse budgets and durable delivery/cleanup scheduling
```

Use separate staging and production resources. Keep migration/purge tools outside the runtime. If the media or CPU gate fails, retain Node hosting rather than weakening checks or removing CMS features. A hybrid Node image service is possible but adds dependence on another host, so compare it against simply keeping the whole application on C.

## 10. Implementation roadmap and release gates

**These are proposed future steps, not authorization to execute them.**

1. **Reconcile the source baseline.** Confirm whether another branch contains completed Phase 7/Resend work. Retain all current changes. Record the approved release commit and resolved dependency versions.
2. **Choose the hosting proof.** Owner selects C readiness assessment or a bounded A staging spike. Confirm budget interpretation, home availability, database region, OIDC provider/MFA and backup requirements.
3. **Prove the database first.** On an explicitly disposable target, run role bootstrap/migrations and constraint/privilege tests using separate operator, app and purge roles. Exercise sealing, placement immutability, atomic publishing/audit failure, rollback, stale edits, slug history and session revocation. Reject an incompatible provider without altering the approved model.
4. **For A, prove bundling and runtime.** Add only after approval an isolated Worker entry, pinned compatibility date and app dependency boundaries. Bundle pinned Prisma 7, SSR and template, exclude Sharp from the Worker graph, and verify cookies/status/errors and database cleanup. No forced framework or ORM upgrade.
5. **Prove media parity.** Test malformed signatures, oversized/decompression-heavy images, multi-frame inputs, orientation, metadata, output bounds, collision behavior, orphan cleanup and private reads. Compare approved gallery/outcome rendering. Ensure restricted/unpublished assets stop resolving immediately.
6. **Prove limits and concurrency.** Measure deployed Worker CPU separately from wall-clock TTFB, cold/warm requests, both locales, homepage/detail/404, auth callback, CMS publish and maximum supported upload. Record p50/p95/p99/max CPU, memory, startup, compressed bundle size, statement count, DB latency and connection cleanup. Test parallel requests and aborts. Require headroom under Free limits; do not infer it from Node timings.
7. **Finish Phase 7 through its own approval gates.** Configure approved provider, sender, test recipient, consent and retention; implement missing delivery/tokens/suppression/retries/webhooks. Validate staging isolation and no cross-environment sending. Do not advertise missing flows as operational.
8. **Set up protected CI/CD.** Build from the workspace root with pinned Node/pnpm and frozen lockfile. Existing CI must pass before staging deploy. Run migrations once in a protected serial deployment job using separate credentials. Promote the tested artifact after review. GitHub integration can trigger builds, but branch pushes must not bypass tests or deploy untrusted code with production secrets.
9. **Test actual ingress.** Verify TLS, exact hosts/callbacks, forwarded-header spoofing, secure cookies, staging Basic Auth, alternate-host protection, noindex, and webhook signature routing. Check direct URLs with JavaScript off, localized canonical/hreflang, sitemap/robots, real 404s and old slugs.
10. **Rehearse operations.** Restore database and media into an isolated recovery environment; verify grants and publish/rollback behavior. Exercise database downtime/quota exhaustion, provider failure, host restart and suppression reconciliation. Alerts and recovery ownership must be assigned.
11. **Request deployment approval.** Present runtime measurements, known free-tier limits, provider costs/terms, restore evidence and exact DNS changes. Preserve existing DNS/email records. Production enablement and later phase work remain separate owner decisions.

For a future implementation release, run formatting, lint, typecheck, production build and **all four** existing integration suites, plus new Worker/ingress/media/email tests. Preserve the desktop/mobile, SK/EN, Light/Dark/System, reduced-motion and WebGL-fallback verification baseline. Application release rollback and editorial revision rollback are different operations; neither automatically reverses a database migration. Keep schema changes backward-compatible and rehearse rollback explicitly.

## 11. Owner decisions required

1. **Source of truth:** Is the inspected first-increment Phase 7 checkout current, or is completed Phase 7/Resend work available elsewhere?
2. **Hosting direction:** Approve C readiness planning or the limited A feasibility spike. No deployment is approved by this assessment.
3. **€0 definition and reliability:** Does the target exclude existing domain/hardware/electricity? Are quota-related outages acceptable, and what recovery time/data-loss tolerance is required? Is metered R2 acceptable subject to explicit safeguards?
4. **Home-server facts if considering C:** OS, spare memory/CPU/storage, measured extra power, continuous uptime, upload capacity, ISP restrictions, backup destination and who maintains it.
5. **External services if considering A/B:** Approve Neon or another provider and region, storage/processor choices and relevant data-processing terms. Confirm any existing account entitlements or consumed quotas.
6. **Identity and email:** Approve the managed OIDC provider/MFA configuration and Resend selection if still pending. Supply sender/domain, contact inbox and the single designated staging recipient through the appropriate configuration channel; secrets belong in deployment storage.
7. **Phase 7/privacy inputs:** Confirm newsletter scope/wording, retention, suppression/deletion policy and operator contact. Approve backup retention and independent recovery storage.

## 12. Assessment verification and limitations

- Read the attachment, repository instructions, package/runtime/build configuration, server/request pipeline, SSR/catalog, media, auth/session/CSRF, form code, role bootstrap/migrations, CI and relevant phase documents.
- Searched source, schema and lockfile for Resend/newsletter implementation. Absence and disabled handler wiring support the Phase 7 discrepancy above.
- Existing generated client assets contain 31 files totaling 1,832,800 bytes; the largest is 582,806 bytes. This is a read-only observation of the existing output, not a new build, a Worker bundle measurement or proof of deployability.
- Consulted official Cloudflare, Prisma v7, Sharp, Neon, Supabase, Aiven, Render, Resend and GitHub documentation. Links appear beside the relevant claims. Dynamic pricing pages and examples evolve, so confirm actual account quotas before approval.
- No installation, build, application tests, database connection, migration, benchmark, email send, resource creation, DNS change or deployment was performed. Earlier phase test results are not a Worker compatibility result.
- Documentation formatting and repository whitespace checks were performed. These checks do not establish runtime compatibility.
- Only this Markdown assessment was added. Existing Phase 7 changes, application files, schema, dependencies, lockfile and design references were preserved. No subsequent phase was started.
