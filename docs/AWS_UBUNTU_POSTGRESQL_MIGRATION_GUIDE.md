# Neydhal Clothing — AWS Ubuntu + PostgreSQL Community Edition Migration Guide

This guide documents **every code, database schema, environment, and infrastructure change** required to move Neydhal Clothing from **Supabase + Vercel** to a self-hosted **AWS Ubuntu EC2** server running **PostgreSQL Community Edition**, while keeping **Cloudflare R2** as your storage unit.

Everything below is mapped directly to this repository's current codebase (`server.ts`, `supabase/schema.sql`, `supabase/migrations/*`, `package.json`, `vercel.json`, and storefront HTML pages).

---

## 1. Executive Summary: What Changes vs. What Stays

### What STAYS unchanged (already decoupled from Supabase)
- **Cloudflare R2 Storage**: Public product media (`R2_BUCKET_NAME`) and private invoice vault (`R2_INVOICES_BUCKET_NAME`) already use direct S3-compatible AWS SigV4 signing inside `server.ts` and `scripts/migrate-src-images-to-r2.mjs`. Zero Supabase Storage calls exist.
- **Authentication**: Customer, staff, and admin auth already use custom Google OAuth 2.0 Direct, scrypt password hashing, HMAC-signed cookies, and server-side sessions in `customer_sessions`. Zero `supabase.auth` calls exist.
- **Real-time Updates**: Admin and storefront live updates already use **Server-Sent Events (SSE)** (`/api/store/events`, `/api/admin/events`), not Supabase Realtime. Zero `supabase.channel` calls exist.
- **Third-Party Integrations**: Razorpay checkout/webhooks, Web Push (VAPID), ST Courier tracking, WhatsApp deep links/message IDs, PDFKit invoices, and Vite multi-page HTML build stay as-is.

### What MUST change
1. **Database Engine & Permissions**: Adapt `supabase/schema.sql` to standard PostgreSQL Community Edition (remove Supabase roles `anon`/`authenticated`/`service_role`, remove RLS policies, and reconcile schema drift between `schema.sql` and `migrations/20261212_customer_account_rebinding.sql`).
2. **Backend Database Client (`server.ts`)**: Replace `@supabase/supabase-js` (313 `.from()` calls across 20 tables + 3 `.rpc()` calls) with `pg` (`Pool`) backed by `DATABASE_URL`, and map PostgREST error codes (`PGRST*`) to native PostgreSQL error codes (`42P01`, `42703`, `42883`, `23505`, `22P02`).
3. **Frontend Cleanup**: Remove dormant browser-side `@supabase/supabase-js@2` fallback code from 13 HTML pages and clean up the `#supabase-settings` card in `admin.html`.
4. **Hosting Layer**: Replace Vercel serverless/rewrite config (`api/index.ts`, `vercel.json`) with a compiled Node.js server under **PM2** behind **Nginx** (with SSE buffering disabled), SSL (Certbot / Cloudflare Full Strict), and Ubuntu `crontab` / backup jobs.

---

## 2. Current Codebase Footprint (Exact Audit)

### 2.1 Database Tables Queried in `server.ts` (313 `.from()` calls)

| Table | `.from()` Calls | Notes |
| :--- | :---: | :--- |
| `products` | 81 | Catalog, stock, pricing, GST mapping |
| `orders` | 76 | Orders, Razorpay IDs, GST breakdown, dispatch/AWB, WhatsApp status |
| `store_settings` | 38 | Singleton `'default'` row (`jsonb` configs) |
| `customer_users` | 20 | Accounts, Google OAuth, `bag_items`, deletion lifecycle |
| `categories` | 13 | Saree & blouse categories |
| `admin_users` | 12 | Scrypt + Google OAuth admin ledger |
| `notices` | 9 | Running notice board |
| `customer_notifications` | 8 | New stock, restock, notice feed |
| `customer_push_subscriptions` | 7 | Web Push subscriptions (customer) |
| `couriers` | 7 | Courier metadata & SAC codes |
| `product_reviews` | 6 | Ratings & reviews |
| `gst_categories` | 6 | Tax rules (fixed / threshold) |
| `admin_notifications` | 6 | Admin alert feed |
| `staff_users` | 5 | Staff ledger |
| `shipment_tracking` | 4 | ST Courier tracking cache |
| `customer_sessions` | 4 | Active customer sessions & refresh token hashes |
| `manual_gst_invoices` | 3 | Manual B2C / B2B / credit note records |
| `invoice_archives` | 3 | Index of PDFs/CSVs archived in private R2 bucket |
| `admin_push_subscriptions` | 3 | Web Push subscriptions (admin) |
| `product_images` | 2 | Normalized product image URLs (R2) |

