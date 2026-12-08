# LANZO · Phase 7 progress report

**2 December 2026 · Contact and newsletter · First implementation increment**

Phase 7 covers contact delivery, a consent-based newsletter, subscriber management and verification of delivery and failure states. The current increment establishes public submission handling with test services. Cookie controls and final bilingual policies belong to Phase 8. [Implementation plan](IMPLEMENTATION_PLAN.md) · [Project audit](PROJECT_AUDIT.md) · [Newsletter schema proposal](DATABASE_SCHEMA.md#newsletter-proposal-for-phase-7)

## Provider decision

**Brevo is the proposal for owner review.** It offers transactional delivery, a separate campaign API, authenticated event callbacks and a transactional sandbox. Brevo documents EU database hosting. Review the selected plan, processor terms, subprocessors, transfers, data retention and tracking settings for the actual account before enabling delivery. Its sandbox exercises API requests and real inbox verification requires a separate staging send. [Transactional API](https://developers.brevo.com/docs/send-a-transactional-email) · [Campaign API](https://developers.brevo.com/reference/create-email-campaign) · [Secure webhook calls](https://developers.brevo.com/docs/secured-webhooks) · [Sandbox](https://developers.brevo.com/docs/using-sandbox-mode) · [Hosting locations](https://help.brevo.com/hc/en-us/articles/360001005510-Data-storage-location)

Postmark also separates transactional and broadcast mail and provides stream-level suppression. Its documented hosting and suppression retention are relevant to the owner’s processor review. Resend supports webhooks, idempotency keys and broadcast unsubscribes. LANZO would still need to reconcile any provider-managed suppression with its own consent history. [Postmark streams](https://postmarkapp.com/developer/api/message-streams-api) · [Postmark data protection](https://postmarkapp.com/eu-privacy) · [Resend idempotency](https://resend.com/docs/dashboard/emails/idempotency-keys) · [Resend Broadcasts](https://resend.com/features/broadcasts)

## Owner decisions required

| Decision                 | Owner input                                                                                                                                                                                                                                                                 |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Mail delivery            | Approve Brevo or name the preferred provider. Confirm the contact inbox, the verified From address or sending subdomain, and staging test recipients. Provision credentials through deployment secrets.                                                                     |
| Newsletter consent       | Approve or revise the SK/EN opt-in wording below. Confirm the newsletter sender identity and the updates readers should expect.                                                                                                                                             |
| Retention and deletion   | Confirm retention for contact correspondence, pending sign-ups, consent evidence and unsubscribe suppression. Identify who handles requests to access or delete that data. These decisions govern the newsletter migration and cleanup schedule.                            |
| Owner access and ingress | Confirm the owner identity for subscriber management through the existing OIDC setup. For staging and launch, provide the HTTPS origin, reverse proxy or CDN topology, and expected instance count so client identification and cross-instance rate limits can be verified. |

Proposed English checkbox wording

> I agree to receive the LANZO newsletter about projects and new notes. I can unsubscribe at any time.

Proposed Slovak checkbox wording

> Súhlasím s odberom noviniek LANZO o projektoch a nových poznámkach. Z odberu sa môžem kedykoľvek odhlásiť.

Operator and privacy contact details, verified service information and approved public notices are needed before launch. The operator’s actual data flows and processor terms will inform the Phase 8 policy work.

## Implemented

- Express now exposes separate JSON submission endpoints at `POST /api/contact` and `POST /api/newsletter/subscribe`. Default server configuration answers with `503` before parsing either body. The configured path is exercised through injected test handlers on loopback. [Public forms](../apps/api/src/public-forms.ts) · [Express server](../apps/api/src/server.ts)
- Configured requests require the exact site origin and an uncompressed JSON body of up to 32 KiB. Validation accepts Slovak or English, trims inputs and rejects malformed addresses, unsupported fields, invalid opt-in values and control characters in contact fields. The contact handler receives a submission UUID for the later delivery idempotency contract. A newsletter submission requires an explicit Boolean opt-in. Contact dispatch has no subscriber write path. [Validation and dispatch](../apps/api/src/public-forms.ts)
- The honeypot returns the ordinary accepted response while skipping dispatch. Each endpoint allows five requests per client and a total of 120 requests per process in a 15-minute window. Client keys use a process-local HMAC and expire with the window. The current limit trusts Express's direct peer under its default proxy configuration. The production proxy rules and any shared rate limiter depend on the deployment topology. [Request controls](../apps/api/src/public-forms.ts)
- The homepage continues to show its localized unavailable states. Completion of each form's accessible feedback, localized delivery templates and verified staging workflow depends on the corresponding service. Test fixtures never make external email calls. [Forms integration tests](../tests/integration/public-forms.test.mjs) · [CI](../.github/workflows/ci.yml)
- This increment uses the workspace's existing Express, Zod and Node runtime.

## Remaining work in Phase 7

1. Integrate the approved provider server-side and configure separate secrets and test recipients by environment. Deliver contact mail from the verified sender with the visitor's validated address as Reply-To. Verify timeouts, retry and deduplication semantics against the chosen provider and retain contact data only in the approved systems.
2. With the retention policy confirmed, implement the proposed PostgreSQL consent cycles and hashed tokens. Tokens for confirmation expire and are consumed atomically. A GET displays the confirmation page and an explicit POST confirms. Durable unsubscribe links and provider suppression must stop campaign delivery. Localized status feedback, owner subscriber management and the approved/versioned wording complete the workflow.
3. Rehearse staging delivery to the approved inboxes, DNS authentication, unsubscribe, re-subscription, provider failure, webhook authenticity and duplicate events. Staging currently uses site-wide Basic Auth, so set up a separately authenticated provider callback before testing webhooks there. Verify suppression from both campaign and site paths, privacy and logging controls, abuse limits behind the actual proxy and the browser forms on desktop and mobile. Check staging isolation before any public enablement. [Staging site access](../apps/api/src/site-access.ts)

## Verification

A loopback smoke test against the production build in public mode confirmed `503` from both submission routes and `200` from the existing health endpoint. The enabled route cases used injected handlers and verified validation, request limits, contact isolation, explicit newsletter opt-in, the honeypot, rate limiting, and generic delivery failure responses.

- `pnpm format:check`, `pnpm lint`, `pnpm typecheck` and `pnpm build` passed. Vite reported the existing lazy Hero bundle size warning.
- The combined run passed all 51 tests and subtests, including 45 Phase 1–6 checks and six public-form tests. Command used is `node --test --test-concurrency=1 tests/integration/foundation.test.mjs tests/integration/database.test.mjs tests/integration/phase-6.test.mjs tests/integration/public-forms.test.mjs`.
