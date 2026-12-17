# GYM OS — Stage 7, Unit F: Capacity Planning & Infrastructure Assessment

**Assessment Date:** 2026-12-08  
**Target Environment:** `gym-os-dev` (`tjerwtdenkdojzwkufxs`)  
**Status:** Code-level scalability, index, and Supabase limit audit completed. Live 500-member database size measurements and live 500-member browser timings are **unverified** in this execution environment because `DATABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` were not present in the local shell.

---

## 1. Current Database Capacity (Task 1 — Measured Baseline)

- **Actual database size (`pg_database_size`):** **14,317,235 bytes** (`14 MB` PostgreSQL displayed size, **~2.8%** of the 500 MB Free database quota). *(Measured via Supabase SQL Editor)*
- **23 listed public application tables (including indexes):** **~1.55 MiB**. *(Measured)*
- **Current estimated row counts (`pg_stat_user_tables.n_live_tup`, estimated, not exact):**
  - `gyms`: ~16, `gym_settings`: ~16, `gym_users`: ~17, `profiles`: ~23, `membership_plans`: ~17
  - `members`: ~72, `memberships`: ~82, `payment_obligations`: ~75, `payments`: ~84, `payment_submissions`: ~2
  - `audit_logs`: ~50
- **Note on Supabase storage categories:** PostgreSQL relation storage (`pg_total_relation_size`, which already includes heap + indexes + TOAST) is distinct from Supabase File Storage (logos/receipts), WAL (Write-Ahead Log), and system/OS disk overhead.

---

## 2. 500-Member QA Dataset & Measured Growth (Tasks 2 & 3)

- **Live 500-member dataset creation & `pg_database_size` delta:** **Unverified** (blocked on missing `SUPABASE_SERVICE_ROLE_KEY` / `DATABASE_URL`).
- **Calculated PostgreSQL Row & Index Overhead (Calculated, not measured):**
  - `members`: ~250–350 bytes/row + ~120 bytes/row across 3 indexes (`gym_id`, `(gym_id, phone_e164)`, `(gym_id, is_archived)`) ≈ **~0.45 KB/member** (~225 KB for 500 members).
  - `memberships`: ~200–280 bytes/row + ~120 bytes/row across 3 indexes ≈ **~0.40 KB/membership** (~200 KB for 500 memberships).
  - `payment_obligations`: ~220–300 bytes/row + ~80 bytes/row across 2 indexes ≈ **~0.38 KB/obligation** (~190 KB for 500 obligations).
  - `payments`: ~280–380 bytes/row + ~90 bytes/row across 2 indexes ≈ **~0.45 KB/payment** (~540 KB for 1,200 transactions).
  - `audit_logs`: ~400–600 bytes/row (JSONB metadata) + ~50 bytes/row index ≈ **~0.60 KB/event**.
  - **Calculated total for 1 gym (500 members, 1,200 payments, ~1,700 audit logs):** **~2.2 MB** of raw data + index pages (excluding PostgreSQL base template/schema overhead of ~8–12 MB).

---

## 3. Multi-Gym Capacity Projections (Task 4)

All figures below are **projected** (not load-tested), assuming 500 members/gym initially, retained historical records (no deletion), and:
- **Low usage:** Annual/quarterly-heavy renewals (~1.5 tx/member/yr), minimal WhatsApp/audit activity (~3 MB/gym/yr).
- **Normal usage:** Monthly/quarterly mix (~4 tx/member/yr), automated reminders + staff activity (~8 MB/gym/yr).
- **High usage:** Monthly + instalment-heavy (~10 tx/member/yr), corrections, full WhatsApp/reminder logs (~20 MB/gym/yr).

| Gyms | Initial (1 mo) | 6 Months (Normal) | 1 Year (Normal) | 3 Years (Normal) | 5 Years (Normal) | 5 Years (High) |
| --- | --- | --- | --- | --- | --- | --- |
| **1 gym** | ~2.2 MB | ~4.5 MB | ~8 MB | ~24 MB | ~40 MB | ~100 MB |
| **2 gyms** | ~4.4 MB | ~9 MB | ~16 MB | ~48 MB | ~80 MB | ~200 MB |
| **5 gyms** | ~11 MB | ~22.5 MB | ~40 MB | ~120 MB | ~200 MB | **~500 MB** |
| **10 gyms** | ~22 MB | ~45 MB | ~80 MB | ~240 MB | ~400 MB | ~1.0 GB |
| **20 gyms** | ~44 MB | ~90 MB | ~160 MB | **~480 MB** | ~800 MB | ~2.0 GB |
| **50 gyms** | ~110 MB | ~225 MB | ~400 MB | ~1.2 GB | ~2.0 GB | ~5.0 GB |
| **100 gyms** | ~220 MB | ~450 MB | **~800 MB** | ~2.4 GB | ~4.0 GB | ~10.0 GB |

*(Add ~12–15 MB base PostgreSQL/Supabase schema overhead. Free plan DB limit is 500 MB.)*

