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

The initial scaffold intentionally contains placeholders rather than a finished application.
The first Codex task should inspect this repository, confirm the rendering strategy (SSR/SSG
for public pages), and implement the foundation without building the full site in one step.

## Design references

Place approved visual references in `docs/design/`. See `docs/design/README.md`.
