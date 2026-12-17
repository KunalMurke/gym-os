# Architecture — GYM OS

## 1. High-Level Topology
- **Frontend**: React + Vite + strict TypeScript SPA hosted on **Cloudflare Pages**.
- **Backend Platform**: **Supabase**:
  - **PostgreSQL + RLS**: Multi-tenant relational data store with row-level tenant isolation.
  - **Supabase Auth**: Owner authentication (JWT sessions).
  - **Supabase Edge Functions (Deno/TS)**: Server-side payment link creation, Razorpay & Meta webhook receivers, signature verification, transactional RPC orchestration, and WhatsApp dispatch.
  - **Supabase Cron (`pg_cron` / scheduled triggers)**: Evaluates reminder rules and triggers dispatch jobs.
  - **Supabase Realtime**: Live updates to the 2-way WhatsApp inbox and payment status changes.
- **External Integrations (Test/Sandbox in V1)**:
  - **Razorpay (Test Mode)**: Payment Links API + signed Webhooks.
  - **Meta WhatsApp Cloud API (Official Test Resources)**: Template & session messaging + signed Webhooks.

## 2. Frontend Module Structure (Planned)
- `src/app/` — Router, QueryClient, AuthProvider, TenantBrandingProvider, ThemeProvider.
- `src/features/` — Feature modules (`auth`, `onboarding`, `dashboard`, `members`, `plans`, `payments`, `whatsapp`, `reminders`, `reports`, `demo`, `cinematic`).
- `src/components/` — Design-system primitives (`shadcn/ui` customized), layout shells, state views.
- `src/lib/` — Currency formatting (`paise -> INR`), Zod schemas, Supabase client, Papa Parse helpers.
- **Key Libraries**: React Router, TanStack Query (server cache/invalidation), React Hook Form + Zod, Motion (UI animations), Recharts (Revenue Pulse), Papa Parse (CSV), Vitest + Playwright (tests). Three.js / R3F loaded exclusively via `React.lazy` in Phase 7.

## 3. Multi-Tenancy & White-Label Branding
- Authenticated user resolves to a `gym_id` via `gym_users`.
- Gym branding (display name, tagline, logo URL, primary accent override) is fetched from `gyms` and applied via CSS custom properties at runtime.
- No gym-specific logic or assets are hardcoded in source files.


## 4. Demo Mode Isolation
- Sales Demo Mode uses an isolated fictional dataset (e.g., `India` fictional gym "IronForge Mumbai" with 400 synthetic members) and simulated payment/WhatsApp actions.
- Demo state is strictly separated from authenticated live tenant state (either in-memory/localStorage sandbox or a read-only demo boundary that cannot mutate real gym tables or invoke live webhooks).

## 5. Resolved Architecture Decisions & Pending Verifications
- **Demo Mode Backing**: Isolated client-side fictional demo mode initially (zero backend risk, instant reset, works offline for sales pitches).
- **Test & Sandbox Integrations**: Single Razorpay test account and single set of Meta WhatsApp test resources initially; tenant-specific live merchant and WhatsApp Business configuration added later.
- **Supabase Cron**: Verify `pg_cron` + `pg_net` availability (vs external Cloudflare Cron Trigger) during Phase 5 automation development.
- **Pending Verification**: Shared URL (`app.gymos.in`) vs custom subdomain tenant routing for production launch.