### 2.2 RPCs & Supabase Query Methods in `server.ts`
- **RPCs**: Only 1 database function is called (3 fallback call sites around lines 24899–24937): `rebind_customer_account`.
- **Supabase JS methods used**:
  - Filtering: `.eq()` (185), `.filter()` (165), `.in()` (37), `.ilike()` (14), `.neq()` (7), `.or()` (6), `.lte()` (3), `.like()` (1)
  - Operations: `.select()` (167), `.update()` (117), `.delete()` (66), `.upsert()` (28), `.insert()` (19)
  - Modifiers: `.limit()` (83), `.order()` (56), `.maybeSingle()` (50), `.range()` (12), `.single()` (7)
- **Supabase Auth / Storage / Realtime**: **0 usages**.

### 2.3 Frontend Files Containing Supabase References
- **13 HTML files** load the CDN `@supabase/supabase-js@2` script and have empty default `SUPABASE_URL = ''` / `SUPABASE_ANON_KEY = ''` fallback blocks:
  - `admin.html`, `best-sellers.html`, `category.html`, `index.html`, `my-orders.html`, `new-arrivals.html`, `offer-zone.html`, `place-order.html`, `product.html`, `products.html`, `search.html`, `short.html`, `wishlist.html`
  *(Note: `admin.html` also includes the `#supabase-settings` card, `connect-supabase-btn`, `push-local-to-supabase-btn`, `copy-supabase-sql-btn`, and an `invoice_archives` warning mentioning Supabase SQL Editor.)*
- **API response flag dependency**: `index.html`, `new-arrivals.html`, `product.html`, `place-order.html`, `policies.html`, and `public/storefront-wishlist.js` check `data.supabaseConfigured` from `/api/store/*` responses. Keep returning `supabaseConfigured: true` during cutover, or rename both server and client together to `dbConfigured`.
- **Separate non-Supabase note**: `src/admin-google-sheets.ts` uses `firebase/app` and `firebase/auth` with `firebase-applet-config.json` for Google Sheets export. This is independent of your PostgreSQL migration.

---

## 3. Database Schema Changes (Schema-Wise)

### 3.1 Critical Schema Drift Fixes Found in This Repo
Do **NOT** blindly run every file inside `supabase/migrations/` after `supabase/schema.sql`. There are conflicts between `schema.sql` and `20261212_customer_account_rebinding.sql`:

| Object | `supabase/schema.sql` | `migrations/20261212_customer_account_rebinding.sql` | What `server.ts` Actually Uses | Action for PG Migration |
| :--- | :--- | :--- | :--- | :--- |
| `rebind_customer_account(...)` | Params: `p_google_sub, p_google_email, p_avatar_url, p_whatsapp_number, p_full_name, p_upi_number, p_use_both_for_checkout, p_preferred_anchor_id, p_recovery_pin_hash, p_recovery_pin_salt` | Different params: `p_anchor_id, p_secondary_id, p_full_name, p_email, ...` | **Matches `schema.sql`** (8-param and 10-param calls at lines 24899–24937) | **Use the `schema.sql` version only** |
| `customer_sessions` column | `session_token_hash` | `token_jti` | **Matches `schema.sql`** (`session_token_hash` at line 2908) | **Use the `schema.sql` version only** |
| `customer_otp_challenges` | Not present | Created | Not queried anywhere in `server.ts` | Safe to omit |
| `customer_users.bag_items` | Already included (line 336) | Separate migration `20261213` | Used | Already in `schema.sql` |
| `customer_users` deletion columns | Already included (lines 353–355) | Separate migration `20261223` | Used | Already in `schema.sql` |
| `orders.whatsapp_*` columns | Added via `alter table` (lines 186–189) | Not present | Used (lines 6004, 15886, 30039) | Keep these 4 columns |
| `whatsapp_otps` | Retired | Not present | Not queried | Do not create |