- **Estimated safe capacity on Supabase Free Plan (500 MB DB):**
  - **1–5 gyms** comfortably for 3–5 years under normal usage.
  - **10–20 gyms** requires upgrading to **Supabase Pro (\$25/mo, 8 GB DB included)** within 1–3 years (or earlier under high usage).

---

## 4. Supabase Infrastructure Limits (Task 5)

| Resource | Supabase Free Plan | Supabase Pro Plan (\$25/mo) | GYM OS Impact |
| --- | --- | --- | --- |
| **Database Size** | 500 MB | 8 GB included (\$0.125/GB over) | Primary upgrade trigger at ~10+ active gyms or high history. |
| **Monthly Egress** | 5 GB | 250 GB included | Unpaginated table fetches increase egress; SQL aggregation reduces it. |
| **Auth MAUs** | 50,000 MAU | 100,000 MAU | **Note:** Gym members do NOT have login accounts in V1; only gym staff/owners/super-admins count as MAUs (~3–10 MAUs/gym). |
| **File Storage** | 1 GB | 100 GB included | Used for gym logos/receipts; low growth. |
| **Backups** | None (manual only) | Daily automated + PITR add-on | **Critical:** Production paying gyms require Pro plan for automated daily backups. |
| **Project Pausing** | Pauses after 7 days inactivity | Never pauses | **Critical:** Free plan is unsuitable for live paying gyms due to inactivity pausing. |
| **API Row Limit** | **1,000 rows/request** (PostgREST default) | Configurable (1,000 default) | **Confirmed bottleneck** in unpaginated frontend queries (see Task 6). |

*Manual inspection path in Supabase Dashboard:* `Project Settings -> Usage` (Database size, Egress, Auth MAUs, Storage) and `Database -> Backups`.

---

## 5. Application Scalability & Correctness Audit (Task 6)

Code inspection of `supabase/migrations/` and `src/` identified:

1. **Indexes (Verified in `supabase/migrations/`):**
   - `members`: `idx_members_gym_id`, `idx_members_gym_phone`, `idx_members_gym_archived`
   - `memberships`: `idx_memberships_gym_member`, `idx_memberships_gym_status`, `idx_memberships_gym_end_date`
   - `payment_obligations`: `idx_payment_obligations_gym_status`, `idx_payment_obligations_gym_member`
   - `payments`: `idx_payments_gym_created`, `idx_payments_gym_member`
   - `audit_logs`, `reminder_jobs`, `wa_messages`, `payment_links`, `payment_submissions`: all indexed by `(gym_id, status/created_at)`.
2. **Pagination & 1,000-Row PostgREST Limit Findings (Confirmed Defects):**
   - **Members Directory (`membersRepository.ts:54`):** Uses server-side `.range(page * pageSize, ...)` — **scales past 1,000 members**.
   - **Payments Workspace (`paymentsRepository.ts:45`):** Hardcodes `.limit(100)` on `payments` and fetches `payment_obligations`, `members`, and `memberships` without `.range()` pagination. A 500-member gym with 1,200 payments will only see the latest 100 payments in `PaymentsPage` and `ReportsPage`.
   - **Dashboard Metrics (`paymentsRepository.ts:182–255`):** `fetchDashboardMetrics` fetches raw rows from `payments`, `members`, `memberships`, and `payment_obligations` into the browser and sums them in JS instead of using a server-side SQL aggregation RPC (`SUM`, `COUNT`). Once any table exceeds 1,000 rows for a gym, PostgREST silently truncates at 1,000 rows, causing **understated Dashboard totals**.
   - **Recommended Fix (for next maintenance pass):** Replace `fetchDashboardMetrics` client-side row fetching with a `SECURITY INVOKER` / RLS-respecting PostgreSQL RPC (`get_dashboard_metrics(p_gym_id)`), and add server-side pagination/chunked export to `PaymentsPage` and `ReportsPage`.

---

## 6. Performance, Concurrency & Reliability (Tasks 7 & 8)

- **Live 500-member browser timings (Task 7):** **Unverified** (blocked on 500-member fixture creation).
- **Reliability & Idempotency (Task 8 — Verified in Code):**
  - `EditPaymentModal.tsx` and `AuthPage.tsx` guard against double-submission via `submitting` state and disabled buttons.
  - `edit_manual_payment` and `record_manual_payment` RPCs use `p_idempotency_key` to prevent duplicate financial ledger entries on retries.
  - **Note:** `EditPaymentModal.tsx:65` includes `new Date().toISOString()` in `p_idempotency_key`, which means a retry after a lost response generates a new key rather than deduplicating; should be stabilized per modal open/action attempt.

---

## 7. Architecture & Expansion Strategy (Task 9)

