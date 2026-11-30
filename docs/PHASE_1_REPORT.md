# LANZO Phase 1 engineering foundation

Phase 1 implements the approved pnpm, Vite, React and Express foundation. The Phase 0 audit and design references are preserved. The Slovak default and English route are in place, and Projects remains the planned destination for technical work. The visual homepage and direct Three.js scene belong to Phases 2 and 3 respectively. PostgreSQL and Prisma integration remain scheduled for Phase 5. [Phase 0 audit](PROJECT_AUDIT.md) · [Implementation plan](IMPLEMENTATION_PLAN.md)

## Run locally

Use Node 22 LTS (22.19.0 or later in that release line) and the workspace's pnpm 10.0.0. The root `.env` is optional. [Environment example](../.env.example) · [Node.js releases](https://nodejs.org/en/about/previous-releases)

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open `http://127.0.0.1:4000/`. Express serves public pages and `/api/health` on the same port. `pnpm dev:web` and `pnpm dev:api` are aliases for that combined development process. Vite handles web updates. Restart `pnpm dev` after editing the API or shared package. Set `LANZO_HOST` and `API_PORT` in the optional root `.env` or in the process environment to change the binding.

```sh
pnpm build
pnpm start
```

Stop the development process before starting production on the same port. For local verification, install Chromium once with `pnpm exec playwright install chromium`. On Linux, the workflow uses `--with-deps` to install the browser system dependencies as well.

## Architecture and files

| Area | Phase 1 result |
| --- | --- |
| `apps/api` | Express owns the listener, the `/api` boundary, redirects, HTTP response codes and runtime config. `env.ts` validates private configuration with Zod. `web-runtime.ts` mounts Vite's development middleware and loads the SSR entry on request. In production it loads the built host template and server entry once, and serves fingerprinted client assets with immutable caching. |
| `apps/web` | A small fixture catalog and shared route resolver produce the Slovak or English page. The server entry renders metadata and HTML, and the browser entry calls `hydrateRoot` with the same page descriptor. The production host template already contains Vite's fingerprinted client script reference, so this single-entry foundation consumes Vite's built HTML in place of reading a separate manifest. [Vite SSR guide](https://vite.dev/guide/ssr) · [React hydration](https://react.dev/reference/react-dom/client/hydrateRoot) |
| `packages/shared` and `packages/config` | Shared locale paths and renderer types are exported through compiled ESM and declarations. A common strict TypeScript config is used by all packages. Keep schemas for private environment values in the API. Share feature input schemas when both web and API need the same validation. |
| Workspace and verification | Added the lockfile, Node release-line pin, ESLint and Prettier checks, integration and Chromium tests, and the GitHub Actions workflow. Runtime dependencies are React, React DOM, Express and Zod plus internal workspace packages. Vite, TypeScript, ESLint, Prettier, Playwright and type declarations support development and verification. |

| Request | Response |
| --- | --- |
| `/`, `/sk`, `/en` | `308` to the corresponding trailing-slash route, with Slovak as the root default and query strings preserved. |
| `/sk/`, `/en/` | `200` with localized title, description, heading and copy in the initial HTML. The language links work without JavaScript. The fixture interaction becomes available after hydration. |
| Unknown public URL | `404` with a localized HTML response. Unknown URLs under `/en/` use English. Other unknown paths use Slovak. |
| `/api/health` and other `/api` paths | `200` JSON health response and `404` JSON for unknown API paths. |

Fixture HTML sends `X-Robots-Tag: noindex` and `Cache-Control: no-store`. Production SEO metadata, published content, CMS and deployment validation belong to later phases. The browser check in this phase covers Chromium. The hosted GitHub Actions job is configured and awaits its first run.

## Verification results

Local verification used Windows, Node `v22.19.0` and pnpm `10.0.0`.

| Command | Result |
| --- | --- |
| `pnpm install --lockfile-only` followed by `pnpm install --frozen-lockfile` | Lockfile resolved and frozen install completed in a workspace with no existing `node_modules`. |
| `pnpm exec playwright install chromium` | Completed. |
| `pnpm lint`, `pnpm format:check`, `pnpm typecheck` | Passed. |
| `pnpm test` | Passed all 9 reported tests and subtests. In both modes the suite checks redirects, localized HTML and metadata, client assets, genuine `404` statuses, HEAD handling and health. With JavaScript disabled, Chromium navigates to both locale pages and reads the rendered copy. With JavaScript enabled, the test asserts that both languages handle a click, retain the original server-rendered heading node, and emit no browser errors or warnings. |
| `pnpm dev` | Confirmed the development command starts and serves the default Slovak redirect, English `200`, English `404` and health. The initial Node watch configuration restarted repeatedly on Windows during Vite initialization. Removed that watcher and verified stable startup again. |
| `pnpm build` and `pnpm start` | Built the shared package, Vite client and server bundles and Express output. Started the production command and verified the default Slovak redirect, English `200`, English `404` and health. The fixture client bundle was about 69.3 kB gzip in this build. |

Phase 2 is pending owner review and approval.