> Also note: the old `20261212` migration changes `idx_customer_users_lower_email` and `idx_customer_users_google_sub` to `UNIQUE` partial indexes, while `schema.sql` keeps `idx_customer_users_unique_google_sub` as the unique index for `google_sub`. If you want DB-level uniqueness on non-empty `lower(email)` as well, verify no duplicate emails exist in your exported data before making it `UNIQUE`.

### 3.2 Changes Needed in `supabase/schema.sql` for Standard PostgreSQL
Copy `supabase/schema.sql` to a new file such as `db/schema.postgres.sql` and apply these changes:

1. **Keep unchanged**:
   - All 20 `CREATE TABLE IF NOT EXISTS public.*` statements (all column types like `jsonb`, `numeric(12,2)`, `timestamptz`, `date`, `check` constraints, and partial/expression indexes are 100% standard PostgreSQL).
   - `public.set_updated_at()` function and all 14 `BEFORE UPDATE` triggers.
   - `public.rebind_customer_account(...)` PL/pgSQL function (keep the `schema.sql` signature).
   - Product image backfill and idempotent seed `INSERT ... ON CONFLICT DO NOTHING` blocks.

2. **Remove all Supabase-specific roles & RLS blocks** (lines 558–655, 805–806, 1048–1049, 1086–1087):
   - Delete every `alter table ... enable row level security;`
   - Delete every `drop policy` / `create policy ... to anon, authenticated`
   - Delete every `grant ... to anon, authenticated, service_role`
   - Delete `alter default privileges ... to service_role`
   - Update `rebind_customer_account` privileges (lines 805–806):
     ```sql
     revoke all on function public.rebind_customer_account(text, text, text, text, text, text, boolean, text, text, text) from public;
     grant execute on function public.rebind_customer_account(text, text, text, text, text, text, boolean, text, text, text) to neydhal_app;
     ```

3. **Add least-privilege PostgreSQL grants for your app role** (run as `postgres` superuser):
   ```sql
   -- Create database and app user (use a strong generated password)
   CREATE ROLE neydhal_app WITH LOGIN PASSWORD 'CHANGE_ME_STRONG_PASSWORD';
   CREATE DATABASE neydhal OWNER postgres;

   \c neydhal
   -- After executing db/schema.postgres.sql:
   GRANT USAGE ON SCHEMA public TO neydhal_app;
   GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO neydhal_app;
   GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO neydhal_app;
   GRANT EXECUTE ON FUNCTION public.rebind_customer_account(text, text, text, text, text, text, boolean, text, text, text) TO neydhal_app;

   ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
     GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO neydhal_app;
   ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
     GRANT USAGE, SELECT ON SEQUENCES TO neydhal_app;
   ```
   *(If you keep `security definer` on `rebind_customer_account`, keep ownership on `postgres` and only grant `EXECUTE` to `neydhal_app` — or remove `security definer` since `neydhal_app` already has the required table grants.)*

4. **Confirm PostgreSQL version**: Use PostgreSQL **16 or 17** Community Edition (Ubuntu 24.04 ships PG 16 natively; PGDG apt repo offers PG 17). No Supabase extensions (`pgjwt`, `pg_net`, `vault`, `pgsodium`, `uuid-ossp`, `pgcrypto`) are required by `schema.sql`.

### 3.3 Migrating Existing Data from Supabase to Ubuntu PostgreSQL
From a machine with `pg_dump`/`psql` installed (or your Ubuntu server):

```bash
# 1. Export data ONLY from Supabase (use the Direct / Session connection string on port 5432)
pg_dump "$SUPABASE_DB_URL" \
  --schema=public \
  --data-only \
  --no-owner \
  --no-privileges \
  --disable-triggers \
  --file=neydhal_data.sql

# 2. Apply clean schema on Ubuntu PostgreSQL
psql "$LOCAL_ADMIN_DB_URL" -v ON_ERROR_STOP=1 -f db/schema.postgres.sql

# 3. Restore data (disable triggers during bulk load if needed, or run as postgres)
psql "$LOCAL_ADMIN_DB_URL" -v ON_ERROR_STOP=1 -f neydhal_data.sql

# 4. Run ANALYZE so the query planner has fresh statistics
psql "$LOCAL_ADMIN_DB_URL" -c "ANALYZE;"
```

