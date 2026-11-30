# LANZO · Phase 4 implementation report

**29 November 2026 · Public content and rendering · Owner review**

Phase 4 adds server-rendered project details, bilingual navigation and page-specific search and social metadata to the existing Express and Vite application. The confirmed canonical origin is `https://lanzo.sk`. The project pages use the homepage typography, theme tokens, header and footer.

## Routes and content

| Stable identity | Slovak | English |
| --- | --- | --- |
| `fixture-interface` | `/sk/projekty/ukazka-rozhrania/` | `/en/projects/interface-example/` |
| `fixture-hosting` | `/sk/projekty/ukazka-hostingu/` | Draft translation, its URL returns `404` |

The server-side catalog groups translations by project identity and filters by per-language publication status and deployment mode before resolving paths. The bilingual fixture uses independently chosen slugs. The Slovak-only fixture has no English switch or alternate-language tag. Published pages omit the request query from canonical URLs. A known route missing its final slash redirects with HTTP `308` and preserves the query. Unknown and unpublished detail routes return HTTP `404` with localized markup and `X-Robots-Tag: noindex`.

In local and staging modes, the existing category cards link to the available fixture details. Each detail identifies itself as a test fixture and uses existing illustrative media with localized alt text. The client hydrates the exact route model sent in the HTML. That model contains the active page and its allowed links. The complete fixture catalog lives in the server build.

The SSR head emits a unique title and description, an absolute self-canonical, reciprocal `sk`/`en` alternates for available translations, Open Graph fields and Schema.org `WebPage` JSON-LD. The homepage also specifies `x-default`, pointing to `/sk/`. Structured data describes the rendered page and its image using the visible title, description and language. [Schema.org WebPage](https://schema.org/WebPage)

## Deployment and indexing

| `LANZO_SITE_MODE` | Access | Indexing and discovery |
| --- | --- | --- |
| `local` (default) | Loopback binding and local Host names. Fixture pages are available for development and testing. | Responses carry `noindex`. `robots.txt` disallows crawling. The diagnostic sitemap lists both homepages and the three available fixture translations. |
| `staging` | Production build with HTTP Basic gate in front of HTML, assets, API and sitemap. `robots.txt` remains reachable. | Anonymous requests to protected endpoints receive `401`. All responses carry `noindex`. The sitemap requires credentials and robots disallows crawling. |
| `public` | Explicit opt-in with a production build. The launch catalog is available anonymously. | The canonical sitemap is advertised in `robots.txt`. The launch catalog currently has the two locale homepages. Fixture details, draft slugs and preview paths return `404`. |

For a staging deployment, set `LANZO_SITE_MODE=staging` and a unique `LANZO_STAGING_PASSWORD` of at least 24 characters in the environment. The username is `lanzo`. Terminate HTTPS at the deployment ingress before exposing staging. Use local mode for direct loopback access. The HTTP gate controls who can read staging content, and robots directives control crawler behavior. [Google Search Central on robots and password protection](https://developers.google.com/search/docs/crawling-indexing/robots/intro)

## Changes by area

| Area | Files |
| --- | --- |
| Shared contracts and SSR | [Shared types](../packages/shared/src/index.ts), [route and sitemap resolver](../apps/web/src/public-page.ts), [server entry](../apps/web/src/entry-server.tsx), [HTML shell](../apps/web/index.html), [hydration entry](../apps/web/src/main.tsx) |
| Project content and metadata | [Server catalog](../apps/web/src/content/projects.server.ts), [detail page](../apps/web/src/pages/project-detail.tsx), [metadata](../apps/web/src/components/seo/public-head.tsx) |
| Presentation and localization | [Public app](../apps/web/src/public-app.tsx), [header](../apps/web/src/components/navigation/header.tsx), [footer](../apps/web/src/components/footer/site-footer.tsx), [homepage sections](../apps/web/src/sections/homepage-sections.tsx), [messages](../apps/web/src/i18n/messages.ts), [styles](../apps/web/src/styles/homepage.css) |
| HTTP runtime and configuration | [Server](../apps/api/src/server.ts), [web runtime](../apps/api/src/web-runtime.ts), [site access](../apps/api/src/site-access.ts), [environment validation](../apps/api/src/env.ts), [environment example](../.env.example) |
| Regression checks | [Integration runner](../tests/integration/foundation.test.mjs), [project and deployment checks](../tests/integration/projects.mjs) |

The implementation uses the existing workspace dependencies.

## Verification

| Check | Actual result |
| --- | --- |
| `pnpm lint`, `pnpm format:check`, `pnpm typecheck` | Passed on Windows with Node 22.19.0 and pnpm 10.0.0. |
| `pnpm test` and production build | Passed all 23 tests and subtests. The command built the shared package, Vite client and SSR entries, and Express server, then exercised development and production listeners. |
| Direct requests and localized navigation | Chromium loaded both detail URLs with JavaScript disabled and followed language links in both directions, including the mobile fallback menu. The Slovak-only page linked back to the homepage projects section, where the fixture detail link worked. The hydrated mobile menu also switched theme and language. |
| Metadata | Verified exact canonical and reciprocal alternate URLs, titles, descriptions, Open Graph URL/title/image/locale/alt fields, and parsed JSON-LD for both detail pages. A request with an alternate Host header still emitted the configured canonical origin. |
| Status codes | Confirmed query-preserving `308` redirects for known paths and genuine localized `404` responses for missing slugs, wrong locale route segments, drafts and private preview paths. Verified `HEAD` status and empty response bodies for a present and an unpublished project. |
| Sitemap and indexing | Checked content types, crawler rules and exact sitemap URL sets in local, staging and public modes. Public HTML, the client entry and the sitemap excluded fixture and draft slugs. Verified staging `401` responses for anonymous and invalid credentials, and authenticated `noindex` and non-cacheable protected responses. |
| Homepage and Hero regression | Existing SSR, responsive navigation, hydration and Three.js interaction, reduced-motion, fallback and cleanup tests passed. |

Vite emitted the existing size warning for the lazy Three.js chunk. The built Hero chunk was 149.38 kB gzip and the client entry was 77.91 kB gzip.

## Remaining inputs

The public project catalog awaits approved project names, descriptions, translations, screenshots and social preview images. Deployment verification in this phase used local servers. DNS, HTTPS and live crawler behavior remain to be checked on the deployment.

Phase 5 requires owner review and approval.
