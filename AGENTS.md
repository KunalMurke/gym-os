# AGENTS.md — GYM OS Engineering & Development Rules

## 1. Project Identity & Scope
- **Project**: GYM OS — reusable, multi-tenant Gym Revenue Automation System for independent Indian gyms (launch target: 300–500 members, incomplete physical registers, no receptionist, cash/UPI payments).
- **Single Source of Truth**: Read only the relevant doc before starting a phase:
  - [Product Requirements](docs/PRODUCT_REQUIREMENTS.md)
  - [Design System](docs/DESIGN_SYSTEM.md)
  - [Architecture](docs/ARCHITECTURE.md)
  - [Database Design](docs/DATABASE_DESIGN.md)
  - [Automation Workflows](docs/AUTOMATION_WORKFLOWS.md)
  - [Security](docs/SECURITY.md)
  - [Implementation Plan](docs/IMPLEMENTATION_PLAN.md)
  - [Progress](docs/PROGRESS.md)

## 2. AI Usage & Workflow Discipline
- Work strictly one approved phase at a time; never start the next phase or regenerate the project without explicit user approval.
- Read only files relevant to the active task; avoid whole-repo scans.
- Install dependencies **only** when the active implementation phase requires them.
- Keep `docs/PROGRESS.md` updated at the end of every implementation phase.
- Do not introduce paid dependencies, paid asset services, or live production integrations without explicit approval.

## 3. Non-Negotiable Technical & Security Rules
- **Multi-Tenancy**: Single reusable codebase with gym branding/config loaded from data (no per-gym source edits). Enforce PostgreSQL RLS on all tenant tables plus server-side authorization.
- **Financial Integrity**:
  - Store and compute all money in **integer paise** (`INR`, `100` paise = `₹1`). Never use floating-point currency math.
  - Preserve full payment, invoice/obligation, and membership history. Corrections and refunds are append-only audited entries—never silent overwrites or deletes.
  - Renewal price defaults to the member's **previous agreed price** (`agreed_price_paise`), with explicit audited owner override.
  - Execute financial state transitions transactionally on the server.
- **Data Hygiene**: Unknown historical register values must remain unknown (`NULL`), never guessed. Records flagged `unverified` must **never** trigger automated financial reminders.
- **Webhook & Payment Trust**: Never trust browser redirects or payment screenshots as proof of payment. Verify provider webhook signatures server-side and deduplicate events idempotently.
- **Authentication**: Email/password authentication with invite-only provisioning (`enable_signup = false`). TOTP MFA is optional in V1 and enforced on login only when voluntarily enrolled by the user.
- **WhatsApp Compliance**: Use official Meta WhatsApp Cloud API test/approved resources only. Respect 24-hour customer service windows, approved templates, explicit opt-in consent, and opt-outs. Never use unofficial WhatsApp automation.
- **Test/Sandbox Safety**: Use fictional data and sandbox/test-mode integrations only during development. Demo mode must remain strictly isolated from real tenant data.

## 4. UI/UX & Media Rules
- Default dark theme (`#090B0A` Obsidian, `#171C18` Carbon, `#C6FF38` Volt, `#F4F6F1` Ice, `#818B82` Titanium) with a separately designed light theme.
- Equal-quality mobile and desktop layouts. No generic admin template look, excessive glow, or motion that blocks business tasks.
- Defer Three.js / React Three Fiber to the dedicated cinematic phase. Cinematic entrance must be lazy-loaded, muted by default, skippable, non-blocking, limited to first-time/demo visits, and respect `prefers-reduced-motion`.
- Only use commercially licensed or free-verified assets; never download unlicensed media.

