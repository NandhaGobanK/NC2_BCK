# Vercel Environment Variables Guide

Configure these environment variables in **Vercel → Project Settings → Environment Variables** before deploying to Production (and Preview if you want full functionality on preview URLs).

---

## Core & Auth

| Variable | Required | Description / Example |
| --- | --- | --- |
| `APP_URL` | Yes | Canonical public URL without a trailing slash, e.g. `https://www.neydhalclothing.in` |
| `SESSION_SECRET` | Yes | Strong random secret (32+ characters) used to sign admin/staff/customer session cookies so logins persist across serverless instances |
| `ADMIN_RESET_PASSCODE` | Optional | Secret passcode enabling the admin password reset flow |
| `CRON_SECRET` | Yes (if using cron jobs) | Secret passed in the `Authorization: Bearer <CRON_SECRET>` header to authorize scheduled cron endpoints (query params are not accepted) |

> Tip: Generate `SESSION_SECRET` and `CRON_SECRET` using:
> ```bash
> openssl rand -hex 32
> ```

---

## Supabase (Database)

| Variable | Required | Description / Example |
| --- | --- | --- |
| `SUPABASE_URL` | Yes | Supabase Project API URL (`https://<project-ref>.supabase.co`), **not** the Dashboard URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Server-side `service_role` secret key (**do not** use the `anon` / `sb_publishable_` key) |

---

## Google OAuth

| Variable | Required | Description / Example |
| --- | --- | --- |
| `GOOGLE_CLIENT_ID` | Yes (for Google Sign-In / Sheets) | OAuth 2.0 Web Client ID from Google Cloud Console |
| `GOOGLE_CLIENT_SECRET` | Yes (for Google Sign-In / Sheets) | OAuth 2.0 Web Client Secret from Google Cloud Console |

---

## Razorpay (Payments)

| Variable | Required | Description / Example |
| --- | --- | --- |
| `RAZORPAY_KEY_ID` | Yes (for online payments) | Razorpay Key ID (live key for Production) |
| `RAZORPAY_KEY_SECRET` | Yes (for online payments) | Razorpay Key Secret |
| `RAZORPAY_WEBHOOK_SECRET` | Yes (for webhooks) | Webhook signing secret configured in Razorpay Dashboard |

See [`docs/RAZORPAY_SETUP_GUIDE.md`](./RAZORPAY_SETUP_GUIDE.md) for webhook and setup details.

---

## Cloudflare R2 (Media & Invoices Storage)

| Variable | Required | Description / Example |
| --- | --- | --- |
| `R2_ACCOUNT_ID` | Yes (for R2 uploads/CDN) | Cloudflare Account ID |
| `R2_ACCESS_KEY_ID` | Yes (for R2 uploads/CDN) | R2 API token Access Key ID |
| `R2_SECRET_ACCESS_KEY` | Yes (for R2 uploads/CDN) | R2 API token Secret Access Key |
| `R2_BUCKET_NAME` | Yes (for R2 uploads/CDN) | Public media bucket name |
| `R2_INVOICES_BUCKET_NAME` | Optional | Invoices bucket name (defaults to `neydhal-invoices` if unset) |
| `R2_PUBLIC_BASE_URL` | Yes (for R2 uploads/CDN) | Public CDN base URL without a trailing slash, e.g. `https://media.neydhalclothing.in` |

See [`docs/CLOUDFLARE_R2_CDN_GUIDE.md`](./CLOUDFLARE_R2_CDN_GUIDE.md) for full R2 setup steps.

---

## Web Push Notifications (VAPID)

| Variable | Required | Description / Example |
| --- | --- | --- |
| `VAPID_PUBLIC_KEY` | Yes (for push alerts) | Base64 URL-safe VAPID public key |
| `VAPID_PRIVATE_KEY` | Yes (for push alerts) | Base64 URL-safe VAPID private key |
| `VAPID_SUBJECT` | Yes (for push alerts) | Contact URI, e.g. `mailto:support@neydhalclothing.in` |

---

## Variables You Do **Not** Need to Set on Vercel

- `NODE_ENV`, `VERCEL`, `VERCEL_URL`, `VERCEL_PROJECT_PRODUCTION_URL`, and `PORT` are automatically provided by Vercel.
- `DISABLE_HMR` is only used for local development.
- `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, and `WHATSAPP_VERIFY_TOKEN` have been removed from the codebase and are no longer needed.

---

## Deployment Checklist

1. Add all required variables above for **Production** (and optionally **Preview**).
2. Ensure no values include surrounding quotes (`"..."` or `'...'`), trailing slashes on URLs, or masked bullet characters (`•`).
3. Trigger a **Redeploy** in Vercel after updating environment variables so serverless functions pick up the latest values.
