# LANZO Phase 2 visual homepage

Phase 2 implements the approved nine-section homepage in Slovak and English. The Express/Vite SSR flow still serves `/sk/` and `/en/`, redirects `/` to `/sk/`, and returns HTTP `404` for missing pages. Copy, imagery, section links and styles are available on initial load with JavaScript disabled. Both locale landing pages remain `noindex` during development of the public site.

## Implementation and reference comparison

| Area | Implementation and comparison |
| --- | --- |
| Header and hero | Desktop keeps the supplied wordmark, centered navigation, appearance and locale controls, left-side copy, and a blue interconnected scene on the right. The mobile layout stacks the copy over a larger, simplified render and puts appearance and locale controls inside a graphite menu. Projects is the main technical destination. The secondary action links to About while the intro video is pending. Availability and the four-step indicator require approved content or behavior. |
| About | Graphite band with copy on the left, a warm workspace illustration and a right-side icon column. The column identifies the portfolio’s subject areas. Mobile stacks all three. Biographical details, counts and experience figures require verification. |
| Projects | Three image-led cards with category chips on desktop, stacked on phones. The cards describe portfolio categories, with a visible note about project details. Project names, client links, outcomes, screenshots and carousel controls depend on published entries. |
| Testimonials | The dark band and pale, blue-outlined quote card are present. One localized empty state takes the place of the desktop card row until authorized quotations and attribution are available. |
| Journey | Desktop positions the timeline left of the mountain-route artwork and fades the illustration into the background. On mobile the image comes before the list. The list uses undated themes while verified milestones are pending. |
| Interests | Two angled image tiles, with goalkeeping and fitness shown in natural colour. On phones the pair sits below the heading and intro. |
| Thoughts | Three illustrated topic previews occupy the planned editorial card layout. The cards have subtle hover lift, image zoom and colour recovery on hover-capable devices. Article links, dates and reading times come with actual articles. |
| Contact and footer | Contact uses the split dark layout. The desktop footer has four columns on a light surface. The mobile footer uses graphite with the newsletter first. Delivery and subscriptions are pending, so the labelled control previews are disabled. Verified direct contact and social destinations are pending. The legal labels are plain text until reviewed pages are available. Consent UI and tracking integration are scheduled for Phase 8. |

The supplied boards informed the composition, alternating backgrounds, spacing, photo crops, shell width, card shapes and mobile menu. They present multiple staged panels, so comparison was visual at corresponding sections of the continuous page. The board’s artwork has been recreated as standalone illustrations in the same direction. Dark mode uses slate and graphite since the references show the default light presentation with alternating dark bands. [Desktop reference](design/homepage-desktop-user-reference.png) · [Mobile reference](design/homepage-mobile.png) · [Hero detail](design/3d-hero-detail-generated-reference.png)

## Code and assets

- `apps/web/src/public-app.tsx` assembles the homepage. `src/i18n/messages.ts` owns its two copy catalogs. Navigation, footer and visual primitives are separated under `src/components/`. Named sections live under `src/sections/`. The changes preserve the server rendering and hydration entries.
- `src/sections/hero/hero-artwork.tsx` owns the Phase 2 poster frame. It reserves the hero art space independently of the heading, calls to action and layout. Five localized module labels remain in HTML, with simplified visual treatment on mobile. Phase 3 can mount the Three.js scene inside this frame.
- The mobile menu uses a native modal dialog with keyboard dismissal, focus return, link navigation and target-heading focus. JavaScript-disabled navigation uses native disclosure. Light, Dark and System persist on the device, and the document bootstrap applies an explicit selection before the first styled paint.
- `src/styles/homepage.css` contains the theme, layout and motion tokens. The supplied black and white wordmarks and favicon are served from `apps/web/public/media/` as copies of the original SVGs. Manrope, Inter and JetBrains Mono are local variable WOFF2 subsets with Slovak and English glyph coverage. Licenses are packaged alongside the site assets. [Design tokens](DESIGN_SYSTEM.md) · [Font licenses](../apps/web/public/assets/font-licenses)
- `apps/api/src/web-runtime.ts` serves the copied media in production under `/media`. The Vite bundles continue to use the existing fingerprinted asset path. This phase adds zero package dependencies. The Three.js, database and CMS phases remain pending.