| Option | Scalability | Monthly Cost | Tenant Isolation | Migrations & Ops | Recommendation |
| --- | --- | --- | --- | --- | --- |
| **A. Shared DB + `gym_id` + RLS (Free)** | 1–5 gyms | \$0 | PostgreSQL RLS | Single migration pipeline | **Initial free pilot only** (pauses after 7d inactivity, no backups) |
| **D. Shared DB + `gym_id` + RLS (Pro)** | 1–100+ gyms | \$25/mo + usage | PostgreSQL RLS | Single migration pipeline, daily backups | **Recommended for first paying gyms through 50–100 gyms** |
| **C. Multiple Shared DB Projects (Pods)** | 100–500+ gyms | \$25/mo × N pods | Pod + RLS | Multi-project migration orchestration | **Recommended above 100 gyms** |
| **B. Dedicated Project per Gym** | High per-tenant | \$25/mo × N gyms | Physical DB isolation | High ops overhead | **Enterprise / large multi-branch chains only** |

---

## 8. Capacity Monitoring & Backup Strategy (Task 10)

- **Monitoring Thresholds:**
  - **50% DB quota (250 MB Free / 4 GB Pro):** Review table growth and index bloat; verify SQL aggregation RPCs are active.
  - **70% DB quota (350 MB Free / 5.6 GB Pro):** Schedule plan upgrade or pod provisioning; audit non-financial logs (`wa_messages`, `reminder_jobs`). **Never delete historical payments, memberships, or audit records.**
  - **80% DB quota (400 MB Free / 6.4 GB Pro):** Mandatory upgrade before onboarding new gyms.
- **Upgrade & Backup Plan:**
  - Upgrading from Supabase Free to Pro is an in-place project upgrade with zero data loss.
  - Enable **Daily Automated Backups** immediately upon moving to Pro, and **Point-in-Time Recovery (PITR)** once >10 paying gyms are live.

---

## 9. Unit F1 Final Closure (Applied Fixes)

1. **Server-Side Dashboard Aggregation (`get_dashboard_metrics`):**
   - Created [20261208002300_get_dashboard_metrics_rpc.sql](file:///c:/Users/Kunal%20Murke/.gemini/antigravity/scratch/gym-os/supabase/migrations/20261208002300_get_dashboard_metrics_rpc.sql) (`SECURITY INVOKER`, enforcing PostgreSQL RLS).
   - Removed the silent client-side fallback in `fetchDashboardMetrics` (`src/features/payments/paymentsRepository.ts`) so RPC errors surface explicitly rather than silently truncating at 1,000 rows.
   - **Manual SQL Editor Installation (if CLI migration is unavailable in this shell):** Open Supabase Dashboard -> **SQL Editor** -> New Query -> paste and run the contents of `supabase/migrations/20261208002300_get_dashboard_metrics_rpc.sql`.
2. **True Server-Side Payments Pagination (50/page):**
   - Added `fetchPaymentsPage` in `src/features/payments/paymentsRepository.ts` using `.range(page * 50, page * 50 + 49)`, `{ count: "exact" }`, and server-side `method`, `payment_date` (`dateFrom`/`dateTo`), and `search` filters.
   - Wired `PaymentsPage.tsx` to `fetchPaymentsPage` with date filter inputs and `Prev` / `Next` pagination controls.
   - Retained `fetchAllPaginated` for complete `ReportsPage` CSV exports.
3. **Stable Payment Correction Idempotency:**
   - Updated `EditPaymentModal.tsx` to generate a unique `crypto.randomUUID()` operation ID once per intended correction and reuse it across retries (`ui-edit-${payment.id}-${opId}`).

---

## 10. Unit F2 Post-Fixture Database Growth (Measured)

- **Previous baseline (`pg_database_size`):** **14,317,235 bytes** (`14 MB`)
- **Current size (`pg_database_size`):** **21,649,075 bytes** (`21 MB`)
- **Observed growth:** **7,331,840 bytes** (`~7.0 MB`)
- *Note:* Not all growth is attributed exclusively to the 500-member / 1,200-payment `F2 Scale QA 1796687778720` fixture, as other database activity occurred between measurements.

- **Unit F2 Closure:** Verified `Page 1 / 24` through `Page 24 / 24 (1200)` on Payments, `300` dues on Pending Payments, and `₹6,00,000` on Reports. Created [20261208002500_harden_get_dashboard_metrics_rpc.sql](file:///c:/Users/Kunal%20Murke/.gemini/antigravity/scratch/gym-os/supabase/migrations/20261208002500_harden_get_dashboard_metrics_rpc.sql) for manual SQL Editor deployment. Manager direct API financial exposure remains an unresolved release blocker.
- **Unit F2 Remaining Defects Closure:** Fixed `fetchPaymentsPage` server-side member-name + receipt search beyond 1,000 rows (`F2 Member 001` -> `4`, `F2-8720-0001` -> `1`). Hardened `get_dashboard_metrics` (`20261208002500_harden_get_dashboard_metrics_rpc.sql`) deployed. Manager direct API financial exposure remains an unresolved release blocker.
