# LANZO CMS Phase 1 — protected Worker runtime

## A. Outcome

**The local Phase 1 acceptance criteria passed.** A browser-bound authorization-code exchange with a locally signed ID token established an owner session through Miniflare's actual workerd HTTP bridge. An authenticated GET returned the existing editor HTML and its JavaScript entry was fetchable. An anonymous GET returned 401. The production artifact returned 404 for the same editor and authentication routes.

Baseline was `main` at `8be5891`. On 10 December 2026 the resumed checkout contained the Phase 1 implementation and two completed TAP logs, with nothing staged. The source schema, migrations, public Worker entry and all three protected Wrangler configurations match the baseline. All database-backed verification used Docker PostgreSQL on loopback. Hosted deployment and provider verification remain separate decisions.

## B. Request and database architecture

The test harness bundles `apps/api/src/local-cms-worker.ts` with the real SSR entry, HTML template, asset manifest and Prisma compiler. Its programmatic Miniflare profile supplies an exact HTTPS localhost origin, local site mode, disposable Hyperdrive emulation and a mock-provider service binding. The fixture wrapper adds a deadline only to the cancellation test. The local entry validates configuration before passing a request to the shared Worker. A missing OIDC configuration or invalid setting fails closed.

`createWorker` creates the Express application once. For each bridged HTTP request it creates a fresh database boundary and enters its existing AsyncLocalStorage context. The new shared admin router captures a function that runs work against a database. On Node this calls the handler with the server's existing client. In workerd it resolves the current request and calls `database.run` for the whole asynchronous handler. The router can keep its limiter across requests without retaining a Prisma client, transaction, raw session or Express locals.

Each request lazily opens a pool with one connection. Prisma receives its real client for array and interactive transactions, including existing SQL guards and serializable retries. The bridge registers cleanup with `waitUntil` on completion or abort. Closing rejects new work, waits for registered operations to settle and then disconnects. Worker connection and cancellation failures have a sanitized mapping. The shared admin error handler retains responsibility for input and database error responses.

Node injects the existing private filesystem and Sharp image functions. The local Worker serves media metadata through the shared router. Media byte reads and uploads follow the existing storage-unavailable behavior. The local editor entry authenticates before invoking the existing SSR admin override. The Node shell retains its existing signed-out entry.

## C. Local OIDC flow

1. A GET to `/api/admin/auth/start` discovers the configured test issuer through its service binding. The client requests an authorization code with S256, state, nonce, the exact callback URI and the required MFA assurance. PostgreSQL holds the verifier and nonce against a digest of a random browser cookie for five minutes.
2. The harness registers the returned challenge and nonce with the local mock. The mock checks the verifier at exchange and signs the ID token with an ephemeral private key. Discovery, JWKS and token responses stay local. The Worker transport permits only the test issuer origin.
3. The callback validates the parameters and atomically consumes the unexpired state belonging to that browser. The existing `openid-client` implementation performs the code grant and signature verification with the pinned algorithm. Application checks require the exact issuer, sole audience, matching authorized party when present, configured assurance and an enabled issuer/subject identity.
4. A successful callback sets the session cookie and redirects to `/admin/`. The suite tested both absent and matching authorized-party claims. A rotated signing key and new key ID succeeded on the next login.

Node retains its router-lifetime discovery promise and clears it after a failed discovery. The local Worker performs discovery within each start or callback request. This costs additional local calls but avoids sharing in-flight provider I/O between workerd requests. The callback receives fresh configuration and JWKS, which accounts for the observed rotation behavior. Hosted discovery caching and key rollover latency were outside the experiment.

## D. Sessions, revocation and cancellation

Session creation and audit records share a transaction. PostgreSQL stores the digest of the opaque token. The cookies use the `__Host-` prefix, root path, Secure, HttpOnly, SameSite=Lax and omit Domain. The tests compare the database timestamps for the eight-hour absolute and 30-minute idle lifetimes.

An authenticated read performs a conditional SQL update of last-seen and idle expiration, bounded by absolute expiration. Four requests for two identities waited simultaneously on session row locks in PostgreSQL. All four returned the correct owner after release. A separate refresh waited on an uncommitted revocation and returned 401 after commit. The other owner's session remained usable. Rotation, logout and account disabling also invalidated previous sessions and produced the expected audit records.

For cancellation, the harness held a session row lock until a real protected GET was waiting in PostgreSQL. Its Worker signal expired before the lock was released. The response was 503 and both stored refresh timestamps retained their previous values. The adapter checks the signal before starting a transaction and before submitting COMMIT. A signalled abort at that boundary rolls back the transaction. An already-submitted commit can complete. The separate socket-reset test observed a complete commit with no partial rows or surviving application connection. Closing a browser connection therefore cannot serve as confirmation that a mutation was undone.

