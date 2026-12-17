# First Gym Onboarding Procedure — GYM OS

1. **Create Gym Tenant (Admin)**: Insert row in `public.gyms` (`slug`, `name`, `location_label`, `timezone = 'Asia/Kolkata'`). `gym_settings` is provisioned automatically.
2. **Provision Owner Account (Admin)**: Create owner user in Supabase Auth (`enable_signup = false` blocks public self-signup) and link in `public.gym_users` (`role = 'owner'`).
3. **Gym Branding**: Owner signs in -> **Settings** -> upload logo (`PNG`/`JPEG`/`WEBP`, <= 2 MB), set contact phone, address, business info, and static UPI VPA.
4. **Membership Plans**: Owner opens **Members -> Plans & renewals** -> creates Monthly, Quarterly, Half-Yearly, or Annual plans.
5. **Legacy Register CSV Import**: Owner opens **Members -> Import CSV** -> downloads template -> uploads CSV -> reviews duplicate warnings & incomplete (`unverified`) rows -> confirms import.
6. **Verify Legacy Records**: Owner reviews `To verify` members, confirms expiry dates and agreed fees, and obtains explicit WhatsApp consent before enabling reminders.
7. **Payment & Reminder Rules**: Owner configures partial-payment activation and reminder schedule in **Settings** and **Automations** (keep live WhatsApp/Razorpay disabled until provider credentials are verified).
