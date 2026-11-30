# LANZO · Phase 3 implementation report

**29 November 2026 · Interactive Three.js Hero · Owner review**

The homepage now opens with the approved poster and upgrades in place to a live LANZO Core with five connected modules. The server sends the wordmark, introduction, CTAs, localized module descriptions and responsive poster in its first HTML response. The live renderer stays inside the existing artwork frame.

## Visual review

| Reference | Implementation |
| --- | --- |
| [Detailed ecosystem](design/3d-hero-detail-generated-reference.png) | A graphite L-dot chip sits on layered silver, cyan and translucent plates. The rack is at upper left, cloud behind the core, laptop on the right, Ethernet switch at lower left and storage stack at lower right. The desktop callouts point to their equipment. Blue branches converge at the core and the outer route curves up behind the cloud. |
| [Desktop homepage](design/homepage-desktop-user-reference.png) | The scene occupies the right side of the approved light hero. The original copy and two actions keep their Phase 2 positions on the left. The Dark presentation adjusts ambient light, metal colour and shadows against the existing dark surface. |
| [Mobile homepage](design/homepage-mobile.png) | The core and all five silhouettes sit beneath the CTAs. A tighter orthographic frame uses the available width. A tap shows one localized description, leaving the small artwork clear at rest. The motion control sits below the network. |

**Review captures** from the local production build

| Live desktop | Live phone layout | Fallback |
| --- | --- | --- |
| [English Light](phase-3/desktop-en-light.png) · [English Dark](phase-3/desktop-en-dark.png) | [English Light](phase-3/mobile-en-light.png) · [Slovak Dark, DPR 2](phase-3/mobile-sk-dark.png) | [English Light, WebGL creation denied](phase-3/desktop-en-fallback.png) |

The reference has stronger refraction, bloom and floor reflections. The live scene approximates those effects with a procedural studio reflection map, transparent geometry, textured contact shadows and small packet halos. These choices keep the original layout and silhouettes legible without full-screen post-processing.

## Architecture and behavior

| Boundary | Responsibility |
| --- | --- |
| [HeroArtwork](../apps/web/src/sections/hero/hero-artwork.tsx) | Owns the SSR poster, accessible figure, SK/EN pause control and enhancement lifecycle. It waits for visibility and poster decoding, then imports the scene. The canvas takes over only after a successful render. The localized HTML descriptions are available to assistive technology. |
| [Renderer and lifecycle](../apps/web/src/three/hero-scene.ts) | Owns WebGL 2, the orthographic camera, studio lighting, module picking, callout projection, resize handling, frame scheduler and teardown. Pointer movement eases the camera a short distance around the core. A hit changes the corresponding pedestal rim and caption. Animation runs outside React. |
| [Module construction](../apps/web/src/three/modules.ts) and [surface textures](../apps/web/src/three/surfaces.ts) | Build beveled plates, equipment details, cloud contours, the studio environment and the core badge. The badge uses the original L and dot path outlines from the supplied favicon. Geometry and textures are generated locally. |
| [Network](../apps/web/src/three/network.ts) | Each of five branches and the closed perimeter owns a Catmull–Rom curve. Its tubes and packets share the same curve object. Each packet samples arc-length position and tangent from elapsed time, route length, speed, direction and phase offset. Two instanced draws cover the moving bodies and halos. |
| [Production browser checks](../tests/integration/hero.mjs) | Exercise progressive enhancement, interaction, failure and repeated teardown through the public homepage. An opt-in capture mode writes the screenshots and reports frame and GPU resource measurements. |

The only added direct production dependency is `three@0.187.0`. Its TypeScript declarations are a development dependency. The SSR and Express architecture continues to serve both locale routes.

## Motion, quality and recovery

- Desktop caps the pixel ratio at 1.65. Below 56 rem, or with at most four reported logical processors, the compact tier caps it at 1.15, disables multisample antialiasing, reduces mesh and path subdivisions and draws nine packets. Desktop draws eighteen.
- Each timing window covers at least 30 active intervals and two seconds. A sustained average slower than 30 fps lowers the pixel ratio to at most 0.8. A second slow window releases WebGL and displays the poster.
- Scrolling the figure offscreen or hiding the document suspends the frame loop. A manual pause stops packet travel and camera easing, survives a responsive scene rebuild and still permits one-off updates for resize, lighting and selection.
- Reduced motion on entry leaves the scene chunk unrequested. Enabling reduced motion while the scene is running releases it. Disabling the preference permits enhancement again.
- Initialization and import errors retain the poster. Losing the live WebGL context immediately restores it. Leaving and returning to the artwork permits one recovery attempt after context loss. A second loss keeps the poster for that mount.

