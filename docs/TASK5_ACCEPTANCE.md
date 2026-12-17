# GYM OS — Task 5 Functional Acceptance Checklist

**QA Gym**: `GYM OS Functional QA` (`slug: gym-os-functional-qa`)  
**Last Updated**: 2026-12-11

| ID | Phase | Workflow | Status | Evidence / Notes |
| :--- | :--- | :--- | :--- | :--- |
| 5A-1 | Staff | Staff directory & search/filter | PASS | Verified in `verify_pt_workflows_e2e.mjs` |
| 5A-2 | Staff | Invite staff & resend invitation | PASS | Verified in `verify_task5_final.mjs` |
| 5A-3 | Staff | Edit staff permissions & backend enforcement | PASS | Verified in `verify_task5_complete.mjs` (`view_own_commissions` RLS) |
| 5A-4 | Staff | Suspend & reactivate staff | PASS | Verified in `verify_task5_complete.mjs` (`is_active` revokes/restores access) |
| 5A-5 | Staff | Staff activity history | PASS | Verified in `verify_task5_final.mjs` |
| 5B-1 | PT | Create & edit duration/session PT packages | PASS | Verified in `verify_pt_workflows_e2e.mjs` |
| 5B-2 | PT | Archive PT package | PASS | Verified in `verify_task5_complete.mjs` (`is_active = false`) |
| 5B-3 | PT | Primary/secondary trainer assignment, unified General & Paid PT drawer | PASS | Verified in `verify_task5_remaining.mjs` |
| 5B-4 | PT | Create PT subscription & reload persistence | PASS | Verified in `verify_pt_workflows_e2e.mjs` (`p:has-text(pkgName)` after reload) |
| 5B-5 | PT | Collect partial & full PT payments | PASS | Verified in `verify_pt_payment` + `verify_pt_workflows_e2e.mjs` |
| 5B-6 | PT | Renew PT subscription | PASS | Verified in `verify_task5_complete.mjs` (`create_pt_agreement_with_obligation`) |
| 5B-7 | PT | Log & correct PT sessions; duplicate/excess guard | PASS | Verified in `verify_task3_pt.mjs` + `verify_pt_workflows_e2e.mjs` |
| 5B-8 | PT | Commission rate config, payout & balance | PASS | Verified in `verify_task3_pt.mjs` + `verify_task4_revenue_profit.mjs` |
| 5C-1 | Trainer/Profile | Dedicated Trainer navigation & assigned clients | PASS | Verified in `verify_pt_workflows_e2e.mjs` |
| 5C-2 | Trainer/Profile | Workout & diet plans, progress, notes | PASS | Verified in `verify_task5_final.mjs` (`74.5 kg`, `QA Push Pull`, `QA High Protein`) |
| 5C-3 | Trainer/Profile | Member Profile Training section | PASS | Verified in `verify_task5_final.mjs` |
| 5D-1 | Security/Rel | Manager PT submission & Owner approval | PASS | Verified in `verify_task5_complete.mjs` (`payment_submissions` pending) |
| 5D-2 | Security/Rel | Cross-gym, unassigned trainer, direct API restrictions | PASS | Verified in `verify_task4_revenue_profit.mjs` & RLS |
| 5D-3 | Security/Rel | Mobile 390px layout & dark/light readability | PASS | Verified in `verify_pt_workflows_e2e.mjs` |