### Illustration prompts and output

The built-in image generation tool produced the illustrative media. The prompt set used the detailed scene as the hero edit target and the desktop board as the other images’ composition reference. The instructions called for standalone images with clear subjects and without surrounding site chrome, logos, readable copy or watermarks. The installed media is resized and encoded as WebP. [Workspace media](../apps/web/public/media)

| Saved assets | Prompt direction |
| --- | --- |
| `hero.webp`, `hero-small.webp` | Remove labels, text and leaders from the supplied detail. Preserve the L-dot core, all five modules, cyan connections, perspective and contact shadows. Use genuine transparency around the scene. |
| `workspace.webp`, `workspace-small.webp` | A wide, empty graphite workspace, mountain wallpaper on one monitor, warm amber shelves, dark slats, plants and a chair. |
| `journey.webp`, `journey-small.webp` | Wide warm dawn sky over layered cool mountain ridges, a rocky ascent with a small summit flag and a thin blue route. |
| `goalkeeping.webp`, `fitness.webp` | Two natural-colour tight editorial crops, a black-and-white goalkeeper glove resting on a ball on green turf and cast-iron dumbbells in warm gym side light. |
| `software.webp`, `services.webp`, `hardware.webp` | Generic interface shapes on a desktop monitor, a translucent cloud over golden alpine ridges, and a router test bench with an out-of-focus workstation. |
| `servers.webp`, `network.webp`, `code.webp` | Editorial views of server racks with small blue lights, blue Ethernet leads and amber indicators, and close-up abstract syntax colour on a graphite monitor. |

These images are illustrative. Approved portfolio media, personal photography and article art can replace them as content becomes available.

## Verification

| Check | Result |
| --- | --- |
| `pnpm lint`, `pnpm format:check`, `pnpm typecheck` | Passed locally on Windows. |
| `pnpm test` | All 11 reported tests and subtests passed in development and production. Checks include ordered SSR section markup, both locales with JavaScript disabled, desktop and mobile locale navigation, real localized `404`s, production poster delivery and hydration of the original server-rendered DOM. |
| Chromium interaction checks | Exercised explicit Light and Dark modes in both languages, persistence across reload and locale navigation, System following the browser preference, mobile keyboard open and Escape close, focus return, automatic close on section navigation and heading focus. Tested reduced-motion scrolling and transitions. |
| Chromium visual review | Compared full-page captures and open mobile menu states at 1440, 1024, 768, 390 and 320 CSS pixels. The captures covered English Light and Slovak Dark at desktop and phone sizes, plus Slovak Light at tablet and narrow-phone sizes. Verified that all images and fonts loaded, page width stayed within the viewport, and the Thoughts hover scale was suppressed with reduced motion. |
| Production build | Passed as part of `pnpm test`. Vite reported about 76.2 kB gzip JavaScript, 6.5 kB gzip CSS and 139.5 kB combined self-hosted font binaries. Hero WebP choices are about 64.8 kB and 176.8 kB. The remaining main-section images use lazy loading. |

The review captures are local build artifacts under `test-results/phase-2/`. [Desktop English Light](../test-results/phase-2/desktop-en-light.png) · [Desktop Slovak Dark](../test-results/phase-2/desktop-sk-dark.png) · [Mobile English Light](../test-results/phase-2/mobile-en-light.png) · [Mobile Slovak Dark](../test-results/phase-2/mobile-sk-dark.png) · [Mobile settings](../test-results/phase-2/mobile-settings.png)

Desktop and mobile review uses local Chromium only. Hosted CI, other browser engines, a physical mobile device and assistive-technology testing remain outside this verification pass.

Phase 3 awaits owner review and approval.
