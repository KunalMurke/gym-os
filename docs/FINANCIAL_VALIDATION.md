# GYM OS — Financial Validation Evidence (`gym-os-dev`)

- **Test Suite**: `tests/unit/financial_qa.test.mjs` (1/1 PASS, 8.01s)
- **Environment**: Live Supabase `gym-os-dev` (`tjerwtdenkdojzwkufxs`) using an isolated disposable test gym and authenticated Owner session (`VITE_SUPABASE_PUBLISHABLE_KEY`), cleaned up after execution.

## Verified Totals (6 Fictional Members A–F)
- **Total Membership Fees**: `₹29,800` (`2,980,000` paise)
- **Initial Confirmed Collections**: `₹19,500` (`1,950,000` paise)
- **Initial Outstanding**: `₹10,300` (`1,030,000` paise)

## Verified Operations & Rejections
1. **Collect ₹1,500 from Member B**: Collections `₹21,000`, Outstanding `₹8,800` — PASS.
2. **Reverse ₹1,500 payment (`reverse_payment` with `p_entry_type: "refund"`)**: Collections `₹19,500`, Outstanding `₹10,300` — PASS.
3. **Collect ₹5,000 from Member C (Direct UPI)**: Collections `₹24,500`, Outstanding `₹5,300` — PASS.
4. **Rejections**: Zero (`0`), negative (`-100`), overpayment (`9999999`), and payment against fully paid Member A all rejected by `record_manual_payment` — PASS.

## Stage 1 Closing Checks (`tests/unit/stage1_closing.test.mjs`, 1/1 PASS, 4.40s)
- **Existing `test` gym**: 1 non-archived member, 1 active non-archived membership (`active <= total`).
- **Duplicate `idempotency_key`**: Created exactly 1 `payments` row.
- **Concurrent payments**: `Promise.all` of two full-balance payments resulted in 1 success and 1 rejection (no overpayment).
- **Correction vs Refund**: `reverse_payment` with `p_entry_type: "correction"` recorded `entry_type = 'correction'`.
- **Archived Member**: Excluded from non-archived count while preserving `balance_paise = 50000` in `payment_obligations`.
