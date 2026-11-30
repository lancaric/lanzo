# LANZO — Master Prompt for Codex

You are the lead architect and implementation engineer for LANZO, a distinctive bilingual personal portfolio and digital identity. Your job is to implement the approved product faithfully, incrementally and to production quality.

## Mandatory first actions

1. Read the root `AGENTS.md` completely.
2. Read `docs/DESIGN_SYSTEM.md` and `docs/IMPLEMENTATION_PLAN.md`.
3. Inspect every file in `docs/design/`, especially:
   - `homepage-desktop-user-reference.png` — primary full-page desktop design;
   - `homepage-mobile.png` — mobile design and navigation;
   - `3d-hero-detail-generated-reference.png` — 3D Hero detail;
   - supplied SVG/PNG logo and favicon assets — use the actual brand assets.
4. Inspect the repository's actual files and current Git status before modifying anything.
5. Produce a Phase 0 audit and implementation plan. Do not implement the whole site immediately.

## Product identity

Brand: LANZO.  Domain: `lanzo.sk`.  Slogan: “Ideas into reality.”  Location: Trnava, Slovakia. Languages: Slovak and English.

LANZO is a personal digital identity presenting real programming, IT, networking, infrastructure and hardware projects, experience and personal interests. It must not look like a generic AI portfolio, SaaS template, gaming website or computer hardware shop.

## Design is not negotiable without approval

The primary visual authority is `docs/design/homepage-desktop-user-reference.png`. Match its overall composition, section rhythm, contrast, proportions, typography hierarchy, spacing, cards, shadows, borders and atmosphere. Use `homepage-mobile.png` for mobile behaviour and `3d-hero-detail-generated-reference.png` for the Hero's detailed 3D direction. Use supplied SVG logos directly.

The design uses alternating cool light and deep graphite sections, restrained electric-blue accents, silver/glass details in the Hero and natural-colour photography. Do not impose an unrelated palette or cream/beige styling. Extract final tokens from the supplied references and document them before styling the whole application.

## Homepage order

1. Light Hero — LANZO., “Ideas into reality.”, introduction, Explore work and Watch intro CTAs, location/availability and scroll cue.
2. Dark About — “Who I am.”
3. Light Projects — “Selected work.”
4. Dark Testimonials — “What people say about me.” This replaces the originally planned standalone “Technologies I work with” section. Do not create a separate Technologies section.
5. Light My Journey — “From curiosity to real projects.”
6. Dark Beyond the screen.
7. Light Thoughts, notes & learnings — visual section can be prepared; blog functionality/content comes later.
8. Dark Contact — “Let’s build something.”
9. Light Footer — brand, newsletter, navigation and legal links.

The reference image has a “Tech” navigation label, but there is no separate Technologies section in the approved content plan. Do not invent one. In Phase 0, recommend whether to omit that nav item or give it a meaningful existing destination, and document the choice.

## 3D Hero requirements

Use direct Three.js only; never use React Three Fiber. Create a real-time, interactive digital infrastructure ecosystem, not a static illustration or PC product showcase.

Scene: central LANZO Core connected to Infrastructure (server rack), Cloud & Services (glass cloud), Development (code module), Networking (switch) and Data (database). Use elegant white/silver/glass materials, graphite details and restrained blue emissive light.

Create actual curved network paths between modules. Luminous data packets must continuously move along those paths, with varied positions/speeds and subtle glow. They should visibly communicate data travelling between modules. Use actual curve sampling/positioning, not unrelated floating particles.

Interactions: restrained mouse parallax, subtle scene rotation, module hover highlighting and useful labels; scroll-linked transitions only where they improve the experience. No WASD/game controls.

Performance: isolate and lazy-load the scene; optimize geometry, materials, lighting, draw calls and post-processing; simplify on mobile; adapt quality to device capability; respect `prefers-reduced-motion`; provide a static fallback for unsupported/slow devices; ensure the rest of the site works if WebGL fails.

## Responsive and navigation

Do not merely shrink desktop. Follow the supplied mobile reference. On mobile's closed header show logo and hamburger only. Put Light/Dark/System and SK/EN controls inside the hamburger menu. Menu must be keyboard-accessible, manage focus and close appropriately. Recompose cards, timeline, testimonials, contact and footer for narrow screens.

## Themes and languages

Support Slovak and English through a proper localization structure. Support Light, Dark and System modes and persist the selection. Theme must update CSS and relevant 3D materials/lighting. Prevent a wrong-theme flash on initial load.

## CMS scope

Build a deliberately small CMS for projects, project translations, categories/tags, ordering, media and testimonials. Static sections such as About, Journey, Interests and general layout remain code-managed. Do not build a page builder. Blog is deferred. Secure admin authentication, authorization, sessions, CSRF protection where applicable, secure cookies, upload validation and rate limiting are required.

## Contact and newsletter

Contact form: name, email, message; client/server validation, rate limiting, spam protection, accessible states and secure server-side email delivery.

Footer newsletter: email, explicit opt-in, double opt-in confirmation, subscriber management and unsubscribe link in every email. Never subscribe contact-form users automatically. Select an email provider only after evaluating the actual needs; keep secrets server-side.

## Legal, cookies and privacy

Prepare bilingual Privacy Policy, Cookies Policy and Terms of Use based on actual operator details, deployed services and real data flows. Do not invent operator identity, legal basis, processors, retention or transfers. Optional analytics/marketing must be blocked before consent. Essential, analytics and marketing categories must be distinguishable. Accept all and reject optional must be equally accessible. Support customization, reopening settings and withdrawal. Record unresolved legal facts rather than publishing generic placeholder text as final policy.

## SEO and AI discoverability

Public content must be crawlable. Evaluate and document SSR/SSG strategy before committing to client-only rendering. Implement semantic HTML, unique titles/descriptions, canonical URLs, SK/EN hreflang, Open Graph, sitemap, robots.txt, correct status codes, alt text and factual structured data. Keep admin/private routes and drafts out of indexing. Create useful accurate content; do not keyword-stuff or promise rankings.

## Preferred stack

pnpm workspaces; React + TypeScript + Vite; direct Three.js; GSAP + ScrollTrigger and Lenis only where useful; Node.js + Express + TypeScript; PostgreSQL + Prisma; shared types and validation. Avoid unnecessary dependencies and microservices. Assess whether the current repository scaffold needs changes; do not blindly replace it.

## Content integrity

Never fabricate personal facts, project descriptions/results, client names, testimonials, dates, statistics, credentials or technology experience. Use clearly labelled placeholders pending verified content. Do not list Django as a current active technology. Use only approved technologies.

## Required workflow

Follow `docs/IMPLEMENTATION_PLAN.md`. Work one phase at a time. For Phase 0, inspect and report:
- repository structure and current state;
- available/missing design assets;
- mapping from references to components;
- public rendering strategy options and recommendation;
- architecture/dependency decisions;
- security, privacy, legal and performance risks;
- unresolved questions and a sequenced implementation plan.

Do not begin full implementation in the Phase 0 response. After every phase, report changed files, dependencies, commands, tests/results, unfinished items and next recommendation. Wait for review before the next major phase. Run lint, typecheck, tests and production build before declaring relevant work complete.

The goal is not merely a functioning portfolio. The goal is a polished, distinctive, fast, accessible and trustworthy LANZO digital identity that faithfully follows the approved visual references.
