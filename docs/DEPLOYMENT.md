# Deployment & Backup Guide — GYM OS

## 1. Cloudflare Pages Configuration (Free Tier)
- **Build command**: `npm run build`
- **Build output directory**: `dist`
- **SPA Routing**: Configured via [public/_redirects](file:///c:/Users/Kunal%20Murke/.gemini/antigravity/scratch/gym-os/public/_redirects) (`/* /index.html 200`).
- **Security Headers & CSP**: Configured via [public/_headers](file:///c:/Users/Kunal%20Murke/.gemini/antigravity/scratch/gym-os/public/_headers).
- **Environment Variables (Public Only)**:
  - `VITE_SUPABASE_URL`
  - `VITE_SUPABASE_PUBLISHABLE_KEY`
  - *Never* place `SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_*`, or `META_*` secrets in `VITE_*` variables.

## 2. Supabase Auth Redirect URLs
In Supabase Dashboard -> Authentication -> URL Configuration:
- Set **Site URL** to your `https://<project>.pages.dev` URL (or `http://localhost:5173` for local dev).
- Add `https://<project>.pages.dev/**` to **Redirect URLs** for password recovery.

## 3. Supabase Edge Functions & Secrets
Deploy functions via `npx supabase functions deploy`:
- `whatsapp-webhook` (requires `META_APP_SECRET`, `META_WEBHOOK_VERIFY_TOKEN`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`)
- `process-reminders` (requires `META_WHATSAPP_TOKEN`, `META_GRAPH_API_VERSION`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`)
- `create-razorpay-link` (requires `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`)
- `razorpay-webhook` (requires `RAZORPAY_WEBHOOK_SECRET`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`)

## 4. Backup & Recovery (Free Tier)
- **Migrations**: Versioned in `supabase/migrations/` (12 additive migrations).
- **Database Exports**: Run periodic `npx supabase db dump --remote -f backup.sql` and store encrypted offline.
- **Storage**: Export `gym-logos` bucket objects periodically.
- **Never** restore directly over a live database without verifying in a staging project first.
