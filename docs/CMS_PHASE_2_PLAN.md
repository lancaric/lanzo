# CMS Phase 2 implementation plan

1. Preserve Phase 1 routing and shared auth. Add a private dashboard and guarded taxonomy removal. Accept when counts reflect stored content and referenced/stale terms cannot be removed.
2. Extract normalized-image processing and a private byte-storage interface. Reuse Sharp on Node and through a local service binding. Exercise normal and preview variants, existing single-file assets, rejected uploads, used-object refusal and retryable unused-object deletion.
3. Render the existing live catalog, public media projection and protected revision preview in the explicitly local CMS Worker. The shipping Worker must continue returning 404 on CMS routes.
4. Extend the existing translated editor with the overview, quick actions, status, ordering and confirmed removals. Preserve keyboard access, real API wiring and responsive LANZO styling.
5. Exercise the signed private Worker and disposable PostgreSQL through bilingual draft, media, preview, publication, live read, unpublish and removal. Run the existing Node browser/editor, database, auth, public build and isolation suites. Record measured results and recovery limits.

## Verification gates

| Area                             | Evidence required                                                                                                                                                                                                              |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Dashboard and editorial workflow | Chromium exercises the real signed login, database-backed dashboard, SK/EN editor, image selection and publication. API tests exercise testimonial withdrawal and ordering plus project archive and stale-version rejection.   |
| Media lifecycle                  | Accept actual JPEG/PNG/WebP through Sharp within the size and pixel limits. Read the correct variant, keep draft-only bytes private, refuse deletion if any revision uses the asset, and retry after interrupted byte removal. |
| Runtime and database             | Run guarded mutations against disposable PostgreSQL on Node and workerd. Verify request isolation, session races, cancellation, timeout and connection cleanup.                                                                |
| Public boundary and quality      | Run artifact and route assertions on the production Worker, then verify the build, types, lint and formatting.                                                                                                                 |

[Phase 2 results](CMS_PHASE_2_REPORT.md)
