# Database Design — GYM OS (Proposed Schema Only)

> **Status**: Design specification only. Do **not** generate or execute SQL migrations until Phase 2.

## 1. Global Modeling Rules
- **Multi-Tenancy**: Every tenant-owned table includes `gym_id` (`UUID`, FK -> `gyms.id`) indexed and enforced by PostgreSQL RLS.
- **Currency**: All monetary columns are `BIGINT`/`INTEGER` named `*_paise` (`INR`, 100 paise = ₹1). Zero `FLOAT`/`NUMERIC` money fields.
- **Unknowns Stay Unknown**: Incomplete imported register fields (`start_date`, `end_date`, `agreed_price_paise`, `phone_e164`) remain `NULL` rather than defaulted to guesses.
- **Immutable Financial & Membership History**: Do not delete or overwrite financial ledger rows or closed memberships; use append-only corrections/refunds and status transitions.

## 2. Proposed Entities

### Tenant & Access
- **`gyms`**: `id`, `slug` (unique), `name`, `tagline`, `logo_url`, `brand_accent_hex`, `timezone` (`Asia/Kolkata`), `currency` (`INR`), `upi_vpa`, `whatsapp_phone_number_id`, `whatsapp_waba_id`, `onboarding_completed`, `created_at`.
- **`gym_users`**: `id`, `gym_id`, `auth_user_id` (FK -> `auth.users`), `role` (`owner`), `display_name`, `created_at`.

### Plans, Members & Memberships
- **`membership_plans`**: `id`, `gym_id`, `name`, `duration_days` (or months + days), `default_price_paise`, `is_active`, `created_at`.
- **`members`**: `id`, `gym_id`, `member_code`, `full_name`, `phone_e164` (`NULL` if unknown), `email`, `record_verification_status` (`verified | unverified | needs_review`), `verification_notes`, `whatsapp_opt_in` (`boolean`), `whatsapp_opt_in_at`, `whatsapp_opted_out_at`, `status` (`active | inactive | archived`), `import_batch_id`, `created_at`, `updated_at`.
- **`memberships`**: `id`, `gym_id`, `member_id`, `plan_id` (`NULL` if custom/legacy), `start_date` (`NULL` if unknown), `end_date` (`NULL` if unknown), `agreed_price_paise` (`NULL` if unknown), `price_override_reason`, `renewed_from_membership_id`, `status` (`active | expired | pending_payment | cancelled`), `created_at`.
  - *Renewal Pricing Rule*: New renewal defaults `agreed_price_paise` to the previous membership's `agreed_price_paise`, falling back to `membership_plans.default_price_paise` only if no prior agreed price exists.

### Financial Ledger & Payment Links
- **`payment_obligations`** (dues per membership/charge): `id`, `gym_id`, `member_id`, `membership_id`, `total_due_paise`, `amount_paid_paise`, `balance_paise` (derived/maintained transactionally), `due_date`, `status` (`pending | partial | paid | overdue | void`), `created_at`.
- **`payments`** (append-only ledger): `id`, `gym_id`, `member_id`, `obligation_id`, `entry_type` (`payment | refund | correction`), `amount_paise` (signed or positive with `entry_type`), `method` (`cash | upi_direct | razorpay_link | adjustment`), `external_reference` (UPI ref / Razorpay payment id), `related_payment_id` (for refunds/corrections), `reason` (required for refund/correction), `recorded_by_user_id`, `occurred_at`, `created_at`.
- **`payment_links`**: `id`, `gym_id`, `member_id`, `obligation_id`, `razorpay_link_id` (unique), `short_url`, `amount_paise`, `status` (`created | paid | expired | cancelled`), `expires_at`, `created_at`.
- **`webhook_events`**: `id`, `provider` (`razorpay | meta_whatsapp`), `provider_event_id` (unique per provider for deduplication), `gym_id` (`NULL` if unmapped), `signature_verified` (`boolean`), `payload_json`, `processing_status` (`received | processed | ignored | failed`), `error_message`, `received_at`, `processed_at`.

### WhatsApp, Automation & Audit
- **`reminder_rules`**: `id`, `gym_id`, `name`, `trigger_type` (`pre_expiry | due_today | overdue_membership | overdue_balance`), `offset_days`, `template_name`, `template_language`, `quiet_hours_start`, `quiet_hours_end`, `is_enabled`, `created_at`.
- **`reminder_dispatches`**: `id`, `gym_id`, `rule_id`, `member_id`, `membership_id`, `obligation_id`, `scheduled_for`, `idempotency_key` (unique, prevents duplicate sends per cycle), `status` (`queued | sent | skipped_unverified | skipped_no_consent | failed`), `whatsapp_message_id`, `created_at`.
- **`whatsapp_messages`**: `id`, `gym_id`, `member_id`, `direction` (`inbound | outbound`), `wa_message_id` (unique when present), `message_type` (`template | text | interactive`), `template_name`, `body_text`, `status` (`queued | sent | delivered | read | failed | received`), `customer_window_expires_at`, `error_code`, `created_at`.
- **`csv_import_batches`**: `id`, `gym_id`, `filename`, `total_rows`, `verified_rows`, `unverified_rows`, `imported_by_user_id`, `created_at`.
- **`audit_logs`**: `id`, `gym_id`, `actor_user_id`, `entity_type`, `entity_id`, `action`, `reason`, `before_json`, `after_json`, `created_at`.

## 3. Unresolved Schema Questions
- Do we need GST fields (`gst_number`, `tax_rate_bps`, `tax_paise`) on `gyms` / `payment_obligations` in V1?
- Should `memberships` support a `paused/frozen` state in V1, or only `active | expired | pending_payment | cancelled`?
- If a member has multiple phone numbers in legacy physical registers, should `members` enforce unique `phone_e164` per `gym_id` (when non-null)?