## Rendering measurements

The instrumented production run used Windows, Node 22.19.0, pnpm 10.0.0 and Chromium 159.0.8154.6 with ANGLE/D3D11 on Intel UHD Graphics. The browser probe counted native draw submissions and triangles. Frame intervals came from successive on-screen clears during a 2.4-second sample. Both viewport profiles used the same physical GPU.

| Measurement | Desktop · 1440 × 900, DPR 1 | Phone emulation · 390 × 844, DPR 2 |
| --- | ---: | ---: |
| Drawing buffer | 849 × 487 | 448 × 295 |
| Frames per second | 60.0 | 60.0 |
| Median / 95th percentile frame interval | 16.7 / 17.7 ms | 16.7 / 17.2 ms |
| Draws / triangles per frame | 82 / 29,906 | 82 / 11,116 |
| Live WebGL buffers / textures / programs | 245 / 16 / 11 | 245 / 16 / 11 |
| Scene chunk request to first observed on-screen frame | 1,259 ms | 335 ms |

The startup interval includes loading the chunk, scene construction, driver work and submission of the first observed on-screen frame. The poster remains available during that interval. The compact profile submitted about 63% fewer triangles. A separate desktop run on the SwiftShader software backend measured 18.5 fps during the transition to low resolution and subsequently returned to the poster.

The production client entry is **77.58 kB gzip**, CSS **6.76 kB gzip**, and the independently loaded scene **149.38 kB gzip**. The scene makes no additional model or texture requests. The responsive posters weigh 64,808 and 176,774 bytes. Both the small poster and the scene fit the audit budgets of 180 kB and 350 kB respectively. Vite emits its size warning for the roughly 583 kB minified scene chunk.

## Verification

| Check | Actual result |
| --- | --- |
| Repository checks | `pnpm lint`, `pnpm format:check`, `pnpm typecheck` and `pnpm test` passed. The test command ran the workspace production build, started development and production servers and passed all 15 reported tests and subtests. |
| SSR and enhancement | Existing localized routing, genuine 404s, no-JavaScript navigation and hydration checks passed. Both live profiles requested one scene chunk after motion was enabled. The figure's measured position and dimensions matched before and after enhancement. |
| Interaction and appearance | Verified desktop pointer selection, mobile tap selection, localized pause/resume, explicit Light/Dark controls and System reacting to an OS change. The probe observed rendering stop while paused and offscreen and restart on return. A separate 1280 → 768 → 390 px resize exercised the compact rebuild with manual pause retained. |
| Reduced motion and failure | Verified entry with reduced motion, runtime preference changes, denied WebGL initialization, forced live context loss, one successful recovery, a second loss, and automatic low-resolution and poster selection under sustained simulated slow frame intervals. The WebGL-denied page retained its decoded poster and working Projects CTA. |
| Cleanup | Three teardown/recreation cycles per viewport removed each previous canvas and lost its WebGL context. All tracked buffers were explicitly deleted. Zero tracked textures or programs remained valid in any released context. Renderer disposal also disconnects its resize/theme observers, aborts pointer and media listeners and cancels its scheduled frame. |

To reproduce the screenshots and frame diagnostics in PowerShell, run `$env:LANZO_HERO_CAPTURE = "1"` followed by `pnpm test`. An ordinary test run leaves the review images in place.

## Limits of the evidence

The mobile results establish layout, touch behavior and compact-tier rendering on an emulated phone. Physical mobile Safari and Android Chrome frame rates, long-session memory trends and field Core Web Vitals remain unmeasured. The cleanup check covers the observed context lifecycle and tracked GPU objects. The request-to-frame figures are local lab measurements and depend on driver and shader cache state.

Phase 3 is ready for owner review. Phase 4 requires separate approval.