Verify row counts on key tables (`products`, `product_images`, `orders`, `customer_users`, `admin_users`, `staff_users`, `store_settings`, `invoice_archives`, `manual_gst_invoices`) before cutting over.

> **Important**: `store_settings` contains `delivery_state_prices` and other `jsonb` fields, and `admin_users` / `staff_users` / `customer_users` contain your scrypt hashes and salts. Never overwrite them with seed data during import.

---

## 4. Backend Code Changes (Code-Wise)

### 4.1 Dependencies (`package.json`)
Install `pg` and its TypeScript types, and remove `@supabase/supabase-js` once the migration is complete:
```bash
npm install pg
npm install -D @types/pg
# After server.ts & frontend cleanup are complete:
npm uninstall @supabase/supabase-js
```

### 4.2 Recommended Architecture: Thin `pg` Adapter vs. Full Rewrite
Because `server.ts` has **313 `.from()` calls**, there are two ways to migrate:
- **Option A (Recommended for fast, safe cutover)**: Create `db/pgPool.ts` and `db/pgQueryAdapter.ts` exposing a small chainable subset of the Supabase query builder (`from`, `select`, `insert`, `upsert`, `update`, `delete`, `eq`, `neq`, `lte`, `like`, `ilike`, `in`, `or`, `filter`, `order`, `limit`, `range`, `single`, `maybeSingle`, `rpc`) that compiles strictly to **parameterized SQL (`$1, $2, ...`)** over `pg.Pool`. You swap `supabaseAdmin` -> `pgDb` with minimal risk of regression, then refactor hot paths (catalog search, orders, checkout) to raw SQL over time.
- **Option B (Clean long-term)**: Rewrite all 313 `.from()` call sites directly to parameterized `pool.query(...)` calls grouped into repository modules (`db/products.ts`, `db/orders.ts`, `db/customers.ts`, etc.). Higher initial effort and test surface.

### 4.3 `pg` Pool Initialization & Critical Type Parsers
Create `db/pgPool.ts`:

```ts
import { Pool, types } from 'pg';

// CRITICAL: PostgREST returns numeric/decimal as JS numbers (or predictable values)
// and `date` as 'YYYY-MM-DD' strings. Default `node-postgres` returns:
//   - NUMERIC (OID 1700) as string ("1250.50") -> breaks arithmetic unless coerced
//   - DATE    (OID 1082) as local Date object -> breaks string comparisons/JSON
types.setTypeParser(1700, (val) => (val === null ? null : parseFloat(val)));
types.setTypeParser(1082, (val) => val); // keep 'YYYY-MM-DD' string

const DATABASE_URL = (process.env.DATABASE_URL || '').trim();

export const pgPool: Pool | null = DATABASE_URL
  ? new Pool({
      connectionString: DATABASE_URL,
      max: Number(process.env.PG_POOL_MAX || 15),
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      // On same EC2 host connecting to 127.0.0.1, ssl is typically false.
      // For remote RDS/managed Postgres, set DATABASE_SSL=true.
      ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: true } : false,
    })
  : null;

export async function closePgPool(): Promise<void> {
  if (pgPool) await pgPool.end();
}
```
Hook `closePgPool()` into the existing `shutdown()` handler in `server.ts` alongside `httpServer.close()`.

### 4.4 Exact Error Code Mapping in `server.ts`
Replace PostgREST error checks with native PostgreSQL SQLSTATE codes:

| Current PostgREST Check (in `server.ts`) | Native PostgreSQL Code | Meaning |
| :--- | :--- | :--- |
| `PGRST205` / `'schema cache'` (5 hits) | `42P01` | Undefined table (`relation "..." does not exist`) |
| `PGRST204` / `'schema cache'` (2 hits) | `42703` | Undefined column |
| `PGRST202` (1 hit) | `42883` | Undefined function |
| `23505` (1 hit) | `23505` | Unique constraint violation (same code) |
| `22P02` (1 hit) | `22P02` | Invalid input syntax (same code) |
| `PGRST116` (if raised on `.single()`) | 0 rows returned | Return explicit not-found error |