## E. Verification matrix

| Verification | Observed result |
| --- | --- |
| Signed login and editor | Discovery, S256, state/nonce, signed callback, session creation, 303 redirect, protected editor HTML, entry asset and session GET passed. |
| Invalid ID tokens | Wrong issuer, audience, authorized party, signature, algorithm, nonce, absent or incorrect MFA assurance, unknown subject and disabled owner were denied. Rejection bodies exposed application error codes. |
| Browser binding and callback | Missing browser cookie, missing or incorrect state, duplicate state/code, missing code, invalid PKCE, expired attempt and replay were denied. The sign-in cookie had a 300-second maximum age. |
| Configuration and provider | Invalid algorithm configuration returned a generic 503. Discovery failure returned a sanitized error and the next valid attempt succeeded. Fresh JWKS accepted the new key. |
| Sessions and CSRF | Idle and absolute expiration, refresh, parallel identities, blocked refresh versus revocation, rotation, logout, disable and audit assertions passed. GET and HEAD worked. Missing or wrong Origin, missing/invalid token and another session's token were denied. A valid mutation succeeded. |
| Request isolation | Workerd overlap probes checked AsyncLocalStorage against Express locals and compared backend process IDs and transaction-local markers. The authenticated row-lock test also observed four blocked refreshes at once. |
| Database lifecycle | Incorrect credentials returned 503 with only the application error code and private headers. Explicit cancellation rolled back. The harness polled PostgreSQL for zero application connections while the Workers were still alive, including after the connection failure. The separate handshake test returned after 3,218 ms. PostgreSQL cancelled a five-second statement in 5,045 ms. |
| Public routing and artifacts | Session, OIDC start/callback, admin page and private preview returned 404. SK/EN SSR, sitemap, static asset behavior, browser hydration and the production input graph passed. |
| Node compatibility | The shared signed-login suite and the pre-existing Node editorial/browser suite passed. The latter exercised native media, publication, private previews and the owner editor. |

Verification records use the Node test runner's counts, including nested tests. Runs overlap.

- `test-results/cms-phase1.tap` recorded **81/81** across foundation, Node database/auth, Worker HTTP/assets, database lifecycle, timeouts and the local CMS. The statement-timeout suite uses a second disposable local container with names matching the readiness probe's expected role and database.
- `test-results/cms-final.tap` recorded **24/24** across Node database/auth, Worker CMS and public Worker HTTP after the CMS abort and invalid-credential assertions were added.
- `test-results/cms-node-final.tap` recorded **15/15** for the final Node database and shared authentication suite, including the five-minute sign-in cookie assertion.
- `test-results/cms-resumed.tap` recorded **9/9** across the existing Node editorial/browser suite and the strengthened Worker CMS matrix. The latter includes the four-way lock barrier, absent MFA claim and connection cleanup after invalid credentials. A separate run of the strengthened production dependency-graph assertion passed **1/1**.
- Prisma generation, strict workspace typecheck, ESLint, Prettier and the local production build passed. The final CI/test-file changes also passed their formatting and lint checks. The workflow now includes `pnpm test:worker:cms`.
- The first additional Node editor run stopped before PostgreSQL initialization because Docker Desktop was stopped. After starting the local engine, the entire suite passed. During the resumed run Windows workerd emitted a `WSARecv #64` socket-close diagnostic. The runner reported zero failures, cancellations or skips and the DB cleanup checks passed. The diagnostic alone does not identify which socket closed.

## F. Node compatibility

The Node server still calls the same `adminApi(database, origin, oidc, transport, mediaDirectory)` entry. Its database lifetime, discovery reuse, cookie settings, proxy settings, CSRF rules and editor rendering path are preserved. The shared router retains the existing JSON/raw-body middleware order and uses the existing Sharp pipeline when a media directory is configured. The Node database test executes the same signed mock grant as workerd. The separate editorial suite uses the Node server with local TLS and Chromium, including desktop/mobile layouts, media delivery and authorization.

## G. Public isolation

Inspection of the emitted production input manifest excluded CMS server handlers, the local Worker entry, test fixtures, OIDC client/transport and Sharp. The production entry supplies no admin handler or page mount. The current Worker and allowlisted browser assets were checked for known mock-provider, test credential, private-key and fixture markers. The build's fixture checks cover both locales. The serving tests also exercised database-unavailable public SSR and denial of internal artifact paths.

