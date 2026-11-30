# LANZO Design System

## Source of truth

The primary visual source is `docs/design/homepage-desktop-user-reference.png`. The mobile source is `docs/design/homepage-mobile.png`. The 3D Hero source is `docs/design/3d-hero-detail-generated-reference.png`.

Do not use an older suggested palette as a rigid specification. The desktop reference is the authority. The following are initial sampled/approximate starting points from the supplied image; refine them by visual comparison and document final tokens before implementation.

## Colour direction

- Light page surfaces: cool white and very light neutral grey (the supplied image's sampled light regions are approximately RGB 242–247, with subtle variation).
- Dark sections: deep graphite with a slight cool/blue undertone (sampled dark region approximately RGB 19, 25, 29).
- Main text: near-black on light surfaces and near-white on dark surfaces.
- Accent: vivid but restrained electric blue, most visible in the Hero's network paths, packet glow and active states.
- Supporting details: neutral silver/grey borders and surfaces.

Avoid cream, beige and brown as dominant interface colours. Do not make the whole site monochrome: keep photographs in natural colour.

Before coding components, create CSS custom properties for at least:
- light page/background/surface/text/muted/border;
- dark page/background/surface/text/muted/border;
- accent/accent-hover/accent-glow;
- shadows, radii, spacing scale, content widths and motion durations.

## Typography

Direction: Sora or Manrope for display/headings, Inter for body copy, JetBrains Mono for small technical labels. Select exact families/weights after checking availability, licensing and performance. Define a consistent responsive type scale.

## Section rhythm

Follow the approved order and light/dark alternation in the desktop reference:
1. Light Hero
2. Dark About
3. Light Projects
4. Dark Testimonials
5. Light My Journey
6. Dark Beyond the screen
7. Light Thoughts
8. Dark Contact
9. Light Footer

## Cards and imagery

Use the reference's clean cards, restrained borders/shadows, controlled corner radii and clear typographic hierarchy. Photos retain their natural colours. The Thoughts cards have a subtle hover scale, image zoom and colour reveal where appropriate. Avoid exaggerated spring/bounce effects.

## Hero materials and motion

Use elegant white/silver/glass surfaces, graphite details and restrained blue emissive lighting. The central LANZO Core connects Infrastructure, Cloud & Services, Development, Networking and Data. Curved paths carry actual moving data packets. The visual should read as a digital infrastructure ecosystem, not a PC product display.

## Responsive design

Use the supplied mobile reference as the authority. In the closed mobile header show only the logo and hamburger. Put Light/Dark/System and SK/EN controls inside the hamburger menu. Recompose sections for mobile rather than scaling the desktop layout down.

## Motion and accessibility

Use motion to clarify hierarchy and add polish, not to block content. Respect reduced motion, keyboard navigation and touch input. Avoid requiring hover to reveal essential information.

## Phase 2 implementation tokens

The Light presentation follows the desktop reference. The Dark presentation keeps the section contrast with slate surfaces between the near-black bands. The mobile footer uses the graphite treatment seen in the mobile board. These tokens are defined in [homepage.css](../apps/web/src/styles/homepage.css).

| Token | Phase 2 value |
| --- | --- |
| Reference samples | Light margin `#F2F3F7`, Projects `#F4F5F7`, About `#0D1216`, Testimonials `#101419`, Interests `#12171D`, and active navigation blue `#165AEA`. |
| Core surfaces | Light base `#F2F3F7`, alt `#F6F6F9`, card `#F3F4F8`, raised `#FAFBFE`. Dark base `#161D25`, alt `#1C2530`, card `#202A35`, raised `#283543`. Permanent graphite bands use `#0D1216` to `#12171D`. |
| Ink, supporting copy and borders | Light uses `#090E14`, `#47515C`, `#CDD4E0`. Dark uses `#F4F6FA`, `#B5C2D0`, `#394859`. Link colour uses `#0F4AC8` or `#8DCFFF` by theme. Accent blue `#165AEA` denotes selection. The brighter `#26ABFF` is used for decorative emphasis. |
| Typography | Manrope 700–800 for display, Inter 400–700 for reading and controls, JetBrains Mono 600 for technical labels. Self-hosted variable WOFF2 subsets include English and Slovak glyphs and use `font-display: swap`. The wordmark uses the supplied black and white SVG artwork. |
| Type scale | Body `1rem` at `1.5` line height, technical eyebrow `0.76rem`, section titles `clamp(2.15rem, 3.5vw, 3.6rem)`, and hero slogan `clamp(2.15rem, 3.85vw, 4.2rem)` on desktop. |
| Layout | `83rem` maximum content width, fluid desktop gutters `1.3–5.5rem`, grid gap `1–1.85rem`, and standard desktop band padding `2.1–3.75rem`. Mobile bands use `2.5rem`. Full-width surfaces preserve the alternating section order. |
| Shape and depth | Cards `1rem`, pill radius `100vmax`, input radius `0.7rem`, and menu setting group radius `0.95rem`. Card shadow `0 0.6rem 1.35rem #050E2414, 0 0.1rem 0.25rem #0A172615`. Raised controls use `0 0.35rem 0.8rem #070F2325`. |
| Responsive layouts | Below `56rem`, use the compact header, stacked hero and mobile Journey art. Below `38rem`, stack cards and Contact, and move the newsletter to the top of the footer. At `23rem` and below, use a single column for contact fields. |
| Motion | Transitions use `200ms cubic-bezier(0.2, 0.7, 0.24, 1)`. Thoughts hover scales the card to `1.016` and the image to `1.045` on hover-capable devices. Reduced motion removes scrolling animation, transitions and hover movement. The hero poster is static. |

Font licenses are included in the deployed build. The three families use SIL OFL 1.1. [Bundled licenses](../apps/web/public/assets/font-licenses) · [Google Fonts CSS API](https://developers.google.com/fonts/docs/css2)