### 4.5 Query Patterns to Watch Closely When Translating to SQL
1. **`.upsert(rows, { onConflict })` (28 call sites)**: Translate to parameterized:
   ```sql
   INSERT INTO public.<table> (<cols>) VALUES ($1, $2, ...)
   ON CONFLICT (<conflict_cols>) DO UPDATE SET <col> = EXCLUDED.<col>, ...
   RETURNING *
   ```
   *(Ensure `conflict_cols` matches the exact `UNIQUE` constraint/index in `schema.sql`, and never interpolate column/table names from untrusted input — validate against an allowlist.)*
2. **`.range(from, to)` (12 call sites)**: PostgREST ranges are inclusive on both ends, so `.range(0, 17)` is `LIMIT 18 OFFSET 0` (`LIMIT (to - from + 1) OFFSET from`).
3. **`.or(...)` (6 call sites in `server.ts`)** — convert carefully to parameterized `WHERE (...)`:
   - Line `15710`: dynamic `orFilters.join(',')`
   - Lines `19064` & `27235`: `title.ilike.%${search}%,sku.ilike.%${search}%,fabric.ilike.%${search}%,subcategory.ilike.%${search}%` -> `(title ILIKE $1 OR sku ILIKE $1 OR fabric ILIKE $1 OR subcategory ILIKE $1)` with `'%'+search+'%'`
   - Line `19070`: `offer_zone.eq.true,id.in.(${safeIds})` -> `(offer_zone = true OR id = ANY($1::text[]))`
   - Lines `19871` & `19882`: `payment_status.is.null,payment_status.neq.Paid,paid_at.is.null` -> `(payment_status IS NULL OR payment_status <> 'Paid' OR paid_at IS NULL)`
4. **`.rpc('rebind_customer_account', ...)` (lines 24899–24937)**: Replace with:
   ```ts
   const { rows } = await pgPool.query(
     `SELECT * FROM public.rebind_customer_account($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
     [
       googleSub, googleEmail, avatarUrl, whatsappNumber,
       fullName, upiNumber, useBothForCheckout, anchorRecord.id,
       customerRecoveryPinColsSupported ? recoveryPinHash : '',
       customerRecoveryPinColsSupported ? recoveryPinSalt : '',
     ]
   );
   ```
5. **`.select(cols, { count: 'exact' })`**: Issue a matching `SELECT COUNT(*)::int FROM ... WHERE ...` query alongside the paged `SELECT`.
6. **JSONB columns**: `node-postgres` serializes JS objects cleanly for `jsonb`, **except JS arrays** — always pass `JSON.stringify(arr)` for `jsonb` array columns (`sizes`, `images`, `color_variants`, `items`, `saved_addresses`, `bag_items`, `youtube_shorts`, `home_banners`, `timeline`, `activity_log`) because `pg` otherwise encodes JS arrays as PostgreSQL array literals (`{a,b}`).
7. **`.from('...').select()` return safety**: Remember `pg` returns `{ rows, rowCount }` — map to `{ data: rows, error: null }` (or `{ data: rows[0] ?? null, error: null }` for `.maybeSingle()`) if using Option A.
8. **`customServerFetch` / `sb_secret_` logic (lines 177–196)**: Delete completely.
9. **`/api/admin/supabase/schema.sql` route (line 27018)**: Either remove it or repoint it to `db/schema.postgres.sql` if you still want admins to view the schema.
10. **Cookies (`buildCookieAttributes`, line 2784)**: Currently sets `HttpOnly; Secure; SameSite=None` on HTTPS so cookies work inside cross-site preview iframes. On your own production domain behind HTTPS, change `SameSite=None` to **`SameSite=Lax`** for stronger CSRF protection.
11. **Persistent `.data/` directory**: `server.ts` writes fallback/state files under `.data/` (`session-secret`, `web-push.json`, `st-tracking-cache.json`, `home-banners.json`, `yt-thumbs/`). On Ubuntu, either:
    - Always provide explicit `SESSION_SECRET`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT` via `.env`, **and**
    - Keep `.data/` on the EBS volume with `chmod 700 .data` owned by the Node service user so restarts never lose generated files.

### 4.6 Server Build & Start Scripts (`package.json`)
Currently `package.json` has `"start": "node server.ts"` (which relies on Node 22+ TypeScript strip-types or `tsx`). For clean production execution under PM2 on Ubuntu, compile `server.ts` using `esbuild` (already installed in `devDependencies`):

