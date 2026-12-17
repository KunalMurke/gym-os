# Product Requirements — GYM OS

## 1. Vision & Target Profile
GYM OS is a commercially reusable, owner-first web application (mobile and desktop) for independent Indian gyms to eliminate revenue leakage from missed renewals, uncollected balances, and manual follow-ups.

**Launch Gym Profile**:
- 300–500 active/historical members.
- Incomplete physical register records (missing dates, prices, or verification).
- No dedicated receptionist (operated directly by the gym owner, often on mobile).
- Primarily cash and direct UPI payments, expanding to online payment links.

## 2. Confirmed Version 1 Scope
1. **Multi-Tenant & Gym Branding**: Single codebase supporting multiple independent gyms with gym-specific branding (name, logo, accent/surface config) via onboarding data—no code changes required.
2. **Owner Authentication**: Secure owner sign-in scoped to their gym tenant.
3. **Member Management & CSV Import/Export**: Member directory, profiles, digital membership cards, CSV import (preserving unknowns safely), and CSV export.
4. **Flexible Plans & Individual Pricing**: Configurable membership plans and durations with support for individual negotiated prices.
5. **Smart Renewal Defaults**: Renewal defaults to the member's previous agreed price, with explicit owner override.
6. **Manual Cash & Direct UPI**: Fast owner recording of cash and direct UPI payments.
7. **Partial Payments, Balances, Refunds & Corrections**: Track outstanding balances, partial settlements, refunds, and audited ledger corrections.
8. **Razorpay Test-Mode Payment Links**: Generate payment links and update balances/memberships exclusively via signature-verified, deduplicated webhooks.
9. **Official Meta WhatsApp Cloud API**: Compliant integration using official test/cloud APIs.
10. **Two-Way WhatsApp Inbox & Shortcuts**: View/reply to member messages inside GYM OS plus direct WhatsApp action shortcuts.
11. **Automated Payment & Renewal Reminders**: Scheduled reminders for upcoming renewals, due dates, and overdue balances.
12. **Configurable Rules, Consent & Opt-Outs**: Per-gym reminder timing/template rules, explicit consent tracking, and opt-out enforcement.
13. **Financial Dashboard, Reports & Action Centre**: Live collection pulse, overdue/due queues, verification backlog, and exportable reports.
14. **Isolated Fictional Sales Demo Mode**: Safe, pre-populated demonstration mode for pitching new gyms without touching live data.
15. **Reusable Gym Onboarding**: Guided tenant setup without modifying application source code.

## 3. Explicit Version 1 Non-Goals
Do **not** build any of the following in V1:
- Attendance / biometric / QR check-in tracking.
- Member self-service login portal.
- Native iOS/Android mobile apps (responsive web app only).
- AI chatbots or autonomous LLM conversation agents.
- Marketing website builder.
- SaaS subscription billing for gym owners.

## 4. Resolved Decisions & Remaining Open Items
- **Access Model**: Owner-only access in V1; secondary staff-role support deferred to a later release.
- **Receipts & Tax**: Basic INR payment receipts initially; GST-compliant invoicing (CGST/SGST) deferred pending requirements.
- **Renewal Start Date Policy**: Early renewals start the day after current expiry; late renewals start on the confirmed renewal date, with explicit owner override.
- **Renewal Price Default**: Previous agreed price (`agreed_price_paise`) is the default renewal price, with explicit audited owner override.
- **Direct UPI Workflow**: Static gym UPI QR/VPA supported for display/collection, with manual owner payment confirmation.
- **Template Languages**: English Meta WhatsApp templates initially; additional regional languages added later.
