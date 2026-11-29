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
