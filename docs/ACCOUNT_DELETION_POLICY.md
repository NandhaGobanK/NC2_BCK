# Account & Data Deletion Policy and Implementation Plan — Neydhal Clothing

> **Public URL (for website footer, Privacy Policy & Google Play Data Safety):** `https://www.neydhalclothing.in/account-deletion`  
> **Last updated:** December 23, 2026  
> **Reference model:** Adapted from standard e-commerce account-deletion best practices (self-service + email/phone fallback, immediate deactivation, 15-day restore window, permanent purge, statutory tax retention exceptions).

---

## Part 1: Published Account & Data Deletion Policy

### 1. Methods to Request Account Deletion

Customers may request deletion of their Neydhal Clothing account and associated personal data using either method below:

#### Option 1 — Self-Service in My Account (Fastest — Live Now)
Signed-in customers can deactivate and schedule their account for deletion directly in **My Account** (`https://www.neydhalclothing.in/my-account.html#account-deletion`):
1. Sign in to your Neydhal Clothing account using **Google Sign-In**.
2. Open **My Account → Delete Account**.
3. Check the acknowledgment box, type **`DELETE`**, and click **Deactivate & Delete**.

#### Option 2 — Request via Email or Phone / WhatsApp (No Sign-In Required)
You do not need to reinstall the app or sign in to submit a deletion request. Reach us directly from your **registered email address or registered mobile/WhatsApp number**:
- **Email:** `support@neydhalclothing.in`
- **Subject line:** `Account Deletion Request`
- **Phone / WhatsApp:** `+91 88073 92520`
- **Required details:**
  - Your registered full name
  - Your registered email address and/or mobile (WhatsApp) number
  - Optional: Customer account code (e.g., `NC995`) if visible in your header

### 2. What Happens After You Request Deletion (3-Stage Lifecycle)

1. **Immediate Deactivation**
   - Your account is deactivated immediately upon verification/confirmation.
   - You are signed out of all active browser and app sessions, and push notifications are unsubscribed.
2. **15-Day Restore Window**
   - For **15 calendar days** following your request, your account enters a pending-deletion grace period.
   - You may restore your account at any time during those 15 days simply by signing back in with the same verified email or mobile/WhatsApp number (or replying to our support confirmation for manual requests).
3. **Permanent Deletion**
   - Once the 15-day restore window expires, the scheduled purge endpoint (`GET /api/cron/purge-deleted-accounts` with `Authorization: Bearer <CRON_SECRET>`) permanently anonymizes/deletes your personal profile and account data.

### 3. What Data Is Deleted vs. Retained

| Permanently Deleted After 15 Days | Retained Strictly Under Legal / Tax Exceptions |
| --- | --- |
| Account profile (name, email, avatar, preferences) | Completed order totals, GST Tax Invoices & GST Credit Notes |
| Login credentials, Google Sign-In link & Recovery PIN hash | Payment & refund audit references (e.g., Razorpay IDs — never card/CVV/UPI PIN) |
| Saved delivery addresses | Security, fraud-prevention & dispute-resolution logs |
| Saved shopping bag, wishlist & push notification subscriptions | Records required under applicable Indian tax (GST), accounting, or legal mandates |
| Active & expired login sessions | In-progress (undelivered / disputed) order fulfillment records until resolved |

---

## Part 2: Technical Implementation Plan (Self-Service Deletion)

Follow these phases to activate **Option 2 (Instant Self-Service Deletion)** safely on top of the existing Supabase + Express architecture without breaking GST invoice integrity.

### Phase 1 — Supabase Schema Migration
Add nullable soft-deletion columns to `customer_users` and an audit table for manual/self-service tracking:

```sql
ALTER TABLE public.customer_users
  ADD COLUMN IF NOT EXISTS deletion_requested_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS deletion_scheduled_for timestamptz NULL,
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz NULL;

CREATE INDEX IF NOT EXISTS idx_customer_users_deletion_scheduled
  ON public.customer_users (deletion_scheduled_for)
  WHERE deletion_requested_at IS NOT NULL AND deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS public.account_deletion_requests (
  id text PRIMARY KEY,
  customer_id text NULL,
  source text NOT NULL CHECK (source IN ('self_service', 'email_phone', 'admin')),
  requested_at timestamptz NOT NULL DEFAULT now(),
  scheduled_for timestamptz NOT NULL,
  status text NOT NULL CHECK (status IN ('pending', 'restored', 'completed', 'cancelled')),
  resolved_at timestamptz NULL,
  notes text NULL
);
```

