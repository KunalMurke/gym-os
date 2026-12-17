# Automation & Operational Workflows — GYM OS

## 1. Legacy Physical Register CSV Import
1. Owner uploads CSV -> parsed client-side with **Papa Parse** with column mapping preview.
2. Validation converts valid INR amounts to integer paise and normalizes Indian phone numbers to `+91...` E.164.
3. **Unknown Preservation**: Missing expiry dates, start dates, or prices stay `NULL` (never fabricated).
4. **Verification Gate**: Any imported row with missing/ambiguous critical fields (or imported from unverified register sheets) is saved with `record_verification_status = 'unverified'`.
5. Owner resolves flagged records via the **Action Centre** verification queue before automation can touch them.

## 2. Membership Renewal & Pricing Flow
1. Selecting "Renew" on a member pre-fills `agreed_price_paise` from their **most recent membership's `agreed_price_paise`** (not the current list price).
2. If the owner changes the price, an override reason is captured and logged in `audit_logs`.
3. Creating/renewing a membership creates a `payment_obligations` record in integer paise within a DB transaction.

## 3. Payment, Partial Balance, Refund & Razorpay Flow
### Manual Cash / Direct UPI
- Owner selects Cash or Direct UPI (+ optional UPI reference), enters partial or full amount in INR (converted cleanly to paise).
- Server RPC atomically inserts an immutable `payments` row, updates `payment_obligations` (`amount_paid_paise`, `balance_paise`, `status`), and activates/updates the membership if settled per rule.

### Refunds & Audited Corrections
- Refunds and ledger corrections **never** edit existing `payments` rows.
- Owner submits a reason-required correction/refund -> appends a negative/offsetting `payments` row linked via `related_payment_id` + writes `audit_logs`.

### Razorpay Test-Mode Payment Links
1. Owner triggers "Create Payment Link" -> Edge Function calls Razorpay Test API with exact `balance_paise` and metadata (`gym_id`, `obligation_id`, `member_id`), stores `payment_links`.
2. **Browser redirects are informational only**—never mark paid on redirect or screenshot upload.
3. Razorpay sends webhook -> Edge Function verifies `X-Razorpay-Signature` HMAC using raw body + secret.
4. Edge Function inserts into `webhook_events` (`provider_event_id` unique constraint deduplicates retries) and transactionally records the payment and settles `payment_obligations`.

## 4. Official Meta WhatsApp & Reminder Automation
### Automated Reminder Dispatch (Cron)
1. Scheduled job runs for each enabled `reminder_rules` entry, respecting gym timezone (`Asia/Kolkata`) and quiet hours.
2. **Strict Eligibility Filter**:
   - `members.record_verification_status = 'verified'` (hard block on `unverified`/`needs_review`)
   - `members.whatsapp_opt_in = true` AND `members.whatsapp_opted_out_at IS NULL`
   - Valid `phone_e164` present
   - Not already dispatched for this rule/cycle (`reminder_dispatches.idempotency_key`)
3. Outbound business-initiated reminders **must** use Meta-approved template messages.

### Two-Way Inbox & Inbound Webhooks
1. Meta webhook receiver verifies `X-Hub-Signature-256` and deduplicates event IDs.
2. Inbound messages open/refresh the 24-hour `customer_window_expires_at` window, appear via **Supabase Realtime** in the owner's 2-way inbox, and detect opt-out keywords (e.g., `STOP`, `UNSUBSCRIBE`) to immediately set `whatsapp_opted_out_at`.
3. Inside the 24-hour window, the owner can send free-form replies; outside the window, the UI restricts outbound sends to approved templates (with a direct WhatsApp `wa.me` fallback shortcut if desired).

## 5. Resolved Workflow Policies & Open Items
- **Partial-Payment Activation**: Configurable per gym by the owner (activate on first partial payment vs require 100% settlement).
- **Renewal Start Date**: Early renewals chain after current expiry; late renewals start on the confirmed renewal date, with owner override.
- **Direct UPI**: Static gym UPI QR/VPA supported alongside manual owner payment confirmation.
- **Open Items**: Finalize exact multi-lingual opt-out keyword list and WhatsApp template retry policy in Phase 5.
