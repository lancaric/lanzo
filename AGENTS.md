# LANZO — Repository Instructions

These instructions apply to the entire repository. Read them before changing files.

## 1. Product direction

LANZO is a personal digital identity and portfolio. It presents real IT work, programming, networking and infrastructure projects, experience, learning and personal interests. It must feel like a carefully crafted personal brand, not a generic developer template.

Do not make it look like:
- a generic AI-generated developer portfolio;
- a gaming website or interactive game;
- a computer-hardware e-commerce/product showcase;
- a generic SaaS landing page.

Never invent personal facts, clients, testimonials, dates, statistics, project outcomes, qualifications or credentials. Use clearly marked placeholders until verified content is supplied. Do not list Django as a current active technology. List only technologies the owner currently uses or explicitly approves.

## 2. Design references — authoritative hierarchy

Inspect every asset in `docs/design/` before implementing visual work.

Priority:
1. `docs/design/homepage-desktop-user-reference.png` — primary source of truth for the full homepage's visual identity, section composition, proportions, spacing, contrast and overall atmosphere.
2. `docs/design/homepage-mobile.png` — source of truth for mobile layout and mobile navigation behaviour.
3. `docs/design/3d-hero-detail-generated-reference.png` — source of truth for the 3D Hero's composition, objects, materials, lighting and network concept.
4. Supplied SVG/PNG logo and favicon files — use the actual brand assets; do not approximate them with text or a similar font.

If references conflict, use the most specific reference for that component. Do not replace the approved visual direction with a new design. Do not treat old suggested HEX values as mandatory; derive and document the design tokens from the supplied primary reference.

## 3. Visual direction

- Follow the primary desktop reference closely.
- Alternate light and dark sections in the approved order.
- Light surfaces are cool white / very light neutral grey, not cream or beige.
- Dark surfaces are deep graphite / near-black, with restrained blue light accents.
- Blue is most prominent in the 3D Hero and appears sparingly elsewhere.
- Use natural-colour photography. Do not force all photographs into monochrome.
- Preserve the reference's clean typography hierarchy, generous spacing, subtle borders, rounded cards, restrained shadows and premium technological atmosphere.
- Extract exact working design tokens after inspecting the image. Document colour values, typography, spacing, radii, shadows, breakpoints and motion conventions in `docs/DESIGN_SYSTEM.md`.
- Typography direction: Sora or Manrope for headings, Inter for body, JetBrains Mono for technical labels. Verify font licensing and loading strategy before shipping.

## 4. Approved homepage content and order

Follow the composition in the supplied desktop reference:
1. Hero
2. About — “Who I am.”
3. Projects — “Selected work.”
4. Testimonials — “What people say about me.”
5. My Journey — “From curiosity to real projects.”
6. Beyond the screen.
7. Thoughts, notes & learnings.
8. Contact — “Let’s build something.”
9. Footer with newsletter, navigation and legal links.

The Testimonials section replaces the originally proposed standalone “Technologies I work with” section. Do not add a separate Technologies section. The reference image contains a “Tech” navigation label; do not create an unsupported section just to preserve that label. Omit or repurpose that navigation item only after documenting a sensible destination and confirming it does not imply a separate technology section.

Blog content and full blog functionality are planned for a later phase. The visual section may be prepared, but do not fabricate articles.

## 5. Hero and Three.js

The Hero is a light, dominant, real-time 3D digital ecosystem. It is not a PC product ad, hardware shop display, digital room or game.

Composition:
- Left: “LANZO.”, “Ideas into reality.”, short introduction and primary/secondary CTAs.
- Right: central LANZO Core and connected technological modules.
- Modules: Infrastructure, Cloud & Services, Development, Networking and Data.
- Materials: elegant white/silver/glass with graphite details and restrained blue emissive accents.
- Curved paths connect the modules.

Moving data packets are a required feature. They must travel along the actual curved paths continuously, with varied positions and subtle glow. They must visually communicate data moving between modules. Do not fake this with unrelated floating particles.

Interactions may include restrained mouse parallax, subtle scene rotation, module hover highlighting, informative labels and scroll-linked camera/scene transitions. The scene must not require keyboard/game controls.

Technical requirements:
- Use Three.js directly. Do not use React Three Fiber.
- Isolate the scene in its own modules and lazy-load it.
- Keep geometry, materials, lighting, draw calls and post-processing efficient.
- Use adaptive quality where appropriate.
- Provide a graceful static fallback if WebGL is unavailable or device performance is poor.
- Respect `prefers-reduced-motion`.
- Simplify the scene on mobile while retaining the central core and connected-network concept.
- Ensure the rest of the page remains usable if the 3D scene fails.

