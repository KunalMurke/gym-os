# Security Architecture & OWASP ASVS Baseline — GYM OS

## 1. Threat Model & Core Guarantees
- **Tenant Cross-Access Prevention**: An authenticated owner of Gym A must never read, mutate, or receive webhooks/realtime events for Gym B.
- **Financial Tampering Prevention**: Client code must never set `amount_paid_paise`, `balance_paise`, or payment status directly; all financial mutations execute through server-side transactional RPCs or authenticated Edge Functions.
- **Spoofed Payment Protection**: Never mark obligations paid based on frontend redirect parameters, URL callbacks, or uploaded screenshots. Only signature-verified Razorpay webhooks (or authenticated owner manual entry) may settle balances.

## 2. Database & Authorization Controls
- **PostgreSQL RLS**: Enabled (`FORCE ROW LEVEL SECURITY`) and deny-by-default on all tenant tables. Policies verify `gym_id` membership against `auth.uid()` via `gym_users`.
- **Edge Function Authorization**: User-facing Edge Functions validate the Supabase JWT and verify the caller owns the target `gym_id` before performing Razorpay/WhatsApp actions.
- **No Member Auth Surface in V1**: Eliminates member account-takeover and password-reset attack surface in V1.

## 3. Webhook & Integration Security
- **Razorpay Webhooks**: Verify `X-Razorpay-Signature` HMAC-SHA256 over the raw request body using `RAZORPAY_WEBHOOK_SECRET` (constant-time compare), replay protection, idempotency, and periodic reconciliation.
- **Meta WhatsApp Webhooks**: Verify `GET` hub challenge token and `POST` `X-Hub-Signature-256` HMAC-SHA256 over the raw body using `META_APP_SECRET`.
- **Idempotency / Replay Defense**: Persist unique `provider_event_id` in `webhook_events` before applying state mutations; duplicate deliveries short-circuit safely.

## 4. Secrets, Privacy & Compliance
- **Secret Isolation**: `SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `META_WHATSAPP_TOKEN`, and `META_APP_SECRET` live exclusively in Supabase Edge Function secrets / server env—never in `VITE_*` variables.
- **WhatsApp Compliance**: Enforce opt-in consent and immediate opt-out flags before every automated or manual template send; respect 24-hour customer care windows; never integrate unofficial WhatsApp Web scrapers.
- **Data Hygiene Safety**: `unverified` member records are strictly excluded from automated financial messaging to prevent harassing or misbilling gym members from messy legacy registers.
- **Demo Mode Isolation**: Fictional sales demo mode has zero access to live APIs, real credentials, or production tenant tables.

## 5. Control Status Matrix (OWASP ASVS Reference)

### Implemented Controls (Phase 1A–1B Frontend Shell)
- Strict TypeScript (`strict: true`, `noUncheckedIndexedAccess: true`) and React JSX escaping with zero `dangerouslySetInnerHTML`, `innerHTML`, or `eval` usage.
- Client-side Demo Mode strictly isolated to fictional datasets (`DEMO_TENANTS`, `DEMO_DASHBOARD_DATA`) with no live API calls or backend writes.
- Non-sensitive `localStorage` usage only (`gymos_theme`, `gymos_demo_active`, `gymos_demo_tenant_id`).
- `.gitignore` excludes `.env` and `.env.*` while preserving safe `.env.example`.

### Verified Controls (Phase 2)
- `npm audit` run on lockfile/dependencies (`0` vulnerabilities reported across 243+ packages).
- `tsc -b --noEmit`, `eslint .`, and `vite build` verified with zero errors.
- Remote Supabase Auth `enable_signup = false` verified (public self-registration rejected with `Signups not allowed for this instance`).
- Live authenticated RLS & tenant isolation tests executed against `tjerwtdenkdojzwkufxs` (`gyms`, `profiles`, `gym_users`, `gym_settings`): anonymous access denied (`42501`), Owner A/B cross-tenant reads/updates blocked (`0` rows), unauthorized gym creation and `gym_users` privilege escalation denied (`42501`), and logout revokes session/access.

### Pending Acceptance Requirements (Phases 1B–8, Before Production)
- **Authentication & Access Control (ASVS V2 / V4)**: Verified owner authentication, optional/enforced MFA, deny-by-default PostgreSQL RLS (`FORCE ROW LEVEL SECURITY`), cross-tenant access prevention tests, and server-side authorization in all RPCs/Edge Functions.
- **Input Validation & Rate Limiting (ASVS V5 / V13)**: Server-side Zod/SQL validation and rate limiting on auth, payment link creation, and webhook endpoints.
- **XSS, Injection & CSRF (ASVS V5 / V3)**: Parameterized SQL/RPC queries, strict URL/redirect validation, and CSRF/origin checks where applicable.
- **Security Headers & CSP (ASVS V14)**: Production Content Security Policy (`script-src`, `connect-src`, `frame-ancestors`), `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Strict-Transport-Security` configured on Cloudflare Pages.
- **Financial Integrity (ASVS V1 / V11)**: Transactional integer-paise operations, append-only corrections/refunds, immutable audit logs, Razorpay webhook signature verification, replay protection, idempotency, and settlement reconciliation.
- **Messaging Compliance**: Meta webhook `X-Hub-Signature-256` verification, explicit consent tracking, and immediate opt-out enforcement.
- **CSV & File Upload Safety (ASVS V12)**: File type/size validation on CSV imports and formula-injection escaping (`=`, `+`, `-`, `@`, tab, CR prefixes) on all CSV exports.
- **Operations, Privacy & Continuity (ASVS V7 / V8 / V10)**: Data retention, member deletion/anonymization procedures, tested database backup & restoration drills, security monitoring/alerting, and verified strict demo/live isolation.
