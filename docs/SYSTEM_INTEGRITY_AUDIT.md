# GYM OS — System-Wide Business Logic, Financial Integrity, Security & Regression Audit

**Date**: 2026-12-11  
**Environment**: `gym-os-dev` (`tjerwtdenkdojzwkufxs`)

## 1. Immediate Issue: Historical Balance vs Current Outstanding
- **Observation**: Payments page showed `₹500` payment with `Bal ₹1,000` and `₹1,000` payment with `Bal ₹0` for Member 2 (total fee `₹1,500`), while Pending Payments showed `₹0` outstanding.
- **Root Cause**: `payments.remaining_balance_after_paise` is the **historical post-transaction balance** immediately after each payment (`₹1,500 - ₹500 = ₹1,000`, then `₹1,000 - ₹1,000 = ₹0`), whereas Pending Payments shows the **current outstanding balance** (`₹0`). The label `Bal` in `PaymentsPage.tsx` was ambiguous (P2).
- **Fix**: Updated `src/features/payments/PaymentsPage.tsx` to label it `Bal after txn:`.

## 2. Module-by-Module Audit Summary
- **Authentication & Role Isolation**: `AuthProvider.tsx` (`setIsLoading(true)` on `SIGNED_IN`, `signOut` clears `localStorage` + `window.history.replaceState(null, "", "/")`) and `App.tsx` (centralised `super_admin` route tree) verified via `scripts/verify_auth_switch.mjs` (4/4 PASS).
- **Financial Ledger & Integer Paise**: `payment_obligations`, `payments` (append-only), `record_manual_payment`, `record_pt_payment`, `reverse_payment` all use integer paise and idempotency keys. Pending `payment_submissions` do not count as confirmed collections or commissions.
- **Personal Training & Commissions**: `create_pt_agreement_with_obligation`, `record_pt_payment`, `enforce_pt_session_limit`, `handle_pt_payment_commission` (historical rate snapshot on refunds), and `enforce_commission_payout_balance` verified via `scripts/verify_task3_pt.mjs` (PASS).
- **Revenue & Profit Tracker**: `get_monthly_revenue_profit_summary` & `get_six_month_revenue_profit_series` verified via `scripts/verify_task4_revenue_profit.mjs` (exact paise reconciliation + Manager denied access: PASS).
- **Backup & Recovery (v2)**: `admin_export_gym_backup` & `admin_restore_gym` (`schema_version: 2`, 20 tables, `app.is_restoring` trigger guard, `gym_settings` replacement, `balance_paise` excluded) verified via `scripts/verify_backup_restore_v2.mjs` + manual UAT (PASS).

## 3. Known Limitations & Separate Release Gates
- **External Integrations**: Live WhatsApp Cloud API and Razorpay webhooks remain disabled in dev.
- **Lint Warnings**: 5 pre-existing `react-hooks/exhaustive-deps` warnings remain (0 errors).
- **Bundle Size**: Main Vite chunk is `~643 kB` (code-splitting deferred to production optimization).

## 4. Evidence-Based Scenario Classification
- **PASS (Verified with actual test execution)**:
  - `scripts/verify_task3_pt.mjs`: PT agreement & obligation creation, ₹6,000 collection → ₹2,400 commission (40%), rate change to 30% + `reverse_payment` preserving 40% historical snapshot, excess payout blocked, 3rd session blocked on 2-session package, destructive gym delete blocked.
  - `scripts/verify_task4_revenue_profit.mjs`: ₹6,000 PT + ₹2,000 fixed + ₹500 variable + ₹1,500 payout = ₹2,000 cash surplus, duplicate expense idempotency blocked, 6-month series, Manager denied `get_monthly_revenue_profit_summary`.
  - `scripts/verify_auth_switch.mjs`: Same-browser `Owner → SignOut → Manager → SignOut → Trainer → SignOut → Owner` (4/4 PASS).
  - `scripts/verify_backup_restore_v2.mjs` + Manual UAT: Non-admin export/restore denied, v2 export, preview, duplicate conflict guard, atomic restore.
- **NOT TESTED (External / Deferred)**:
  - Live WhatsApp Cloud API delivery & Razorpay live webhooks (intentionally disabled in dev).
