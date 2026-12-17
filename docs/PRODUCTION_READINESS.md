# GYM OS — Production Readiness & Continuation Checkpoint

**Date**: 2026-12-17  
**Environment**: `gym-os-dev` (`tjerwtdenkdojzwkufxs`)  
**Release Verdict**: **CONTROLLED PILOT UAT** (Core V1 financial, PT, reporting, backup/restore v2, Support Centre/Mode, and role isolation verified; live WhatsApp/Razorpay deferred; 4 release gates remaining)

## Manual UAT Completed (2026-12-18)
- **Fresh Owner Onboarding**: **8/8 PASS**
- **Support Centre & Live Revocation**: **7/7 PASS**

## Outstanding Production Release Gates
- Populated PT and commission backup restoration.
- Approved Support Mode API restrictions and server-side expiry verification.
- Concurrent payment submission approval runtime test.
- Review of remaining lint warnings.

## 1. Newly Verified Scenarios (`scripts/verify_release_edge_cases.mjs`)
- `overpaymentRejected`: **PASS** (`true` — `record_pt_payment` rejects amounts exceeding `balance_paise`)
- `managerExpensesBlocked`: **PASS** (`true` — Manager RLS returns 0 rows on `gym_expenses`)
- `trainerExpensesBlocked`: **PASS** (`true` — Trainer RLS returns 0 rows on `gym_expenses`)
- `trainerCrossTenantBlocked`: **PASS** (`true` — Trainer RLS returns 0 rows on another gym's `members`)

## 2. Reused Verified Evidence
- **PT & Commissions** (`scripts/verify_task3_pt.mjs`): **PASS** (₹6,000 collection → ₹2,400 commission at 40%, historical rate preserved on refund, excess payout blocked, 3rd session blocked, destructive gym delete blocked).
- **Revenue & Profit** (`scripts/verify_task4_revenue_profit.mjs`): **PASS** (₹2,000 cash surplus reconciliation, duplicate expense idempotency, 6-month series, Manager denied).
- **Auth & Role Isolation** (`scripts/verify_auth_switch.mjs`): **PASS** (`Owner → Manager → Trainer → Owner` 4/4).
- **Cross-Tenant & Concurrent Idempotency** (`scripts/verify_outstanding_uat.mjs`): **PASS**.
- **Backup & Restore (v2)** (`scripts/verify_backup_restore_v2.mjs` + Manual UAT): **PASS**.
- **Build & Lint**: `npm run typecheck`, `npm run lint` (0 errors, 5 warnings), `npm run build` (**PASS**).

## 3. Consolidated Manual Actions Required
1. **Owner-Approved Support Access**: Click **Revoke Now** as Owner and confirm Super Admin read-only access terminates immediately.
2. **Fresh Gym Onboarding**: Create a disposable gym with a controlled test mailbox, open the invite link, set password, and sign in as the new Owner.
3. **Populated PT/Commission Restore**: Export a v2 backup from `GYM OS Functional QA` and verify Restore Preview + clean restore on a non-conflicting fixture.

## 4. Financial Concurrency Verification (`scripts/verify_financial_concurrency.mjs`)
- **Simultaneous payments with different idempotency keys (`FOR UPDATE` row lock)**: **PASS** (`successes: 1`, `failures: 1` — second concurrent payment rejected with overpayment guard).

## 5. Authentication Closure & MCP Rules
- **AGENTS.md**: Added permanent `supabase-gym-os` MCP operating rules.
- **Auth Switching Regression (`scripts/verify_auth_switch.mjs`)**: **PASS** (`Owner → Manager → Trainer → Owner`, 4/4).
- **Email Templates**: `supabase/templates/invite.html` and `supabase/templates/recovery.html` created locally; Supabase MCP does not expose Auth Email Template mutation, so they require pasting in **Supabase Dashboard → Authentication → Email Templates**.

## 6. Support Centre & Secure Support Mode (2026-12-18)
- **Migrations**: `support_centre_and_mode` + `support_centre_hardening` deployed to `gym-os-dev` (`tjerwtdenkdojzwkufxs`).
  - Enhanced `support_access_grants` with `requested_scope`, `approved_scope`, `requested_duration_minutes`, `approved_duration_minutes`, `approved_at`, `rejected_at`, `cancelled_at`, `closed_at`, `rejection_reason`, duration bounds (`30..1440` min), and unique open-grant index `(gym_id, requested_by) WHERE status IN ('pending', 'active')`.
  - Hardened `has_active_support_access(uuid)` and `has_support_scope(uuid, text)` to enforce `sag.requested_by = auth.uid()` and `g.status = 'active'` (blocking suspended gyms and grant reuse by another admin).
  - Hardened `request_support_access` (auto-expires stale active grants), `review_support_request` (`FOR UPDATE` + scope/duration intersection), and `log_support_session_event` (requires active non-expired grant).
  - Added immutable `support_audit_logs` table with RLS (`SELECT` for Platform Admins and matching Gym Owners) and server-side RPCs (`request_support_access`, `cancel_support_request`, `review_support_request`, `revoke_support_access`, `close_support_access`, `log_support_session_event`).
- **Frontend**: Added `SupportModeContext`, `SupportCentrePanel` (`/support-centre`), `RequestSupportDrawer`, `OwnerSupportRequestsPanel`, `SupportModeBanner`, and read-only `SupportWorkspace` (`/support/*`).
- **Verification**: `npm run typecheck` and `npm run build` passed. Authenticated role isolation (`owner`, `manager`, `trainer` blocked from `request_support_access` and `log_support_session_event`) **PASS**. Suspended gym gate (`activeGym?.status === "suspended"` in `App.tsx`), inline Overview KPI filtering (`SuperAdminPage.tsx`), and 3-item Super Admin sidebar (`Platform Console`, `Support Centre`, `Settings` without duplicate tab) verified. Live multi-tab revocation E2E requires manual Super Admin sign-in.
