# LANZO Migration Increment 0 baseline report

**2 December 2026 · Windows 11 Pro · Local Node production runtime**

The frozen install, formatting, lint, typecheck, and production build passed. All four integration suites passed, with **51 tests and subtests, zero failures, and zero skips**. The production client output was clean for the inspected categories. The private SSR bundle still contains the existing demonstration catalog. Public-mode HTTP checks confirmed that its fixture and draft routes return localized 404s.

## Git baseline and preserved work

- Branch `main`, HEAD `353335deffaf8e1e84beaf5006061f0888dad46d` (`Phase-6-COMPLETE`).
- At entry there were two unstaged tracked modifications and 13 untracked files. The index was empty of staged changes. The builds and tests used the working tree, including the first Phase 7 increment.
- The SHA-256 values below are fingerprints of the original working-tree bytes. All 15 paths matched after verification. The root, API and web manifests and lockfile also matched. The new report is the only additional workspace file outside ignored generated output. No release branch or commit was created.

| Existing path                                            | Status at entry    | Purpose                                                      | SHA-256                                                            |
| -------------------------------------------------------- | ------------------ | ------------------------------------------------------------ | ------------------------------------------------------------------ |
| `.github/workflows/ci.yml`                               | Modified, unstaged | Adds the public-forms integration suite to CI.               | `9ae0d6bc4c7cfde95a35ff334d13f1bc3cc01bf2ca00ae8b4753705132f6e580` |
| `apps/api/src/public-forms.ts`                           | Untracked          | Phase 7 input validation and guarded submission routes.      | `10493c58f21e94816843bd4d771d4786906b215fb38356d34807ead702035988` |
| `apps/api/src/server.ts`                                 | Modified, unstaged | Mounts the existing Phase 7 form router with delivery gated. | `c1a6adf9a37c88be12a90ff3963a93b27b5c2751efc780d683efaded12eea95b` |
| `docs/CLOUDFLARE_HOSTING_ASSESSMENT.md`                  | Untracked          | Hosting assessment.                                          | `b659974bdb6ee707c40c514753e69a9543df2ad7b8f8d233caff3e6452fde1a2` |
| `docs/CLOUDFLARE_MIGRATION_PLAN.md`                      | Untracked          | Approved target and migration planning.                      | `afe978bcfe70060b09d0b4459e9814a46d69ed1b87f063acb5607c13d8ab3c4a` |
| `docs/design/dochadzka-vsetci-2026-11-01-2026-11-30.pdf` | Untracked          | Pre-existing workspace PDF.                                  | `05a0d0c3c5d7b4cea572bbcf37991ac7a8de024c3408b02e103b086589d612a5` |
| `docs/design/F01-01_10_2026-8481 [shared PDF suffix]`    | Untracked          | Pre-existing workspace PDF.                                  | `1e504740366dc4c681e43320d6613c386532828224b3c01f9f20c898b5c1e2d6` |
| `docs/design/F01-10_11_2026-8936 [shared PDF suffix]`    | Untracked          | Pre-existing workspace PDF.                                  | `16b5a0a956a23aef5a14dc8c8fe7e8c288e5a224c0beb50d9ff8727999705ea4` |
| `docs/design/F01-15_10_2026-8671 [shared PDF suffix]`    | Untracked          | Pre-existing workspace PDF.                                  | `7200bdcd3a889c1039f1cc629006cea1906b0ff8f9d6d8d175eba40f8b2f3c31` |
| `docs/design/F01-16_10_2026-8690 [shared PDF suffix]`    | Untracked          | Pre-existing workspace PDF.                                  | `1db18ea6bad59f2ee4405008b9167c09906101b301430b46bf3075cdfb08a50d` |
| `docs/design/F01-28_10_2026-8791 [shared PDF suffix]`    | Untracked          | Pre-existing workspace PDF.                                  | `cb50449014de3d81f9a91572f96e286e078e81cd23363c435ac79320f7e3b66c` |
| `docs/design/F01-28_10_2026-8793 [shared PDF suffix]`    | Untracked          | Pre-existing workspace PDF.                                  | `78137e3d3dc3250391d800d21caf3f053f13c83f75e77d319c729a7f4180503a` |
| `docs/design/F01-28_10_2026-8799 [shared PDF suffix]`    | Untracked          | Pre-existing workspace PDF.                                  | `39bf3f8d1bb8573fabb703468359d8fd9ebbe3484a2531de477c79261a9a5df7` |
| `docs/PHASE_7_REPORT.md`                                 | Untracked          | First Phase 7 increment report.                              | `571156eb3b0635a11d3ee23c6f7498c3998e92c4653c75e04a86655e37db1de6` |
| `tests/integration/public-forms.test.mjs`                | Untracked          | Six Phase 7 handler tests.                                   | `0fd251d136c75bf0e7fc53255963bdb177dea3d361898dc7d67a2faff2126ffd` |