### Phase 2 — Server API Routes (`server.ts`)
1. **`POST /api/customer/account/request-deletion`** (`requireCustomer` + CSRF origin check):
   - Require recent re-verification (e.g., confirmation checkbox + typed `DELETE` or Google re-auth check).
   - Check if the customer has active non-terminal orders (`pending`, `confirmed`, `dispatched`). Warn clearly that active orders will still be fulfilled under legal/order retention.
   - Set `deletion_requested_at = now()`, `deletion_scheduled_for = now() + interval '15 days'`.
   - Bump `session_version`, delete all rows from `customer_sessions` for that customer, remove `customer_push_subscriptions` matching the customer, and clear the customer auth cookie.
   - Record an entry in `account_deletion_requests` (`source = 'self_service'`, `status = 'pending'`).
   - Send a confirmation notification/email stating the restore deadline date.
2. **Restore-on-Sign-In Hook** (inside Google Sign-In & Recovery PIN handlers):
   - When a customer with `deletion_requested_at IS NOT NULL`, `deleted_at IS NULL`, and `deletion_scheduled_for > now()` verifies ownership, automatically restore the account, clearing `deletion_requested_at` and `deletion_scheduled_for` and marking the lifecycle entry `status = 'restored'`.
3. **Scheduled Permanent Purge Cron Endpoint** (`GET /api/cron/purge-deleted-accounts`, protected by `Authorization: Bearer <CRON_SECRET>`):
   - Find rows where `deletion_scheduled_for <= now()` and `deleted_at IS NULL`.
   - Anonymize/clear PII on `customer_users` (name → `'Deleted Customer'`, clear `email`, `whatsapp_number`, `upi_number`, `google_sub`, `google_email`, `avatar_url`, `password_hash`, `salt`, `recovery_pin_hash`, `recovery_pin_salt`, `saved_addresses`, `bag_items`), delete linked `customer_sessions` & `customer_push_subscriptions`, set `deleted_at = now()`.
   - **Do NOT delete `orders` or GST tax invoice/credit-note rows** so statutory GST registers and financial audits remain accurate.
   - Mark matching `account_deletion_requests` as `status = 'completed'`, `resolved_at = now()`.
4. **Admin Console Queue (`admin.html`)**:
   - Allow permanent admins to log verified email/phone requests (`source = 'email_phone'`), view pending 15-day countdowns, and cancel/restore requests on customer verification.

### Phase 3 — Customer UI (`my-account.html` & `customer-login.html`)
1. Add a **Delete Account** section (`#account-deletion`) at the bottom of `my-account.html` with:
   - Clear summary of immediate deactivation, 15-day restore window, and GST retention exceptions.
   - Confirmation modal requiring the signed-in user to type `DELETE`.
2. Add a clean **Account Restored / Pending Deletion** banner on `customer-login.html` when signing in within the 15-day restore window.

### Phase 4 — Security & Privacy Safeguards
- Enforce server-side session verification and same-origin checks on all deletion/restore endpoints.
- Invalidate every active session token and push subscription immediately upon deactivation.
- Never leak whether an unauthenticated email or phone number exists in the database on public pages.
- Keep `orders` and GST tax invoices intact for statutory compliance while permanently purging profile, address, wishlist, bag, and login data.

### Phase 5 — Google Play Store & Admin Console Sync
- Submit `https://www.neydhalclothing.in/account-deletion` as the **Delete account URL** in Google Play Console → App content → Data safety.
- If custom policy text was previously saved in Supabase, go to **Admin Console → Store Policies → Privacy Policy**, click **Load Default** (or paste the updated text from `docs/PRIVACY_POLICY.md`), and click **Save Policies** so the live database copy matches.