```json
"scripts": {
  "dev": "tsx server.ts",
  "build": "vite build && npm run build:server",
  "build:server": "esbuild server.ts --bundle --platform=node --format=esm --packages=external --outfile=dist-server/server.mjs",
  "start": "NODE_ENV=production node dist-server/server.mjs",
  "lint": "tsc --noEmit"
}
```
*(Verify `npm run build` and `NODE_ENV=production node dist-server/server.mjs` locally; note that `dist-server/server.mjs` resolves `__dirname` relative to `dist-server/`, so check `path.resolve(__dirname, 'dist')` in `server.ts` line 34518 and adjust to `process.cwd()` or `../dist` when bundled into a subdirectory!)*

### 4.7 Vercel-Specific Files to Retire
Once live on AWS Ubuntu, these are no longer needed:
- `api/index.ts` (Vercel serverless wrapper)
- `vercel.json` (move its redirects/rewrites/cache headers into **Nginx** — see Section 8)
- `isVercel`, `VERCEL_URL`, `VERCEL_PROJECT_PRODUCTION_URL` checks in `server.ts` and `vite.config.ts` (rely on `APP_URL=https://www.neydhalclothing.in`).

---

## 5. Frontend Code Changes

1. **Remove dormant Supabase CDN & client fallbacks** from these 13 HTML files:
   - `admin.html`, `best-sellers.html`, `category.html`, `index.html`, `my-orders.html`, `new-arrivals.html`, `offer-zone.html`, `place-order.html`, `product.html`, `products.html`, `search.html`, `short.html`, `wishlist.html`
   - Remove `<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>` and the unused `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `state.supabaseClient`, and `if (state.isSupabaseActive && state.supabaseClient)` branches — all requests already go through `/api/*`.
2. **Clean up `admin.html`**:
   - Remove the `#supabase-settings` card (lines ~4967–5000) and its filter item (`data-settings-filter="supabase-settings"`).
   - Update the `invoice_archives` banner text (line ~4079) from "Supabase SQL Editor" to your PostgreSQL schema script.
3. **Keep or rename `supabaseConfigured` in lockstep**:
   - Currently checked in `index.html`, `new-arrivals.html`, `product.html`, `place-order.html`, `policies.html`, and `public/storefront-wishlist.js`.
   - **Lowest-risk cutover**: Keep returning `supabaseConfigured: Boolean(pgPool)` in JSON responses during initial launch, then rename to `dbConfigured` across server & frontend in a follow-up commit.
4. **Google Sheets export (`src/admin-google-sheets.ts`)**: Currently uses Firebase Auth (`firebase-applet-config.json`). Leave as-is if still needed, or migrate later to direct Google OAuth.

---

## 6. Cloudflare R2 Storage — What Changes

**Almost nothing changes.** Your Cloudflare R2 setup is already independent of Supabase:
- **Public bucket** (`R2_BUCKET_NAME` -> `R2_PUBLIC_BASE_URL`, e.g., `https://media.neydhalclothing.in`): product photos, category images, home banners, `catalog/bootstrap.json`.
- **Private bucket** (`R2_INVOICES_BUCKET_NAME`, default `neydhal-invoices`): tax invoices, credit notes, cumulative GST PDFs/CSVs.
- **Migration script**: `scripts/migrate-src-images-to-r2.mjs` only reads `R2_*` env vars.

**Double-check on Cloudflare when pointing DNS to your EC2 IP:**
- Add **A record** pointing `@` / `www` to your Elastic IP (proxy ON if using Cloudflare CDN, with SSL/TLS mode set to **Full (strict)**).
- Add a **Cloudflare Cache Rule / Bypass rule** ensuring these paths are **never** cached:
  - `/api/admin/*`
  - `/api/store/events` and `/api/admin/events` (SSE)
  - `/api/cron/*`
  - `/api/store/payments/*` (Razorpay webhooks & checkout)
  - `/api/auth/*` and `/auth/callback`
- Ensure R2 bucket CORS allows `https://www.neydhalclothing.in` (and remove old `.vercel.app` origins once retired).

---

## 7. Environment Variables Diff (`.env` on Ubuntu)

Store secrets in `/var/www/neydhal/.env` (never committed to git, `chmod 600 .env`).

| Variable | Action | Value / Notes |
| :--- | :---: | :--- |
| `SUPABASE_URL` | **Remove** | Replaced by `DATABASE_URL` |
| `SUPABASE_SERVICE_ROLE_KEY` | **Remove** | Replaced by `DATABASE_URL` |
| `VERCEL`, `VERCEL_URL`, `VERCEL_PROJECT_PRODUCTION_URL` | **Remove** | Replaced by `APP_URL` |
| `DATABASE_URL` | **Add** | `postgresql://neydhal_app:<PASS>@127.0.0.1:5432/neydhal` |
| `DATABASE_SSL` | **Add** | `false` for localhost PG on same EC2 (`true` for RDS) |
| `PG_POOL_MAX` | **Add** | Optional, e.g. `15` |
| `NODE_ENV` | **Add** | `production` |
| `PORT` | **Add** | `3000` (bind behind Nginx; don't expose 3000 publicly) |
| `APP_URL` | **Keep / Update** | `https://www.neydhalclothing.in` (no trailing slash) |
| `SESSION_SECRET` | **Keep** | Explicit 64-hex secret (do not rely on `.data/session-secret`) |
| `ADMIN_RESET_PASSCODE` | **Keep** | Required for emergency reset |
| `CRON_SECRET` | **Keep** | Used by `/api/cron/*` routes |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | **Keep** | Update authorized redirect URI if domain changes |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_INVOICES_BUCKET_NAME`, `R2_PUBLIC_BASE_URL` | **Keep** | Unchanged for Cloudflare R2 |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | **Keep** | Verify webhook URL points to `https://www.neydhalclothing.in/...` |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | **Keep** | Explicit keys prevent subscription invalidation |
| `GEMINI_API_KEY` | **Keep** | Optional, if used |

---

## 8. AWS Ubuntu Server Setup Checklist

### 8.1 Security & Firewall
- **AWS Security Group / UFW**: Open only `22` (restrict to your IP), `80`, and `443`. Keep `3000` (Node) and `5432` (PostgreSQL) **closed** to the internet.
- **PostgreSQL `postgresql.conf`**: `listen_addresses = 'localhost'` (already default on Ubuntu).
- **PostgreSQL `pg_hba.conf`**: Require `scram-sha-256` for `neydhal_app` on `127.0.0.1/32`.
- **Swap**: Add a 2 GB swapfile if using a smaller EC2 instance (`t3.small` / `t4g.small`) so `vite build` never hits OOM.

### 8.2 Process Manager (PM2)
Run the server on port 3000 (auto-restart on crash + start on reboot):
```bash
pm2 start dist-server/server.mjs --name neydhal-web --env production
pm2 save
pm2 startup systemd
```
> Keep PM2 in **single-instance (`fork`) mode** (not cluster mode) because `server.ts` maintains in-memory SSE client lists, bootstrap caches, and an in-process ST Courier background refresh timer (`setInterval` every 45 min).

### 8.3 Nginx Reverse Proxy (Tuned for This App)
Replace `vercel.json` redirects, rewrites, and cache headers inside `/etc/nginx/sites-available/neydhal`:

```nginx
server {
    listen 80;
    server_name neydhalclothing.in www.neydhalclothing.in;
    return 301 https://www.neydhalclothing.in$request_uri;
}

server {
    listen 443 ssl http2;
    server_name www.neydhalclothing.in;

    ssl_certificate     /etc/letsencrypt/live/www.neydhalclothing.in/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/www.neydhalclothing.in/privkey.pem;

    # Allow 5 MB R2 image uploads + base64 JSON overhead
    client_max_body_size 12m;

    # Redirect migrated from vercel.json
    location = /collection.html {
        return 301 /search.html;
    }

    # Rewrite migrated from vercel.json
    location = /account-deletion {
        proxy_pass http://127.0.0.1:3000/account-deletion.html;
        include proxy_params;
    }

    # CRITICAL: Disable buffering for SSE real-time streams
    location ~ ^/api/(store|admin)/events$ {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_buffering off;
        proxy_cache off;
        proxy_read_timeout 3600s;
    }

    # Default app & API proxy (trust proxy = 1 reads X-Forwarded-Proto/For)
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 60s;
    }
}
```
*(Because `server.ts` already runs Express static serving + SSR social meta injection for `index.html` and `product.html`, forwarding `/` to port 3000 keeps OpenGraph/Twitter tags and `robots.txt`/`sitemap.xml` working identically.)*

### 8.4 Scheduled Jobs (Ubuntu `crontab`)
You no longer need `cron-job.org` once hosted on Ubuntu:
- **ST Courier tracking refresh**: When running persistently (`!isVercel`), `server.ts` **already runs an in-process `setInterval` every 45 minutes** (`ST_TRACKING_CACHE_TTL_MS`). Do **not** also call `/api/cron/refresh-tracking` unless you disable the interval.
- **Daily account deletion purge** (`03:00 IST` = `21:30 UTC` previous day):
  ```cron
  30 21 * * * curl -fsS -H "Authorization: Bearer YOUR_CRON_SECRET" http://127.0.0.1:3000/api/cron/purge-deleted-accounts >/dev/null
  ```
- **Daily encrypted PostgreSQL backup** (example: dump locally, compress, upload to a private Cloudflare R2/S3 backup bucket, prune local copies older than 14 days):
  ```cron
  0 22 * * * pg_dump "postgresql://neydhal_app:PASS@127.0.0.1:5432/neydhal" | gzip > /var/backups/neydhal-$(date +\%F).sql.gz && find /var/backups -name "neydhal-*.sql.gz" -mtime +14 -delete
  ```
  *(Ship `/var/backups/*.sql.gz` off-box to a private R2/S3 bucket nightly so an EC2 disk failure never causes data loss.)*

---

## 9. Recommended Cutover & Verification Plan

### Step-by-Step Cutover
1. **Provision EC2 (Ubuntu 24.04)**, install PostgreSQL 16/17, Node.js 22 LTS, PM2, Nginx, Certbot.
2. **Create `db/schema.postgres.sql`** (per Section 3.2) and create the `neydhal` DB + `neydhal_app` role.
3. **Implement `db/pgPool.ts` + `db/pgQueryAdapter.ts`** (or full SQL queries) and update `server.ts` error codes, `buildCookieAttributes`, `package.json` server build, and `.env`.
4. **Dry-run data migration** from Supabase -> Ubuntu PostgreSQL and verify the full app against a staging subdomain (e.g., `staging.neydhalclothing.in`).
5. **Maintenance window**:
   - Briefly pause admin edits / checkout (5–15 min).
   - Take final `pg_dump --data-only` from Supabase -> truncate & restore into Ubuntu PostgreSQL -> run `ANALYZE`.
   - Confirm row counts match source 100%.
   - Flip DNS A record to EC2 Elastic IP (keep TTL low: 60–300s prior to cutover).
   - Update Google OAuth redirect URI and Razorpay webhook URL if the domain changed.
6. **Keep Supabase read-only for 7 days** as an instant rollback snapshot before cancelling/pausing it.

### Post-Migration Verification Checklist
- [ ] Homepage (`/`), category, banner, offer-zone, product detail SSR OpenGraph tags load cleanly with 200 OK.
- [ ] Images and banners load from Cloudflare R2 (`R2_PUBLIC_BASE_URL`).
- [ ] Customer Google OAuth login, logout, session persistence (`customer_sessions`), bag sync (`bag_items`), and wishlist work.
- [ ] Account rebinding flow (`rebind_customer_account` RPC) executes cleanly with no parameter mismatch.
- [ ] End-to-end Razorpay test/live checkout creates order, deducts stock, handles webhook, and updates `orders`.
- [ ] Tax Invoice / Credit Note PDF generation archives to private R2 (`neydhal-invoices`) and records row in `invoice_archives`.
- [ ] Manual GST invoice creation saves to `manual_gst_invoices` with `invoice_date` formatted as `YYYY-MM-DD`.
- [ ] Admin & staff logins work, SSE live notifications arrive without buffering, and Web Push fires.
- [ ] `/api/cron/purge-deleted-accounts` returns `200 { ok: true }` with `CRON_SECRET` and `401` without it.
- [ ] Automated nightly `pg_dump` backup created and restore-tested at least once.