`[shared PDF suffix]` means the filename ends in ` · Regionálny úrad verejného zdravotníctva so sídlom v Trnave _ CellPortal.pdf`. The PDFs were inventoried and hashed without inspecting their contents. They were excluded from the build outputs inspected below.

Git and preservation checks used `git branch --show-current`, `git rev-parse HEAD`, `git status --porcelain=v1`, `git diff --stat`, `git diff --cached --stat`, `git diff --check` and `git -c core.quotepath=false ls-files --others --exclude-standard`. Working-tree hashes came from PowerShell `Get-FileHash -LiteralPath <path> -Algorithm SHA256` before and after the checks. The lockfile fingerprint is `42e68f9cdf6f0c734bfffae7e6e88f359aa027f654382b3a58bf5aab94b482a4`. Git's CRLF conversion notices concern the two existing tracked edits and did not correspond to byte changes during this increment.

## Toolchain and execution

| Tool                       | Verified version or baseline                                                                                                                                      |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Node                       | `v22.19.0`, satisfies `.node-version` (`22`) and `>=22.19.0 <23` in the root manifest                                                                             |
| pnpm                       | `10.0.0`, exact root `packageManager` pin                                                                                                                         |
| Build stack                | Vite `8.4.0`, TypeScript `6.0.3`, Prisma Client `7.10.1`                                                                                                          |
| Browser                    | Playwright `1.65.1`, Chromium `159.0.8154.6`                                                                                                                      |
| Database test dependencies | Docker client and server `29.5.3`, cached `postgres:16` image `postgres@sha256:f992505e18f114c1e5102ac4dcf00f791b44462f6a423d899320f0bbf80e386f`, OpenSSL `3.5.2` |

Version checks ran with `node --version`, `pnpm.cmd --version`, `docker --version`, `docker info --format '{{.ServerVersion}}'`, `docker image inspect postgres:16 --format '{{index .RepoDigests 0}}'`, `openssl version`, and `pnpm.cmd exec playwright --version`. Chromium was launched through Playwright and reported its version via `browser.version()`.

