# LANZO Migration Increment 1 report

**2 December 2026 · Local Express and Workers compatibility proof**

The shared Express application runs through Cloudflare's HTTP adapter in local workerd. It serves the existing React SSR output in Slovak and English, applies the staging gate, and preserves distinct request context through concurrent Express handlers. The native Node path retains its development listener, production SSR and static serving, database-backed CMS and media.

## What changed

| Files                                                                                                                                                         | Change                                                                                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [app.ts](../apps/api/src/app.ts)                                                                                                                              | Extracts common Express setup, site access, health, gated forms, API fallthrough, sitemap, public SSR and error handling. Accepts runtime-specific mounting hooks for the existing route slots. |
| [server.ts](../apps/api/src/server.ts) and [web-runtime.ts](../apps/api/src/web-runtime.ts)                                                                   | Assemble the shared app with the existing Node listener, dev Vite middleware, filesystem-backed production renderer, admin and media handlers, and database lifetime.                           |
| [api-error.ts](../apps/api/src/api-error.ts) and [database/client.ts](../apps/api/src/database/client.ts)                                                     | Separate the shared HTTP error class from Prisma initialization. The database module re-exports the same class for existing callers.                                                            |
| [worker.ts](../apps/api/src/worker.ts), [worker-runtime.ts](../apps/api/src/worker-runtime.ts) and [worker-modules.d.ts](../apps/api/src/worker-modules.d.ts) | Add the Worker entry, bindings and origin checks, Cloudflare Node HTTP adapter, and request scope. Typed virtual modules point to inputs supplied only by the local proof harness.              |
| [Worker suite](../tests/integration/worker-runtime.test.mjs) and [probe router](../tests/integration/fixtures/worker-probe.mjs)                               | Bundle the Worker in memory and run it inside workerd. The separate probe bundle drives raw request data, cookies, forced overlap and errors. The default Worker entry has no probe router.     |
| [package.json](../package.json), [pnpm lockfile](../pnpm-lock.yaml) and [CI](../.github/workflows/ci.yml)                                                     | Pin the test-only Miniflare and esbuild dev tools and add `pnpm test:worker` after the existing CI build and suites.                                                                            |

Baseline was `main` at `353335deffaf8e1e84beaf5006061f0888dad46d` with two unstaged tracked edits and 14 untracked files. All 14 pre-existing untracked files matched their starting SHA-256 values after implementation. The two tracked edits overlap this increment. Their intent is preserved in the shared public-forms mount and the existing CI invocation. HEAD and the empty index were retained. [Increment 0 baseline](INCREMENT_0_REPORT.md)

## Runtime and request lifecycle

1. The proof bundler consumes the existing Vite client HTML template and compiled SSR entry. It packages the HTML as text and resolves React's `workerd` export when bundling the server renderer. The same renderer, route model and fixture rules run in the isolate.
2. The Worker creates one Express application and connects it to `httpServerHandler(createServer(app))`. The bridge handles the HTTP request within workerd. The Worker parses site mode, expected origin and the staging password from bindings. Missing or invalid settings return a generic 503, and a mismatched Fetch URL origin returns a 404 with `no-store` and `noindex`.
3. Configure the shared middleware once per isolate. Its route order preserves headers and site access, health, the admin API slot, public forms, API 404, the media slot, web setup, admin page slot, sitemap, public SSR and error handling. The Node path fills its existing database and filesystem slots. The default Worker proof supplies only the SSR and sitemap functions.
4. Each allowed origin request creates its own immutable ID in `AsyncLocalStorage.run` around the bridge call. A middleware after site access checks that the context exists and attaches it to Express `res.locals`. A missing context returns a controlled 503 before app routes execute. The Worker never stores a request or its context in the isolate-wide app configuration.
5. Express returns HTTP status, headers and body through the bridge. The shared error middleware retains typed error status and maps unexpected errors to the generic 500 response. Errors outside Express return a generic Worker 503. The raw body and cookie probe exercises the real Express parser and response methods.

