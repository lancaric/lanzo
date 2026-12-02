# LANZO

Clean starter repository for the LANZO personal portfolio and CMS.

## Architecture

- `apps/web` – public website and CMS interface
- `apps/api` – Express API
- `packages/shared` – shared types and validation schemas
- `packages/config` – shared tooling configuration
- `prisma` – database schema, migrations and seed
- `docs` – project and design documentation
- `tests` – end-to-end and integration tests
- `infra` – deployment and infrastructure configuration

## Initial setup

Requirements:

- Node.js LTS
- pnpm
- PostgreSQL (when database implementation begins)

Install dependencies:

```bash
pnpm install
```

Run the web app:

```bash
pnpm dev:web
```

Run the API:

```bash
pnpm dev:api
```

Run both:

```bash
pnpm dev
```

## Database-backed content and editor

Configure the selected site's database URL using the [database runbook](prisma/README.md). With a database configured, the homepage and localized project details read published revisions. The editorial workspace is available at `/admin/`. It uses the Phase 5 session and OIDC configuration for owner access.

Set `LANZO_MEDIA_DIR` to an absolute private directory outside the checkout to enable uploads. Use persistent storage in deployed environments. The [Phase 6 report](docs/PHASE_6_REPORT.md) documents the editorial workflow, media rules, detail layout and test results.

## Design references

Place approved visual references in `docs/design/`. See `docs/design/README.md`.