The shared Express bundle contains the conditional admin mount point. Existing browser assets include a lazy editor chunk with API path strings, and the shared SSR renderer recognizes the admin page type. These are observable build contents. Registering server routes and selecting the private SSR override require explicit runtime wiring. The public entry supplies neither. No CMS data or real provider credentials were supplied to the public build. Marker checks are evidence for the tested artifacts, not a general-purpose secret scanner.

Production bundle SHA-256 was `b56284f9705453893fa381b0ec2d039a6019f958963f8e9fa7c757fca6f1cdd3`. Reinspection on 10 December reproduced that hash and the 30-asset digest `efa267d07e44f110169e080c3f7f1d5878e2cd2ff141e07afd6cb1c4a2c9dfa6`.

## H. Reproduce locally

Use Node 22.19 or a supported newer 22.x, pnpm 10, a running local Docker engine with the PostgreSQL 16 image and a loopback-capable workerd environment. The full browser suites also need Playwright Chromium and OpenSSL. Run from the repository root. On Windows PowerShell, use `pnpm.cmd` if script execution is restricted.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm test:worker:cms
```

The build generates Prisma, compiles the workspaces and produces both Worker artifacts. Each CMS test invocation creates its own randomly named `lanzo-phase5-*` container, binds PostgreSQL to an ephemeral loopback port and creates `lanzo_phase5_disposable`. The harness applies `prisma/roles.sql`, supplies fresh credentials to the local migration role and runs Prisma's existing `migrate deploy` against that container. The simulated Hyperdrive uses the restricted application role. The harness owns the connection strings and MFA test binding. No external database URL or user-supplied identity-provider credential is required.

The runner disposes Miniflare, disconnects clients and stops its auto-remove container during teardown. After a forced process termination, use `docker ps -a --filter name=lanzo-phase5-` to identify the exact container from that run, then `docker stop <that-container-name>`. The timeout suite uses the separate prefix `lanzo-timeout-`.

To reproduce the other checks after the build:

```sh
pnpm typecheck
pnpm lint
pnpm format:check
node --test tests/integration/foundation.test.mjs
node --test tests/integration/database.test.mjs
node --test tests/integration/phase-6.test.mjs
pnpm test:worker
pnpm test:worker:database
```

## I. Operational limits

- Workerd uses one local login/callback quota per isolate. Starts and callbacks share 30 requests per minute. Forwarding headers do not establish trusted client identity here. The Node map caps distinct keys at 256 per window and clears on window rollover. Multiple isolates or restarts have independent counters.
- The mock proves verification of the signed assurance claim. An actual provider must document what its assurance value means, issue the expected claims, support the pinned algorithm and S256, and support the exact registered HTTPS callback. Real browser/provider cookie policy and production key rollover remain unverified.
- A delivered abort and a closed TCP connection have different observations in the tests. Hosted disconnect propagation, capacity, trusted ingress attribution, edge-wide throttling, provider outages, recovery and operational monitoring need a hosted plan.
- Expired sign-in attempts are unusable immediately. Physical deletion of expired rows occurs on the next login start. A successful callback deletes its attempt during validation.
- The local profile uses ephemeral identities, a disposable database and a service binding for provider traffic. Protected editor HTML and API access were verified in workerd. Full editor interaction was exercised on Node. Hosted storage, upload processing and editorial workflow changes belong to later work.

## J. Review gate and changed files

Phase 2 requires explicit owner approval of this local proof and agreement on the editor/API scope. Before any hosted authentication rehearsal, approve the provider and assurance contract, owner identity and recovery procedure, exact origin/callback, trusted ingress and cross-isolate abuse controls. Approving editor work does not authorize hosted activation.

| Change | Files |
| --- | --- |
| Node entry adapter and shared router | `apps/api/src/admin/api.ts`, `apps/api/src/admin/admin-router.ts` (new), `apps/api/src/admin/database-handler.ts` (new), `apps/api/src/admin/content-routes.ts`, `apps/api/src/admin/media-routes.ts`, `apps/api/src/admin/oidc.ts` |
| Worker runtime and transaction lifecycle | `apps/api/src/local-cms-worker.ts` (new), `apps/api/src/worker-runtime.ts`, `apps/api/src/database/worker.ts`, `apps/api/src/database/worker-statement-timeout.ts` |
| Integration coverage | `tests/integration/admin-auth.mjs`, `tests/integration/worker-runtime.test.mjs`, `tests/integration/worker-cms.test.mjs` (new), `tests/integration/fixtures/worker-cms.mjs` (new) |
| Commands, CI and evidence | `package.json`, `.github/workflows/ci.yml`, `docs/CMS_PHASE_1_REPORT.md` (new) |