The Worker suite uses Miniflare `4.20260730.0`, workerd `1.20260730.1`, esbuild `0.28.2`, compatibility date `2026-07-30` and `nodejs_compat`. Miniflare listens on loopback and intercepts outbound fetches. The suite asserts zero outbound calls. [Cloudflare HTTP adapter](https://developers.cloudflare.com/workers/runtime-apis/nodejs/http/) · [Local Miniflare API](https://developers.cloudflare.com/workers/testing/miniflare/get-started/)

## Compatibility findings

| Area                               | Observed behavior and limits                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Node HTTP and bundled dependencies | The pinned Express 5 stack handled GET, HEAD, redirect responses, body parsing and multiple `Set-Cookie` headers through the supported bridge. Some dependencies use CommonJS requires for Node built-ins. The esbuild harness uses workerd's `node:module` `createRequire` with a fixed virtual `/bundle/worker.js` module path. The in-memory Miniflare module supplied `undefined` for `import.meta.url`, which caused startup failure with the first banner. The fixed path does not read a host file.                                                                       |
| Bound origin                       | The Miniflare diagnostic returned the requested HTTPS Fetch URL and a loopback `Host` header, even with an explicit input Host. The Worker checks the Fetch URL's origin and ignores forwarded origin headers. The alternate-origin test is local evidence. Hosted ingress and proxy-header trust still need deployment verification.                                                                                                                                                                                                                                            |
| AsyncLocalStorage                  | Ten requests overlapped in one isolate. Each route saw the same scope object from the HTTP bridge, Express locals, the raw-body route and a subsequent timer await. The IDs, bytes and cookies were distinct by caller. The test wrapper found no scope before or after dispatch. The suite also checked that a request after a thrown handler could start with a clean scope. Response streaming cancellation and real resource teardown were outside this proof. [Workers AsyncLocalStorage](https://developers.cloudflare.com/workers/runtime-apis/nodejs/asynclocalstorage/) |
| Prisma and native services         | The Worker module graph excludes Prisma, pg, Sharp, Vite dev and the native server bootstrap. It initializes zero database clients and mounts no live database-backed admin or media routes. The Node path still creates its configured Prisma client, shares it within the process and disconnects on HTTP server close. Worker socket support, per-request Prisma initialization, abort/failure cleanup and PostgreSQL transactions remain unproven here.                                                                                                                      |
| Static assets and SSR              | Both locale pages and sitemap rendered inside workerd with the existing application renderer, including protected access to a staging fixture. The harness imports the existing HTML template as a build input. This increment leaves Worker static asset delivery, browser hydration through that asset path and production bundling for Increment 2.                                                                                                                                                                                                                           |

## Verification commands and results

Ran from the repository root on Windows 11 Pro with Node `v22.19.0` and pnpm `10.0.0`.

| Command                                                                                                 | Result                                                                                                                                         |
| ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm.cmd add -Dw -E miniflare@4.20260730.0 esbuild@0.28.2`                                             | Added the two pinned Workspace dev tools.                                                                                                      |
| `pnpm.cmd install --frozen-lockfile`                                                                    | Passed against the updated lockfile.                                                                                                           |
| `pnpm.cmd format:check`                                                                                 | Passed.                                                                                                                                        |
| `pnpm.cmd exec prettier --check tests/integration/fixtures/worker-probe.mjs docs/INCREMENT_1_REPORT.md` | Passed for the new fixture and report.                                                                                                         |
| `pnpm.cmd lint`                                                                                         | Passed after correcting the initial lint errors for unqualified JS test globals.                                                               |
| `pnpm.cmd typecheck`                                                                                    | Passed, including the Worker entry and binding declarations.                                                                                   |
| `pnpm.cmd build`                                                                                        | Passed. The existing Vite warning for the lazy Hero chunk remains. Client and server Vite output fingerprints match Increment 0 byte for byte. |
| `pnpm.cmd test:worker`                                                                                  | Passed. Runs `node --test --test-timeout=30000 tests/integration/worker-runtime.test.mjs` after the build.                                     |
| `git diff --check`                                                                                      | Passed. Git emitted the usual worktree line-ending notices.                                                                                    |

```powershell
$env:LANZO_PHASE_6_CAPTURE = '0'
$env:LANZO_HERO_CAPTURE = '0'
node --test --test-concurrency=1 tests/integration/foundation.test.mjs tests/integration/database.test.mjs tests/integration/phase-6.test.mjs tests/integration/public-forms.test.mjs
```

The existing suite command exercises both real Node entry modes and uses disposable loopback PostgreSQL, Chromium and OpenSSL for its database and browser checks. The first Worker suite attempt exposed the `createRequire` startup error above. A focused rerun then exposed the Miniflare Host mismatch. The fixes were verified with the complete Worker suite.

| Suite                     | Passed, including subtests | Failed | Skipped |
| ------------------------- | -------------------------: | -----: | ------: |
| `foundation.test.mjs`     |                         23 |      0 |       0 |
| `database.test.mjs`       |                         15 |      0 |       0 |
| `phase-6.test.mjs`        |                          7 |      0 |       0 |
| `public-forms.test.mjs`   |                          6 |      0 |       0 |
| `worker-runtime.test.mjs` |                          7 |      0 |       0 |
| **Total**                 |                     **58** |  **0** |   **0** |

Both final commands exited 0 with zero cancellations. The Node run took 78.3 seconds and the Worker run took 9.0 seconds. The Worker test injects an unexpected handler error and checks the generic 500 response. The corresponding `Public request failed` log is expected.

## Release status and scope limits

- **The SSR fixture packaging blocker remains open.** The private SSR bundle still contains the existing demonstration catalog. Node and Worker public-mode checks return localized 404s for the fixtures. Authenticated staging still renders the demonstration detail. The project still needs separate production artifact inspection and fixture exclusion before release.
- **This proves local compatibility for the shared HTTP and SSR paths.** Worker asset serving, the live database/CMS and media paths, provider limits, hosted ingress and Free-plan CPU headroom remain unverified. The native build and tests continue to exercise the existing database and media paths.
- The runtime proof is repeatable with `pnpm build` followed by `pnpm test:worker`. No Cloudflare account, deployment config or service bindings are needed. No external resources were provisioned or contacted by the tests. The database-backed regression tests used disposable local containers, and no mail was sent.

Increment 1 awaits review before Increment 2. [Migration plan](CLOUDFLARE_MIGRATION_PLAN.md)
