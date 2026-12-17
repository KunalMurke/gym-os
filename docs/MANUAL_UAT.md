# GYM OS — Manual UAT Log

## Phase 1: Super Admin & Authentication Isolation

### P0 Authentication Incident: Owner → Sign Out → Super Admin
- **Root Cause**: In `src/app/AuthProvider.tsx` (`onAuthStateChange`), `SIGNED_IN` updated `session` and `user` synchronously while `isLoading` remained `false` and `isPlatformAdmin` was still `false`, causing `useActiveRole` to resolve `role = "owner"` and render the previous Owner's dashboard before `platform_admins` resolved. Additionally, `signOut` did not clear `localStorage` (`ACTIVE_GYM_KEY`).
- **Fix**:
  - Set `setIsLoading(true)` synchronously on `SIGNED_IN` in `onAuthStateChange` so protected routes wait until `loadAuthorizedGyms(nextSession)` resolves `platform_admins` and `gym_users`.
  - Cleared `activeGymId`, `gyms`, `isPlatformAdmin`, `authError`, and `localStorage.removeItem(ACTIVE_GYM_KEY)` on `signOut` and whenever `platform_admins` resolves `true`.
- **Automated Regression Evidence (`scripts/verify_auth_switch.mjs`)**:
  - `Owner login`: **PASS**
  - `Owner -> SignOut -> Manager` (same browser context, no manual storage clear): **PASS**
  - `Manager -> SignOut -> Trainer` (same browser context): **PASS**
  - `Trainer -> SignOut -> Owner` (same browser context): **PASS**
- **Pending Manual UAT**:
  - Project owner to verify `Owner -> Sign Out -> Super Admin` in browser using Super Admin credentials.

### Backup & Restore v2 (`20261211003700_admin_backup_restore_v2.sql`)
- **Finding**: `public.admin_restore_gym` was missing from `pg_proc`, and `20261211002900_admin_restore_gym_rpc.sql` only covered 7 core tables, omitting `gym_users`, `trainer_assignments`, PT packages/agreements/sessions, commissions/payouts, workout/diet plans, progress entries, and gym expenses/templates.
- **Fix**: Created `20261211003700_admin_backup_restore_v2.sql` with `admin_export_gym_backup(uuid)` (`schema_version: 2`) and atomic `admin_restore_gym(jsonb)` covering all 20 tables with Super Admin (`is_platform_admin()`) enforcement, conflict detection (`23505` on duplicate `id`/`slug`), and no passwords/tokens in backups.
- **Deployment & Verification**: `20261211003700_admin_backup_restore_v2.sql` deployed; `scripts/verify_backup_restore_v2.mjs` confirmed `nonAdminExportDenied: true` and `nonAdminRestoreDenied: true`.

### P0 Role-Based Routing Fix (`Owner /reports -> Sign Out -> Super Admin`)
- **Root Cause**: `AuthProvider.signOut()` did not reset the browser URL from `/reports` to `/`, and `src/App.tsx` only blocked `role === "trainer"` on gym routes (`/reports`, `/payments`, `/members`, etc.) without blocking `role === "super_admin"`.
- **Fix**:
  - `src/App.tsx`: Added a dedicated `if (role === "super_admin")` route tree that only mounts `/` and `/super-admin` (`SuperAdminPage`) and redirects all other paths to `/`.
  - `src/app/AuthProvider.tsx`: `signOut()` now calls `window.history.replaceState(null, "", "/")` to clear the previous user's route.

### Backup & Restore Error Handling Fix (`SuperAdminSettingsPanel.tsx`)
- **Root Cause of Generic `"Restore failed"`**: `supabase.rpc("admin_restore_gym", ...)` returns a plain `PostgrestError` object (`{ code: '23505', message: '...' }`), which is not `instanceof Error`. `SuperAdminSettingsPanel.tsx` threw `error` and caught `err instanceof Error ? err.message : "Restore failed"`, discarding the actual `23505` conflict message.
- **Fix**:
  - Mapped `23505` / conflict errors to `"Gym already exists: a gym with this ID or slug already exists. Restore was blocked to prevent overwriting existing records."`
  - Added conflict detection in Restore Preview (`gyms.some(g => g.id === id || g.slug === slug)`), disabling `Confirm Restore` when a conflict is detected and displaying the error/warning directly inside the Restore Preview card.
- **Related Findings Recorded**:
  - `onboarding_completed: false` on gyms with accepted owners is an onboarding-flag update gap (to be addressed in the Onboarding UAT phase).
  - `payment_submissions`, `reminder_rules`, `message_templates`, and `audit_logs` are currently excluded from v2 backup alongside intentional exclusions (passwords/tokens, expired support grants, outbound message queues).
