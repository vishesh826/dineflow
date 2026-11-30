# DineFlow — Smart Ordering. Faster Service. Better Business.

Multi-tenant restaurant SaaS: QR table ordering, live order tracking, kitchen display, waiter dashboard,
three payment options, owner admin, super admin, reports. Next.js 14 (App Router) + TypeScript + Tailwind + Supabase.

## 1. Set up (about 15 minutes)
1. Create a Supabase project. In the SQL editor run, in order: `supabase/migrations/001_schema.sql`, `002_storage_limits.sql`, `003_billing.sql`.
2. `cp .env.example .env.local` and fill in the project URL, anon key and **service role key** (server only).
3. `npm install && npm run dev` → http://localhost:3000
4. Register on `/register`, then promote yourself to platform admin once (SQL editor):
   `update profiles set is_super_admin = true where id = '<your auth user id>';` → `/admin`
5. Optional: in Auth settings turn off "Confirm email" for faster testing. If it stays on, the restaurant is created on first login after confirming.

## 2. Pages
| URL | Who |
|---|---|
| `/` landing, `/login`, `/register` | public |
| `/r/<slug>?t=<table-qr-token>` | customer (no account) |
| `/order/<id>?k=<key>` | customer live tracking |
| `/dashboard/*` | owner / manager |
| `/kitchen` | kitchen (TV) |
| `/waiter` | waiter / cashier |
| `/admin` | platform super admin |

## 3. Online payments (Razorpay) — not active until you configure it
Set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` (use `rzp_test_` keys first). In Razorpay point a webhook at
`https://<your-domain>/api/webhooks/razorpay` for `payment.captured` / `order.paid`. A payment becomes **paid only** from that
signature-verified webhook. Never from the browser. Until configured, the option is disabled and labelled as unavailable.

**Important:** v1 uses ONE Razorpay account (yours), so online money lands with the platform. Paying each restaurant its own
share needs Razorpay Route / Marketplace (linked accounts) or per-restaurant keys. Decide this before taking live online payments for other restaurants.

## 4. Scheduling (optional, recommended)
Enable `pg_cron` and run the commented `cron.schedule` line at the end of `003_billing.sql` to expire lapsed subscriptions and create expiry reminders daily.

## 5. Known gaps (not built yet)
- Waiters are not assigned to specific tables (they see all open orders).
- No coupon/discount UI (the `discount` column exists; totals show none).
- Partial payments and refunds: the admin flags exist but no flow uses them.
- No automated subscription billing: renewals are recorded by the super admin (`Payments` tab).
- No "customers" table: ordering is anonymous by design, so the admin overview shows orders, not customers.
- PDF export uses the browser's Print → Save as PDF; CSV export is native.
