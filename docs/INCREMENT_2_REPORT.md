# LANZO Migration Increment 2 report

**2 December 2026 · Worker SSR and Static Assets**

LANZO's production Worker now serves bilingual React SSR and the existing browser build through Cloudflare's Static Assets binding. The production Worker and native production SSR artifacts exclude the demonstration catalog. A separate preview artifact keeps the existing local and authenticated staging fixtures. No resources were provisioned or deployed.

## What changed

| Files                                                                                                                                                                                                                                                                             | Purpose                                                                                                                                                                                                  |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [SSR entry](../apps/web/src/entry-server.tsx), [route resolver](../apps/web/src/public-page.ts), [preview entry](../apps/web/src/entry-preview.ts)                                                                                                                                | Separate the fixture source from the production import graph. Both entries share rendering, metadata, sitemap and routing logic.                                                                         |
| [Vite configuration](../apps/web/vite.config.ts), [web package](../apps/web/package.json), [Node web runtime](../apps/api/src/web-runtime.ts)                                                                                                                                     | Build client, production SSR and preview SSR separately. Emit Vite's client manifest, stop copying public assets to SSR output, and choose the matching SSR entry by site mode on Node.                  |
| [Worker entry](../apps/api/src/worker.ts), [runtime](../apps/api/src/worker-runtime.ts), [module declarations](../apps/api/src/worker-modules.d.ts)                                                                                                                               | Bundle the Vite template and matching SSR entry, validate the artifact and site-mode pairing, and route assets before the shared Express SSR handler.                                                    |
| [Worker asset handler](../apps/api/src/worker-assets.ts), [site access](../apps/api/src/site-access.ts)                                                                                                                                                                           | Check the exact asset allowlist and reuse the existing constant-time staging Basic Auth comparison for assets and Express pages. Apply response headers to the binding's streamed response.              |
| [Worker builder](../scripts/build-worker.mjs), [artifact verifier](../scripts/worker-artifacts.mjs), [workspace scripts](../package.json)                                                                                                                                         | Produce and verify two Worker bundles and one allowlisted asset directory using the pinned tools from Increment 1. Run the checks during the workspace build and the Worker test command used by CI.     |
| [Production config](../wrangler.public.json), [staging config](../wrangler.staging.json)                                                                                                                                                                                          | Describe the separate Worker scripts and the dedicated Static Assets directory. Both use Worker-first routing and disable HTML fallback, alternate preview URLs and the default public Worker subdomain. |
| [Worker runtime suite](../tests/integration/worker-runtime.test.mjs), [asset and browser suite](../tests/integration/worker-assets.test.mjs), [local harness](../tests/integration/fixtures/worker-harness.mjs), [test catalog](../tests/integration/fixtures/worker-catalog.mjs) | Exercise the emitted Worker artifacts through Miniflare/workerd and real Chromium. Keep synthetic published project data in a test-only entry.                                                           |

The starting point was `main` at `353335deffaf8e1e84beaf5006061f0888dad46d` with the uncommitted Increment 1 and earlier work present. This increment reused that work. The original workspace PDFs, earlier reports, Phase 7 forms, migration files, application content and dependencies were preserved. The lockfile and existing CI workflow are byte-identical to their Increment 2 starting state. [Increment 0 baseline](INCREMENT_0_REPORT.md) · [Increment 1 proof](INCREMENT_1_REPORT.md)

## Serving and packaging

The build produces `dist/worker/production/worker.mjs`, `dist/worker/preview/worker.mjs` and `dist/worker/assets/`. The builder embeds the already-built Vite HTML template as text plus a route-to-cache-policy map. It resolves React's workerd server export. Dynamic requests continue through Increment 1's HTTP bridge and request scope. Request handling uses no filesystem reads for the template or assets.