## 5. Permanent Production Engineering Standards
- **Proactive Requirement Analysis**: Understand the business objective, inspect affected modules, identify edge cases, security/financial implications, and regression risks before implementing.
- **Root-Cause Engineering**: Reproduce defects, trace the full workflow, identify the actual root cause, fix related occurrences together, and verify the original reproduction plus regressions. Never apply speculative patches.
- **Authentication & Security**: Never trust frontend state, cached permissions, or `localStorage` as proof of authorisation. Resolve identity, role, and tenant access from `auth.uid()` + backend RLS/RPCs. Invalidate previous account state, caches, and Realtime subscriptions on identity change; fail closed.
- **Financial Integrity**: Preserve integer-paise math, transaction atomicity, idempotency, historical pricing/commission attribution, and append-only audit history. Test actual persisted database results.
- **UI/UX & Testing**: Every visible control must work; distinguish loading, loaded, empty, and error states (never show temporary zero values as confirmed figures). Verify critical workflows end-to-end through persistence and reload.
- **Strict Definition of Done**: Report `COMPLETE` only when all approved requirements, persistence, financial reconciliation, security restrictions, and technical checks (`typecheck`, `lint`, `build`) pass with evidence. Use `PARTIAL` or `BLOCKED` otherwise.
- **Feature Completeness Standard**: Every feature must cover all participating user roles, complete user journeys, frontend actions, backend authorization, persistence, state transitions, loading and error states, security boundaries, audit requirements, edge cases and end-to-end acceptance criteria.
- **Persistent Documentation**: Keep `docs/TASK5_ACCEPTANCE.md` and `docs/MANUAL_UAT.md` updated as the source of truth with root causes, fixes, test evidence, and exact continuation points.
- **Supabase MCP**: Use `supabase-gym-os` MCP as the primary tool for `gym-os-dev` (`tjerwtdenkdojzwkufxs`) schema inspection, SQL, migrations, logs, and Edge Functions; never substitute MCP developer access for authenticated application-role security testing.

## 6. Tool Responsibilities & Autonomous Workflow
- **Tool Routing** (use only what the task requires; avoid invoking every tool for every task):
  - **GSD** (`.agent/skills/gsd-*`): Planning, phase management, and acceptance criteria—integrated with existing `docs/PRODUCTION_READINESS.md` and `docs/PROGRESS.md` (never re-initialize GYM OS as a new project).
  - **Ralph** (`.agents/skills/ralph`, `.agents/skills/prd`): Bounded implementation, testing, and correction loops (max 3 automatic correction attempts before reporting a genuine blocker).
  - **Gravitas** (`.agents/skills/gravitas`): `Deep` for security, authentication, financial logic, and migrations; `Balanced` for normal development; `Eco` for simple changes.
  - **Unslop** (`.agents/skills/unslop`): Significant UI/UX tasks only.
  - **CodeRabbit**: Installed in VS Code (`coderabbit.coderabbit-vscode`); not directly invocable from Antigravity CLI/MCP—use for manual IDE pre-commit review of significant changes.
  - **Supabase MCP** (`supabase-gym-os`): Primary tool for database, schema, SQL, migrations, logs, and Edge Functions on `gym-os-dev` (`tjerwtdenkdojzwkufxs`).
  - **Management API / Supabase CLI**: Supported remote configuration (`PATCH /v1/projects/{ref}/config/auth` when `SUPABASE_ACCESS_TOKEN` is set) and operational fallback.
- **Autonomous Execution Loop**:
  1. Read existing checkpoints (`docs/PRODUCTION_READINESS.md`, relevant docs).
  2. Understand business requirements and acceptance criteria.
  3. Inspect actual implementation and deployed database state.
  4. Identify edge cases and regression risks.
  5. Implement required changes.
  6. Execute targeted tests and investigate/fix confirmed failures (up to 3 attempts).
  7. Verify final results and update `docs/PRODUCTION_READINESS.md`.

## 7. Git & Repository Management Standards
- Never perform routine feature development directly on `main`.
- Start `feature/*` and `fix/*` branches from `develop`.
- Keep commits focused and descriptive; inspect diffs before committing.
- Never commit credentials, `.env.local`, or sensitive customer information.
- Run relevant tests, `typecheck`, `lint`, and `build` before merging.
- Merge completed features into `develop` for integration testing; promote `develop` to `main` only after acceptance and explicit release approval.
- Never force push or rewrite shared history without approval.
- Keep database migrations version-controlled; never apply development migrations to production automatically.
- Record release blockers and acceptance evidence accurately and preserve rollback capability.