| Command from the repository root                            | Result                                                                                                                                                  |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm.cmd install --frozen-lockfile`                        | Exit 0. Resolved dependencies from the existing lockfile using pnpm 10.0.0. Existing install/store was reused. No lockfile re-resolution or update.     |
| `pnpm.cmd format:check`                                     | Exit 0. All matched files passed.                                                                                                                       |
| `pnpm.cmd lint`                                             | Exit 0. ESLint passed.                                                                                                                                  |
| `pnpm.cmd typecheck`                                        | Exit 0. Regenerated the ignored Prisma Client, built shared types and checked shared, web and API.                                                      |
| `pnpm.cmd build`                                            | Exit 0. Built the shared, client, SSR and API outputs. Vite repeated the existing warning for the lazy Hero chunk (582.80 kB minified, 149.38 kB gzip). |
| `pnpm.cmd exec prettier --check docs/INCREMENT_0_REPORT.md` | Exit 0. Report formatting passed.                                                                                                                       |

The initial Docker check could not connect to the local Linux engine because Docker Desktop was stopped. `docker desktop start --timeout 35` succeeded and the server/version check then passed. This was an environment issue before the suite ran. The database and Phase 6 suites used loopback-only disposable PostgreSQL containers. Phase 6 also used disposable media storage and its own loopback TLS proxy. `docker ps -a --filter 'name=lanzo-phase5-' --format '{{.Names}}'` returned no test containers after the run. No external test dependency was skipped.

```powershell
$env:LANZO_PHASE_6_CAPTURE = '0'
node --test --test-concurrency=1 tests/integration/foundation.test.mjs tests/integration/database.test.mjs tests/integration/phase-6.test.mjs tests/integration/public-forms.test.mjs
```

| Suite                   | Passed, including subtests | Failed / skipped | Coverage exercised                                                                                                                                                       |
| ----------------------- | -------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `foundation.test.mjs`   | 23                         | 0 / 0            | Development and production SSR, JS-disabled HTML, routing, hydration, responsive access, Hero and fallback, staging gate, and public fixture isolation.                  |
| `database.test.mjs`     | 15                         | 0 / 0            | Migrations and grants, immutable revisions and placements, transactional publishing and rollback, revocation, slug history, recovery, mock OIDC, and session revocation. |
| `phase-6.test.mjs`      | 7                          | 0 / 0            | Published-only SSR, protected media and previews, CMS/gallery/editor, localized publication and rollback.                                                                |
| `public-forms.test.mjs` | 6                          | 0 / 0            | Disabled and injected handlers, validation, opt-in and contact isolation, throttling, and sanitized failures.                                                            |
| **Total**               | **51**                     | **0 / 0**        | TAP exit 0 in 86.9 seconds. Zero cancelled or todo.                                                                                                                      |

## Production output inspection

Inspected the four generated trees below, excluding dependencies outside those trees. A read-only `node --input-type=module -` probe enumerated files recursively and checked names and extensions for reports, environment files, private storage, backups, and tests. It checked emitted text for fixture markers and common literal secret signatures such as private-key headers, shaped API keys, and PostgreSQL URLs with embedded passwords. It compared each copied public file byte for byte with `apps/web/public`. The category and signature checks cover these generated trees and inspected patterns.

For reproducible tree fingerprints, sort the relative file paths by ordinal string order with `/` separators, build lines of `relative/path SHA256(file)` using lowercase hex, join with LF and no final LF, then hash that UTF-8 string.

| Generated tree         | Files |     Bytes | Tree fingerprint                                                   |
| ---------------------- | ----: | --------: | ------------------------------------------------------------------ |
| `apps/web/dist/client` |    31 | 1,832,800 | `08e88543a66af81d9c0af048d22bde19f65c47500a5b25aad1b9b5a85dcdb637` |
| `apps/web/dist/server` |    24 |   880,222 | `9764a7b1f6190694bb18143156365dc4e175feee03ce91b75fb3f91157c4d9ab` |
| `apps/api/dist`        |    42 |   213,823 | `5727cba7a6e4f8a190ec99592c3f903197ebcff62c7bd4afb2e318a6ad00371b` |
| `packages/shared/dist` |     2 |     3,543 | `db281250ca2b258198fe4bc4c752d3f9aa8141501ce87d762f4310e6aa39184c` |

| Category                            | Observed result                                                                                                                                                                                                                                                                                                                                  |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Public client                       | 22 byte-identical copies from `apps/web/public`, including 19 public media files and three font license notices, plus the Vite template and eight generated assets. No unexpected files or fixture markers.                                                                                                                                      |
| Internal reports and private inputs | No documentation or internal reports, `.env*` files, private upload files, or backups detected in any tree. SSR output contains a second copy of the same approved public media and font notices.                                                                                                                                                |
| Secrets                             | No matches for inspected secret signatures. Emitted server code references environment variable names for runtime configuration. The smoke probe supplied only its isolated loopback configuration and did not load a workspace environment file.                                                                                                |
| Development fixture content         | **Present in private `apps/web/dist/server/entry-server.js`.** Confirmed fixture ID, English title, draft slug and both reserved example links. This originates in the fixture catalog already present at HEAD, imported for local and staging routes. The checks found no matching fixture content in client assets or emitted API/shared code. |
| Database test data                  | The test seed and temporary backup remained in the disposable test environment. Build trees contain the generated Prisma client and its model metadata.                                                                                                                                                                                          |

The repository currently has native Node build outputs. Publishing the entire `dist` directory as static files would violate the boundary verified here. The future public asset manifest must contain only approved files under `/assets/` and `/media/`. To meet the requirement for a fixture-free production artifact, the future production SSR entry must also omit the development catalog and be rescanned. Keep local and staging fixture workflows available and verify their separation.

## Representative HTTP output

Used a read-only `node --input-type=module -` probe to start `node dist/server.js --production` from `apps/api` on `127.0.0.1` with `API_PORT=0`, no database settings and `LANZO_SITE_MODE=public` or `local`. The probe issued GET requests using Node fetch and hashed the returned body bytes with SHA-256. These samples represent the same production build with two site-mode settings. Public mode here has an empty content database configuration. Phase 6 separately tests published catalog and guarded media against the disposable database.

| Mode   | GET path                          | Status |   Bytes | Response SHA-256                                                   |
| ------ | --------------------------------- | -----: | ------: | ------------------------------------------------------------------ |
| public | `/sk/`                            |    200 |  22,665 | `9246bd47dc8beeeed8de87187524d87cd26d7135766b1ec0880a8ea267c59a8e` |
| public | `/en/`                            |    200 |  22,612 | `c6ac50abcc1bb1c3a06bfecae0ecb9564a952c585d4cb0491f341493333eeffb` |
| public | `/assets/index-BJd3HZMv.js`       |    200 | 260,255 | `2f3d5ca935c4566b30ac38fccd72b2a57bce3ad2a5e3fe9257bf404e5f67024e` |
| public | `/assets/index-DZYrRVL9.css`      |    200 |  35,226 | `18733a26a9ab1ebbda5de2450e3898fcd56e27b35f1fb3f7f8ea321dab1f3341` |
| public | `/media/hero.webp`                |    200 | 176,774 | `431cacb4481aa6312c437f35732ff4b6e0f82c4debc23ca08419f80c9d8daf42` |
| public | `/media/hero-small.webp`          |    200 |  64,808 | `2bba2e40c62be09f91e32f0eb39da86f40b5edfba1e0cc035a9501aebe184d84` |
| public | `/sitemap.xml`                    |    200 |     199 | `6083a0456992cf175f7e4f82243a4fd4f1ca6cd193b66e450a5e271ec71406c7` |
| public | `/en/projects/interface-example/` |    404 |   1,677 | `59134c7f7e42d5e49aa5664c9a179c3b67893a083465bd899a7617228b77b0eb` |
| public | `/sk/projekty/ukazka-rozhrania/`  |    404 |   1,714 | `be7b40a0463b96e87f099f4544999a442d04351db6206f065643b4698453e120` |
| local  | `/en/projects/interface-example/` |    200 |  23,006 | `b5ad494c254fff181d977f12c176ee0c8793a7105f107054a0e3ad0040133457` |
| local  | `/sk/projekty/ukazka-rozhrania/`  |    200 |  23,411 | `a9e758cd349a92420f006ba677311861a0b4f74f2afd18772c33197cea67b10f` |

Public homepages returned `text/html` with `Content-Language: sk` or `en`, localized slogan and canonical URL, and `Cache-Control: no-store`. The script and stylesheet returned their expected MIME types and `public, max-age=31536000, immutable`. Responsive Hero posters returned `image/webp` and `public, max-age=3600`. The sitemap returned XML and `no-store`. In local mode, both detail fixtures returned 200 and `noindex`. In public mode, both detail fixture paths and the draft-only URL returned real localized 404s, with `noindex` and no fixture text in the body.

Public probes for `/.env`, the Phase 6 report, direct SSR bundle paths, an unknown private upload filename and dummy public/admin media IDs returned 404. The dummy media results came from the configuration without a database. The Phase 6 suite separately covered anonymous private media denial and access to published media with a database present.

## Known issues and Increment 1 gate

- **Existing artifact acceptance gap.** The server artifact contains synthetic fixtures even though public routes suppress them. The requirement for fixture-free production packaging is unmet. Carry this forward as a release blocker and establish the fixture-exclusion check when the production SSR bundle is separated.
- **Existing product state.** Phase 7 still has only the first guarded form increment. Contact delivery and newsletter integration are unavailable in the baseline. The passing suite exercises test handlers. [Phase 7 progress report](PHASE_7_REPORT.md)
- **Verification-only issues resolved.** Docker needed a local start. The first inline HTTP sampling attempt also failed because Windows PowerShell replaced Slovak literal characters when piping JavaScript to Node. The corrected probe used Unicode escapes and passed with the same build. Neither was an application failure.
- **Before Increment 1.** There is no unresolved local toolchain or test blocker to starting the Express adapter proof after review. The private SSR fixture finding remains open for production packaging. Increment 0 ended without provisioning, deployment, or mail, and awaits owner approval before Increment 1.

[Migration plan](CLOUDFLARE_MIGRATION_PLAN.md) · [Existing CI](../.github/workflows/ci.yml) · [Fixture catalog](../apps/web/src/content/projects.server.ts) · [Static and SSR wiring](../apps/api/src/web-runtime.ts)
