# LANZO Implementation Plan

Implement in reviewable phases. Do not skip ahead or build the whole product in one pass.

## Phase 0 — Repository and design audit

- Read `AGENTS.md`, this plan and all design references.
- Inventory assets and identify missing content.
- Inspect the actual starter repository before changing it.
- Map the approved design to components and routes.
- Decide and document the public SSR/SSG strategy compatible with the chosen stack.
- List unresolved product, legal, hosting, email and storage decisions.
- Deliver an audit and plan; do not start full implementation yet.

## Phase 1 — Engineering foundation

- Configure pnpm workspace, TypeScript, linting, formatting and test tooling.
- Configure frontend and API development/build scripts.
- Add environment validation and `.env.example`.
- Establish shared types and validation conventions.
- Verify clean install, development startup and production builds.

## Phase 2 — Design system and responsive static site

- Extract final tokens from the references and document them.
- Implement typography, layout primitives, navigation, footer and reusable UI.
- Implement SK/EN localization and Light/Dark/System theme.
- Build the homepage sections in approved order with verified content or clearly marked placeholders.
- Implement responsive desktop/tablet/mobile layouts.
- Verify against desktop and mobile references before proceeding.

## Phase 3 — Three.js Hero

- Build an isolated, lazy-loaded direct Three.js scene.
- Create central LANZO Core and five connected modules.
- Add curved paths and data packets that move along the paths.
- Implement materials, lighting, restrained parallax and hover states.
- Integrate scroll behaviour carefully.
- Add mobile simplification, reduced-motion handling, adaptive quality and static fallback.
- Profile performance and verify WebGL failure does not break the page.

## Phase 4 — Public content and rendering

- Implement crawlable public routes and project detail pages.
- Implement metadata, canonical URLs, hreflang, Open Graph, sitemap, robots.txt and factual structured data.
- Verify status codes and indexing rules.

## Phase 5 — Database, API and authentication

- Approve the data model before migrations.
- Implement PostgreSQL/Prisma migrations.
- Implement Express modules, validation, errors and secure admin authentication/session management.
- Add security controls and tests.

## Phase 6 — CMS

- Projects CRUD, translations, categories/tags, ordering and publication state.
- Testimonials CRUD and publication state.
- Media upload/management and validation.
- Do not build a page builder. Blog CRUD is deferred.

## Phase 7 — Contact and newsletter

- Select email provider and document why.
- Implement contact form with validation, rate limiting and spam protection.
- Implement newsletter opt-in, double opt-in, subscriber management and unsubscribe.
- Verify email deliverability and failure states.

## Phase 8 — Consent and legal pages

- Inventory actual cookies, scripts, providers and data flows.
- Implement consent categories and block optional scripts before consent.
- Implement accept, reject, customize, reopen and withdraw flows.
- Draft bilingual legal pages from verified operator/service details; do not publish invented legal statements.

## Phase 9 — Launch audit

- Responsive, accessibility, security, SEO and performance audits.
- Automated and manual end-to-end tests.
- Production build and deployment rehearsal.
- Document backup, restore, monitoring and operational procedures.

At the end of every phase, report changed files, dependencies, commands, tests/results, unresolved issues and the proposed next phase. Wait for review before starting the next major phase.