Only `dist/worker/assets/` is configured for Static Assets. It contains eight hashed outputs listed by the Vite manifest (JavaScript, CSS and WOFF2), 19 explicitly named public media files, and three approved font notices. The builder checks template asset references, copies each approved asset by name and checks that every packaged byte equals the Vite output. Media and font notices are also compared to their source files. The template, raw Vite manifest, Worker bundles, input manifests and any preview code stay outside the asset directory. [Vite manifest](https://vite.dev/guide/backend-integration.html) · [Cloudflare Static Assets binding](https://developers.cloudflare.com/workers/static-assets/binding/)

On asset requests, the Worker validates the Fetch URL origin, correct artifact mode, and staging credentials before handing a known GET or HEAD to `ASSETS.fetch`. It returns 404 for asset misses. The binding supplies MIME, validators and the response stream. The Worker preserves those headers and the stream, and sets `nosniff`. Public hashed files get a one-year immutable cache policy, and public media and font notices get one hour. Protected responses use `private, no-store` and `noindex`. There is no application cache. Worker-first routing applies to production as well as staging, so static requests consume Worker invocations with this configuration. [Worker-first routing](https://developers.cloudflare.com/workers/static-assets/routing/worker-script/) · [Encoding passthrough](https://developers.cloudflare.com/workers/runtime-apis/fetch/#passthrough-behavior)

Both platforms select fixture content through the preview entry. The production entry has no fixture import and can render a supplied published catalog through the same resolver. Native Node still loads its configured database catalog and Vite HMR in their existing modes. The Worker has no database binding in this increment. A fixture-free public Worker without an injected catalog serves both homepages and localized project 404s. The test-only catalog verifies published project HTML, canonical, alternate language, Open Graph, JSON-LD and sitemap output in workerd.

## Production artifact inspection

**The fixture packaging blocker is resolved for the production SSR outputs.** The Vite build rejects growth of the production SSR graph into the fixture catalog modules. The Worker builder checks its transitive inputs and the verifier scans the emitted production Worker, all emitted native production SSR JavaScript, and public text assets. The scanner checks known bilingual fixture IDs, slugs, titles and distinctive descriptions, the draft slug and the two reserved demo links. It scans normalized Unicode including escaped characters. Automated negative controls verify detection of English, escaped Slovak, draft and example-link markers. The preview artifact retains both language fixtures, and a public-mode binding set cannot activate it.

The asset verifier compares the exact relative file set to the allowlist and checks byte equality. Reports, sourcemaps, environment files, private storage, backups, test data, raw templates and build manifests have no public asset paths. Local Worker HTTP checks return genuine 404s for representative prohibited paths, including `/.env`, `/index.html`, a sourcemap, an internal Worker bundle, an internal report, a backup path and a private media path. The native Node and Worker public mode tests confirm demonstration projects are absent from SSR and sitemap.

| Output                                           | SHA-256                                                            |
| ------------------------------------------------ | ------------------------------------------------------------------ |
| Public assets (30 files)                         | `2bf7fd1f59c9cd089bf0a37d2c0847bff07287d5a2f5b1f9a660d2b05be1f257` |
| Generated Worker asset manifest                  | `cc93b7c04353571935fa48f0f05c481f57eef80da4941242a13f3730e7fa1718` |
| Native production SSR tree                       | `4c86f5fcf1c39fcfff3f1e666d18f14a633f68307a80a7288b440ad2ba005f98` |
| Production Worker (3,732,168 bytes uncompressed) | `9a697ad94f45db82a84aa76b94c3ea76437f1a995002a4647403cedc4b73578d` |
| Preview Worker, kept separately                  | `15274488a101adb85a9dbb8b9085d60569a07a3045a4691ce70be0c11d004b3d` |

Tree fingerprints use UTF-8 lines of `relative/path SHA256(file)`, sorted by path and joined with LF without a final newline. The existing browser output keeps the same hashed filenames as Increment 0, including the entry JS, CSS and lazy Hero chunk. Cross-version asset retention for future changes still needs a deployment policy.

## Browser and HTTP verification

Chromium used a real HTTPS connection to workerd on loopback. The app came from the emitted production Worker, and the responses came from its real Static Assets binding. Browser navigation with JavaScript disabled reached both locale pages, loaded the poster and stylesheet, and switched languages. With JavaScript enabled, both locale pages downloaded successful JS and CSS responses, retained the same SSR heading node through hydration, and responded to theme controls. The hydration checks observed **zero warnings and zero page or console errors**.

The existing Hero browser checks passed through the Worker for desktop and phone live WebGL, initial and reduced-motion posters, context creation failure, manual pause and slow-frame fallback. The published-project check uses a synthetic catalog in an isolated test Worker. It verifies both published locale routes render and that unpublished and demo paths stay 404. The shipped public bundle serves none of the synthetic project paths.

HTTP checks exercised content-type and bytes for JS, CSS, WOFF2, WebP and SVG, ETags, 304, HEAD with no body, staging 401s, staging authorized responses and concurrent request isolation. The local Static Assets binding delivered identity encoding for identity, gzip and Brotli requests for the entry JS. The Worker keeps the binding's content-encoding header and body stream when present. Hosted compression behavior remains unverified.

## Commands and results

Verification used Windows 11 Pro, Node `v22.19.0`, pnpm `10.0.0`, the pinned workerd/Miniflare toolchain, Chromium and isolated local PostgreSQL for Node tests.

```powershell
pnpm.cmd format:check
pnpm.cmd lint
pnpm.cmd typecheck
pnpm.cmd build
$env:LANZO_PHASE_6_CAPTURE = '0'
$env:LANZO_HERO_CAPTURE = '0'
node --test --test-concurrency=1 tests/integration/foundation.test.mjs tests/integration/database.test.mjs tests/integration/phase-6.test.mjs tests/integration/public-forms.test.mjs
pnpm.cmd test:worker
pnpm.cmd exec prettier --check docs/INCREMENT_2_REPORT.md
git diff --check
```

Formatting, lint, typecheck and build passed. The build ran `pnpm db:generate`, the workspace builds and `node scripts/build-worker.mjs`, which verified the artifacts before returning success. Vite repeated the existing warning for the lazy Hero chunk. The first Worker suite attempt exposed a local harness configuration error. Miniflare's explicit worker-first router needed its user-worker binding set. Adding the binding fixed the routing and allowed the suites to exercise the generated artifacts.

| Suite                     | Passed including subtests | Failed | Skipped |
| ------------------------- | ------------------------: | -----: | ------: |
| `foundation.test.mjs`     |                        23 |      0 |       0 |
| `database.test.mjs`       |                        15 |      0 |       0 |
| `phase-6.test.mjs`        |                         7 |      0 |       0 |
| `public-forms.test.mjs`   |                         6 |      0 |       0 |
| `worker-runtime.test.mjs` |                         7 |      0 |       0 |
| `worker-assets.test.mjs`  |                        13 |      0 |       0 |
| **Total**                 |                    **71** |  **0** |   **0** |

Both final test commands exited 0 with no cancellations. The four Node suites took 77.0 seconds. The Worker suites took 29.8 seconds. The runtime suite's intentional failure probe emitted the expected generic `Public request failed` log. Formatting of this report and Git's whitespace check also passed.

## Remaining verification

- The existing Node development and production entry points and local fixtures are covered by the unchanged foundation, database and Phase 6 suites. Database-backed SSR, publishing, rollback and private media access remain on the Node path. Worker database connectivity belongs to a later increment.
- Production and staging Wrangler config files were validated through their local Miniflare equivalents. Hosted CPU and startup measurements, deployed routing, CDN behavior and real cross-version rollback were outside this local verification.
- No external account or service was provisioned or connected. There were no deployments, schema or migration changes, or email sends.

Increment 2 awaits review before Increment 3. [Migration plan](CLOUDFLARE_MIGRATION_PLAN.md)