## 6. Responsive behaviour

Do not merely shrink the desktop design. Follow the mobile reference and adapt layouts intentionally.

Mobile header:
- Brand logo on the left; hamburger on the right.
- Hide theme and language controls from the closed header.
- Put appearance controls (Light / Dark / System) and language controls (SK / EN) inside the hamburger menu.
- The menu must be accessible, keyboard-operable, manage focus correctly and close appropriately after navigation.

Use single-column layouts where appropriate, readable timeline layouts, mobile-friendly project/testimonial carousels, suitable touch targets, responsive images and a mobile-optimized 3D Hero.

## 7. Sections and interactions

- About: personal introduction, verified education/experience and an appropriate real photograph or workspace visual.
- Projects: mixed portfolio of software, web, infrastructure, networking and hardware projects. Cards link to individual project details where available.
- Testimonials: real approved quotations only; author, role/context and photo only when supplied and authorized. No fake reviews.
- My Journey: timeline with verified milestones and dates only.
- Beyond the screen: football/goalkeeping, fitness and personal interests, using natural-colour photography.
- Thoughts: article cards with image, category, title, date and reading time when real data exists. Hover should subtly enlarge the card, gently zoom the image and reveal its natural colours where a muted treatment is used.
- Contact: accessible form with server-side validation, abuse protection and secure email delivery.
- Footer: brand/social links, newsletter subscription, navigation and legal links.

## 8. Theme and localization

Support Slovak and English. All user-facing copy must be localizable; do not scatter ad-hoc language ternaries through components.

Support Light, Dark and System modes and persist the user's selection. Theme changes must update CSS tokens and the 3D scene's materials/lighting where relevant. Avoid a flash of the wrong theme during initial load.

## 9. CMS scope

CMS is intentionally limited to dynamic content. It manages:
- projects and their translations;
- project categories/tags and ordering;
- media assets;
- testimonials and their translations;
- later, blog articles.

Static sections (About, Journey, Interests, section layouts, design and general site copy) are edited in source code. Do not build a page builder or broad visual website editor.

Secure admin authentication, authorization, session handling, CSRF protection where applicable, secure cookies, rate limits and upload validation are required.

## 10. Preferred stack and architecture

Preferred stack:
- pnpm workspaces monorepo;
- React + TypeScript + Vite for frontend development/build;
- direct Three.js;
- GSAP + ScrollTrigger and Lenis only where they materially improve the experience;
- Node.js + Express + TypeScript;
- PostgreSQL + Prisma;
- shared types/validation in a shared package.

Evaluate the public rendering strategy before committing to a client-only SPA. Public content must be crawlable and available to search engines. Document SSR/SSG trade-offs and choose an approach compatible with the selected stack. CMS/admin routes may be client-rendered and must not be indexed.

Keep modules cohesive. Avoid needless abstractions, microservices and dependencies.

## 11. Privacy, newsletter and legal readiness

Cookie consent must prevent optional analytics/marketing technologies from loading before valid consent. Essential, analytics and marketing categories must be distinguished. Accept all and reject optional must be equally accessible. Users must be able to customize, reopen settings and withdraw consent.

Newsletter requires explicit opt-in, double opt-in confirmation and a working unsubscribe link in every campaign. Do not subscribe contact-form users automatically.

Prepare Privacy Policy, Cookies Policy and Terms of Use pages from the actual deployed data flows and services. Do not publish generic placeholder legal text as final policy. Do not invent the operator identity, legal bases, retention periods, processors or international transfers. Track unresolved legal facts in documentation.

## 12. SEO and discoverability

Implement crawlable public pages, semantic HTML, unique titles/descriptions, canonical URLs, SK/EN hreflang, Open Graph metadata, sitemap, robots.txt, correct status codes, useful alt text and appropriate factual structured data. Keep admin, private routes and drafts out of indexing.

Prepare useful, accurate content for search engines and AI-powered search. Do not keyword-stuff or promise rankings.

## 13. Engineering, accessibility and testing

- Inspect files before editing; preserve existing working functionality.
- Keep secrets out of source control; maintain `.env.example`.
- Validate API inputs and uploaded files.
- Use secure authentication/session handling and rate limits for public forms.
- Use semantic HTML, labels, visible focus, keyboard interaction and suitable contrast.
- Respect `prefers-reduced-motion`.
- Test desktop, tablet and mobile.
- Run lint, typecheck, tests and production build before declaring a phase complete.
- Report changes, commands, tests/results, known issues and unfinished work honestly.
- Implement one phase at a time; do not build the entire application in one uncontrolled operation.
