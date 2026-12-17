# GYM OS — Stage 2 Member Management Test Matrix (`gym-os-dev`)

**Suite**: `tests/unit/stage2_members.test.mjs` — **1/1 PASS** (`7.34s`)

| Scenario | Description | Result |
| :--- | :--- | :--- |
| M01 | Quick Add without membership | **PASS** |
| M02 | Full Registration: ₹2,000 fee, ₹2,000 cash -> `active` | **PASS** |
| M03 | ₹3,000 fee, ₹1,000 paid, activate now -> `active` | **PASS** |
| M04 | ₹3,000 fee, ₹1,000 paid, activate after full payment -> `pending_payment` | **PASS** |
| M05 | ₹5,000 fee, Pay Later, activate now -> `active` | **PASS** |
| M06 | ₹5,000 fee, Pay Later, activate after full payment -> `pending_payment` | **PASS** |
| M07 | Custom fee ₹1,800 & custom duration -> `active` | **PASS** |
| M08 | Future start date (`2027-02-01`) -> `pending_payment` (not premature active) | **PASS** |
| M09 | Indian phone normalization (`98000 00109`, `+91`, `0` prefix) & duplicate detection | **PASS** |
| M10 | Blank member name rejected by DB `CHECK` constraint | **PASS** |
| M11–M12 | Repeated/concurrent registration payment idempotency (`p_idempotency_key`) | **PASS** |
| M13 | Edit member name preserves `total_due_paise` & `amount_paid_paise` | **PASS** |
| M14–M15 | Archive & Restore member | **PASS** |
| M16 | Delete unused member (no history) | **PASS** |
| M17 | Delete member with financial history rejected by `trg_prevent_member_delete_with_history` | **PASS** |
| M18 | CSV import RPC (`import_members_csv`) with valid & unverified rows | **PASS** |
