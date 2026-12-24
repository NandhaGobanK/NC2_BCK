# Neydhal Clothing — Complete Application & Technical Architecture Document

> **Audience:** IT / Engineering / Infrastructure Team  
> **Application Name:** Neydhal Clothing — Retail Sarees & Blouses  
> **Purpose:** End-to-end technical overview, architecture, workflows, data model, API inventory, security model, integrations, and deployment blueprint — ready for IT review and team presentation.

---

## 1. Executive Summary

**Neydhal Clothing** is a full-stack Indian ethnic retail e-commerce web application built for selling sarees and blouses with live per-size inventory, GST-compliant invoicing, online Razorpay payments, courier shipment tracking, dual PWAs (Customer Storefront & Admin Operations), and role-based Staff/Admin consoles.

### Key Technology Stack

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Frontend** | Multi-Page HTML (Vite 8 MPA) + Tailwind CSS v4 + Vanilla JS + React 19 Islands | Fast SEO-friendly storefront pages + interactive `ShipmentTracker` React component |
| **PWAs** | Web App Manifests + Service Workers (`sw.js`, `admin-alert-sw.js`) | Installable customer storefront & admin alert apps with Web Push |
| **Backend API** | Node.js + Express 4 (`server.ts`, TypeScript) | Single unified server serving API routes, SSR OpenGraph meta injection, SSE streams, and static assets |
| **Database** | PostgreSQL (currently Supabase; planned migration to self-hosted AWS Ubuntu PostgreSQL CE) | 20 relational/JSONB tables + atomic PL/pgSQL account-rebinding function |
| **Object Storage / CDN** | Cloudflare R2 (Public & Private Buckets, direct AWS SigV4) | Product images, banners, `catalog/bootstrap.json` cache, and private GST invoice PDF vault |
| **Payments** | Razorpay (Checkout + HMAC Signature Verification + Webhooks + Refunds) | Online payment capture, idempotent webhook reconciliation, full/partial refunds |
| **Authentication** | Google OAuth 2.0 Direct (JWKS verified) + `scrypt` Passwords + HMAC HttpOnly Cookies | Separate Customer, Staff, and Admin authentication flows with RBAC |
| **Documents** | PDFKit + QRCode + JSZip | Tax Invoices, Credit Notes, Manual GST Invoices (B2C/B2B/CN), Cumulative GST registers & ZIP packs |
| **Tracking** | ST Courier HTML Scraper (`cheerio`) + DB Cache | Automated tracking timeline updates every 45 minutes |
| **Notifications** | Server-Sent Events (SSE) + Web Push (`web-push` VAPID) + WhatsApp Cloud/Links | Real-time admin/customer updates and push alerts |

---

## 2. High-Level System Architecture

```mermaid
flowchart TB
    subgraph Clients["Client Layer (Browsers & Installed PWAs)"]
        C1["Customer Storefront PWA<br/>(22 MPA Pages, sw.js)"]
        C2["Admin Console PWA<br/>(admin.html, admin-alert-sw.js)"]
        C3["Staff Workspace<br/>(staff.html)"]
    end

    subgraph Edge["CDN & Edge Layer"]
        CF["Cloudflare CDN / DNS / WAF"]
        R2Pub["Cloudflare R2 — Public Bucket<br/>(Images, Banners, catalog/bootstrap.json)"]
        R2Priv["Cloudflare R2 — Private Bucket<br/>(neydhal-invoices: PDFs / CSVs)"]
    end

    subgraph App["Application Server (Express 4 — server.ts)"]
        SSR["HTML SSR Meta Injector<br/>(OpenGraph, Twitter, robots.txt, sitemap.xml)"]
        API["REST API Layer<br/>(Store, Customer, Staff, Admin, Cron, Webhooks)"]
        SSE["SSE Event Hub<br/>(/api/store/events, /api/admin/events)"]
        AUTH["Auth & RBAC Middleware<br/>(Google OAuth + scrypt + HMAC Cookies)"]
        PDF["Invoice & GST Engine<br/>(PDFKit, QRCode, HSN/SAC Tax Rules)"]
        CRON["Background Jobs<br/>(ST Courier 45m Refresh + Deletion Purge)"]
    end

    subgraph Data["Data Layer"]
        DB[("PostgreSQL<br/>(20 Tables + PL/pgSQL RPC)")]
        DISK[("Local .data/ Cache<br/>(Fallback files, YT thumbs)")]
    end

    subgraph External["External Services"]
        GOOG["Google OAuth 2.0 / JWKS"]
        RZP["Razorpay Payments & Webhooks"]
        STC["ST Courier Tracking Portal"]
        WA["WhatsApp Cloud API / Links"]
        PUSH["Browser Push Services (VAPID)"]
        POSTAL["India Post Pincode API"]
    end

    C1 & C2 & C3 --> CF
    CF --> SSR & API & SSE
    C1 -. "Static images & cached JSON" .-> R2Pub
    API --> AUTH --> DB
    API --> PDF --> R2Priv
    API --> R2Pub
    API --> DISK
    CRON --> STC
    CRON --> DB
    AUTH --> GOOG
    API --> RZP
    RZP -. "Webhook POST" .-> API
    API --> WA
    API --> PUSH
    API --> POSTAL
    SSE --> C1 & C2
```

---

## 3. User Roles & Access Model

| Role | Entry Pages | Auth Method | Capabilities |
| :--- | :--- | :--- | :--- |
| **Customer** | `index.html`, `product.html`, `place-order.html`, `my-account.html`, `my-orders.html`, etc. | Google OAuth 2.0 Direct (primary), optional Recovery PIN, session stored in `customer_sessions` | Browse catalog, wishlist, persistent shopping bag, Razorpay checkout, live order tracking, GST invoice downloads, product reviews, saved addresses, 15-day self-service account deletion |
| **Staff** | `staff-login.html`, `staff.html` | Username/password (`scrypt`) or linked Google account | Dedicated workspace scoped by configurable `staff_permissions` (view assigned orders, packing status, stock updates, courier tracking) |
| **Admin** | `admin-login.html`, `admin.html` | Username/password (`scrypt`) or linked Google account (+ emergency `ADMIN_RESET_PASSCODE`) | Full catalog/category/stock CRUD, home banners & YouTube Shorts, notices, couriers, GST rules, manual GST invoices, R2 vault & ZIP exports, order management & Razorpay refunds, staff/admin account RBAC, push broadcasts |

---

## 4. Frontend Application Inventory (Vite Multi-Page App)

All 22 HTML entry points are bundled via `vite.config.ts` (`rollupOptions.input`).

| Group | Pages | Purpose |
| :--- | :--- | :--- |
| **Storefront & Discovery** | `index.html`, `category.html`, `products.html`, `product.html`, `search.html`, `new-arrivals.html`, `best-sellers.html`, `offer-zone.html`, `banner.html`, `short.html` | Homepage with hero banners & YouTube Shorts, category browsing, live SKU/title/fabric search, product detail with color variants & reviews, flat-offer & banner showcase pages |
| **Shopping & Orders** | `wishlist.html`, `place-order.html`, `tax-invoice.html`, `my-orders.html` | Wishlist, checkout with GST calculation & Razorpay payment, printable GST tax invoice view, customer order history with delivery animation & live ST Courier tracking |
| **Customer Account & Legal** | `customer-login.html`, `my-account.html`, `policies.html`, `account-deletion.html` | Google OAuth sign-in, profile/addresses/recovery PIN management, store policies, self-service account deletion & restore window |
| **Operations Consoles** | `staff-login.html`, `staff.html`, `admin-login.html`, `admin.html` | Role-gated staff fulfillment workspace and full admin management console |

### Shared Client Modules (`public/`, `src/`, `components/`)
- `public/storefront-wishlist.js` — Shared storefront header/footer, bag, wishlist, notifications, and live sync helpers.
- `public/storefront-nav-drawer.js` — Mobile/desktop navigation drawer.
- `public/storefront-pwa.js` & `public/sw.js` — Customer PWA install prompt, caching, and Web Push handling.
- `public/admin-auth-gate.js` & `public/admin-alert-sw.js` — Admin session guard and real-time order alert service worker.
- `components/ShipmentTracker.tsx` & `src/mountShipmentTracker.tsx` — React 19 shipment timeline tracker island.
- `src/admin-google-sheets.ts` — Optional Google Sheets flat-inventory export (uses Firebase Auth + in-memory OAuth access token).

---

## 5. Database Architecture (20 PostgreSQL Tables)

```mermaid
erDiagram
    CATEGORIES {
        text id PK
        text type "saree | blouse"
        text name
        int sort_order
    }
    GST_CATEGORIES {
        text id PK
        text rule_type "fixed | threshold"
        text hsn_code
        numeric fixed_rate
        int threshold_amount
    }
    PRODUCTS {
        text id PK
        text sku UK
        text category
        text subcategory
        int price
        int discount_price
        int stock_quantity
        jsonb size_stock
        jsonb color_variants
        text gst_category_id FK
        bool offer_zone
    }
    PRODUCT_IMAGES {
        text id PK
        text product_id FK
        text image_url
        bool is_primary
    }
    PRODUCT_REVIEWS {
        text id PK
        text product_id FK
        text customer_id
        int rating
        bool verified_purchase
    }
    CUSTOMER_USERS {
        text id PK
        text whatsapp_number UK
        text email
        text google_sub UK
        jsonb saved_addresses
        jsonb bag_items
        int session_version
        timestamptz deletion_scheduled_for
    }
    CUSTOMER_SESSIONS {
        text id PK
        text customer_id FK
        text session_token_hash UK
        text refresh_token_hash
        timestamptz expires_at
    }
    ORDERS {
        text id PK
        text order_number UK
        text customer_id
        jsonb items
        numeric subtotal
        numeric total_gst
        text order_status
        text payment_status
        text razorpay_order_id
        jsonb dispatch_details
        text invoice_number
        text credit_note_number
    }
    INVOICE_ARCHIVES {
        text id PK
        text order_id
        text doc_type
        text r2_bucket
        text r2_key
        text financial_year
    }
    MANUAL_GST_INVOICES {
        text id PK
        text doc_type "b2c | b2b | credit_note"
        text invoice_number
        date invoice_date
        jsonb payload
    }
    SHIPMENT_TRACKING {
        text awb PK
        text courier
        text current_status
        bool is_delivered
        jsonb timeline
    }
    STORE_SETTINGS {
        text id PK "default"
        jsonb delivery_state_prices
        jsonb social_links
        jsonb youtube_shorts
        jsonb home_banners
        jsonb staff_permissions
    }

    PRODUCTS ||--o{ PRODUCT_IMAGES : "has gallery"
    PRODUCTS ||--o{ PRODUCT_REVIEWS : "receives"
    GST_CATEGORIES ||--o{ PRODUCTS : "taxes"
    CUSTOMER_USERS ||--o{ CUSTOMER_SESSIONS : "holds"
    CUSTOMER_USERS ||--o{ ORDERS : "places"
    ORDERS ||--o{ INVOICE_ARCHIVES : "archives PDF"
```

### Complete Table Catalog (All 20 Tables)

| Domain | Tables |
| :--- | :--- |
| **Catalog & Tax** | `categories`, `gst_categories`, `products`, `product_images`, `product_reviews` |
| **Orders & Finance** | `orders`, `invoice_archives`, `manual_gst_invoices`, `couriers`, `shipment_tracking` |
| **Identity & Sessions** | `customer_users`, `customer_sessions`, `staff_users`, `admin_users` |
| **Configuration** | `store_settings` (singleton `'default'` row), `notices` |
| **Notifications & Push** | `admin_notifications`, `admin_push_subscriptions`, `customer_notifications`, `customer_push_subscriptions` |

> **Database Function:** `public.rebind_customer_account(...)` executes an atomic PostgreSQL transaction with row-level `FOR UPDATE` locking to merge/rebind Google + mobile accounts, re-point historical orders and reviews, delete conflicting secondary accounts, wipe old credentials/sessions, and increment `session_version`.

---

## 6. Core Business & Technical Flowcharts

### 6.1 Authentication Flow (Customer Google OAuth + Staff/Admin)

```mermaid
sequenceDiagram
    actor User as Customer / Staff / Admin
    participant Browser as Browser / PWA
    participant Server as Express API (server.ts)
    participant Google as Google OAuth 2.0 + JWKS
    participant DB as PostgreSQL

    User->>Browser: Click "Sign in with Google"
    Browser->>Server: GET /api/{role}/auth/google/url
    Server-->>Browser: Google Auth URL + HttpOnly OAuth state cookie
    Browser->>Google: Redirect to Google Consent Screen
    Google-->>Server: GET /auth/callback?code=...&state=...
    Server->>Server: Timing-safe verify state cookie
    Server->>Google: Exchange code for tokens & verify ID token via JWKS
    Server->>DB: Lookup / create user (or trigger rebind_customer_account RPC)
    alt Customer account
        Server->>DB: Insert session hash into customer_sessions
    end
    Server-->>Browser: Redirect with HMAC-signed HttpOnly session cookie (or handoff exchange)
    Browser->>Server: Protected API call with cookie / Bearer token
    Server->>DB: Verify session + session_version + RBAC permissions
    Server-->>Browser: 200 OK (Authorized Data)
```

### 6.2 End-to-End Customer Checkout, Razorpay Payment & GST Invoice Flow

```mermaid
flowchart TD
    A["Customer adds Sarees/Blouses to Bag<br/>(Synced via PUT /api/customer/bag)"] --> B["Checkout Page (place-order.html)"]
    B --> C["Pincode Autofill<br/>(GET /api/store/postal/pincode/:pincode)"]
    C --> D["Server GST & Delivery Calc<br/>(POST /api/store/gst/calculate)<br/>CGST+SGST (Intra-state) or IGST (Inter-state)"]
    D --> E["Create Pending Order + Razorpay Order<br/>(POST /api/store/payments/razorpay/create-order)"]
    E --> F["Customer completes payment in Razorpay Modal"]
    F --> G{"Payment Outcome"}
    G -- "Closed / Failed" --> H["Cancel Pending Order<br/>(POST .../razorpay/cancel-pending)"]
    G -- "Client Callback" --> I["Verify Razorpay HMAC Signature<br/>(POST .../razorpay/verify)"]
    G -- "Async Backup" --> J["Razorpay Webhook<br/>(POST /api/webhooks/razorpay)<br/>HMAC Verified"]
    I --> K["Mark Order Paid, Deduct Stock,<br/>Assign Invoice Number"]
    J --> K
    K --> L["Generate GST Tax Invoice PDF<br/>(PDFKit + QR Code)"]
    L --> M["Archive PDF to Private R2<br/>(neydhal-invoices) + invoice_archives row"]
    K --> N["Notify Admin (SSE + Web Push)<br/>& Update Customer My Orders"]
```

### 6.3 Order Lifecycle & Fulfillment State Machine

```mermaid
stateDiagram-v2
    [*] --> New : Order created (pending payment)
    New --> Paid : Razorpay verified / webhook
    New --> Cancelled : Abandoned / cancelled
    Confirmed --> PaymentSent : Manual payment link sent
    PaymentSent --> Paid : Payment confirmed
    Paid --> ToBePacked : Assigned to Staff (to_be_packed = true)
    ToBePacked --> PackedReady : Packing complete (packed_ready = true)
    PackedReady --> Dispatched : Courier & AWB entered
    Dispatched --> Delivered : ST Courier tracker detects delivery
    Paid --> Refunded : Full Razorpay / manual refund + Credit Note
    Dispatched --> Refunded : Return refund + Credit Note
    Paid --> Cancelled : Order cancelled
    Cancelled --> [*]
    Refunded --> [*]
    Delivered --> [*]
```

### 6.4 Media Storage & Private Invoice Vault (Cloudflare R2)

```mermaid
flowchart LR
    subgraph Admin["Admin Console"]
        IMG["Upload Product / Banner Image<br/>(max 5 MB)"]
        INV["Generate Invoice / Credit Note /<br/>Cumulative GST Pack"]
    end

    subgraph Server["Express Backend (AWS SigV4 Signer)"]
        SIGN["Presign / Put / Get Helpers<br/>(Direct R2 REST, no Supabase Storage)"]
    end

    subgraph R2["Cloudflare R2"]
        PUB["Public Bucket (R2_BUCKET_NAME)<br/>• Product photos<br/>• Home banners & categories<br/>• catalog/bootstrap.json"]
        PRIV["Private Bucket (neydhal-invoices)<br/>• Tax Invoice PDFs<br/>• Credit Note PDFs<br/>• Monthly/FY GST CSV & PDF packs"]
    end

    IMG --> SIGN --> PUB
    PUB -->|"Served via custom domain<br/>(R2_PUBLIC_BASE_URL)"| Store["Customer Browsers & SEO"]
    INV --> SIGN --> PRIV
    PRIV -->|"Indexed in invoice_archives<br/>Served only via authenticated API"| Admin
```

### 6.5 Real-Time Updates, Tracking Refresh & Push Notifications

```mermaid
flowchart TD
    A["Admin updates Product / Stock / Banner / Notice"] --> B["Persist to PostgreSQL"]
    B --> C["Patch In-Memory Bootstrap Cache<br/>+ Refresh catalog/bootstrap.json on R2"]
    C --> D["Broadcast via SSE<br/>/api/store/events & /api/admin/events"]
    D --> E["Open Storefront & Admin Tabs Refresh Instantly"]
    B --> F["Write customer_notifications / admin_notifications"]
    F --> G["Send VAPID Web Push to Subscribed Devices"]

    subgraph Tracking["Automated ST Courier Refresh (Every 45 min)"]
        T1["Cron / in-process setInterval"] --> T2["Find Dispatched & Non-Delivered Orders"]
        T2 --> T3["Scrape ST Courier via lib/tracking/stcourier.ts"]
        T3 --> T4["Upsert shipment_tracking Cache"]
        T4 --> T5["Updated Timeline Shown in My Orders & ShipmentTracker"]
    end
```

---

## 7. API Surface Summary (`server.ts` — 120+ Endpoints)

| Domain | Base Path / Key Endpoints | Auth |
| :--- | :--- | :--- |
| **Public Storefront** | `GET /api/store/bootstrap`, `/version`, `/events` (SSE), `/products`, `/products/:idOrSku`, `/products/:idOrSku/image`, `/products/:idOrSku/reviews`, `POST .../reviews`, `/footer-info`, `/policies`, `/notifications`, `/youtube-thumb/:videoId`, `/postal/pincode/:pincode`, `/postal/search`, `/tracking/:awb` | Public |
| **Checkout & Invoices** | `POST /api/store/gst/calculate`, `/orders`, `/orders/lookup`, `GET /orders/track`, `GET /orders/:idOrNumber/invoice`, `POST /orders/invoice-pdf`, `GET /payments/razorpay/config`, `POST .../create-order`, `.../verify`, `.../cancel-pending` | Public / Signed Token / Customer |
| **Customer Account** | `GET /api/customer/auth/google/url`, `/status`, `POST /verify-id-token`, `/register`, `/logout`, `/rebind`, `/recover-with-pin`, `/verify-phone-owner-recovery`, `GET/PATCH /profile`, `GET/POST /recovery-pin`, `POST/PATCH/DELETE /addresses`, `GET/PUT/POST /bag`, `/orders`, `/order-notifications`, `POST /account/request-deletion` | Customer Session |
| **OAuth Callbacks** | `GET /auth/callback`, `/auth/callback/complete`, `POST /api/auth/exchange-handoff` | OAuth State Cookie |
| **Staff Workspace** | `GET /api/staff/auth/google/url`, `/status`, `POST /login`, `/logout`, `GET /workspace`, `PATCH /orders/:id`, `PATCH /products/:id/stock` | Staff Session + RBAC |
| **Admin Console** | `GET /api/admin/bootstrap`, `/version`, `/events` (SSE), `/console-session`, `GET/POST/PATCH/DELETE /products`, `/categories`, `/orders`, `/couriers`, `/gst-categories`, `/manual-invoices`, `/staffs`, `/accounts`, `PUT /notices`, `/settings`, `/staff-permissions`, `/admin-permissions`, `/reset-passcode`, `POST /orders/:id/razorpay-refund`, `/orders/:id/assign`, `/manual-invoices/pdf`, `/push/*`, `/r2/*` (`status`, `presign`, `upload`, `upload-binary`, `delete-unused`, `migrate-existing`) | Admin / Staff Console RBAC |
| **Webhooks** | `POST /api/webhooks/razorpay` (HMAC verified), `GET/POST /api/whatsapp/webhook` | Provider Signature |
| **Scheduled Cron** | `GET /api/cron/refresh-tracking`, `GET /api/cron/purge-deleted-accounts` | `Authorization: Bearer CRON_SECRET` |
| **SEO / Discovery** | `GET /robots.txt`, `GET /sitemap.xml`, SSR OpenGraph meta injection on `/` & `/product.html` | Public |

---

## 8. Security Architecture & Controls

| Control | Implementation |
| :--- | :--- |
| **Password Hashing** | `crypto.scryptSync` with per-user random salt and `crypto.timingSafeEqual` verification |
| **Session Security** | HMAC-signed `HttpOnly` cookies (`Secure; SameSite=None` in cross-site preview; recommended `SameSite=Lax` on dedicated production domain) + Bearer header support |
| **Session Revocation** | `customer_sessions` table + `session_version` integer bump on password/rebind/deletion |
| **OAuth Integrity** | Google ID token verified via Google JWKS (`https://www.googleapis.com/oauth2/v3/certs`), timing-safe state/nonce/challenge cookies |
| **Authorization (RBAC)** | Granular permission checks via `requireConsoleAccess(key, 'view' \| 'write')`, `requireAdmin`, `requireStaff`, `requireCustomer` |
| **Payment Integrity** | Razorpay order amount computed server-side from DB prices + GST rules; signatures & webhooks verified with HMAC |
| **Cron Protection** | Timing-safe comparison against `CRON_SECRET` Bearer token |
| **Data Privacy & Deletion** | Self-service account deletion with 15-day restore grace period (`deletion_scheduled_for`), automated purge via cron |
| **Private Document Vault** | Invoices & GST packs stored in a private R2 bucket and streamed only through authenticated endpoints |
| **Secrets Handling** | All keys strictly server-side in environment variables (never exposed to client bundles) |

---

## 9. Deployment Architecture (Target: AWS Ubuntu + PostgreSQL CE + Cloudflare R2)

```mermaid
flowchart LR
    Users["Customers / Staff / Admin"] -->|"HTTPS"| CF["Cloudflare DNS / CDN / WAF<br/>(SSL Full Strict)"]
    CF -->|"443 HTTPS"| NGINX["Nginx Reverse Proxy<br/>(EC2 Ubuntu 24.04)<br/>• SSE proxy_buffering off<br/>• client_max_body_size 12m"]
    NGINX -->|"127.0.0.1:3000"| PM2["PM2 (Single Fork)<br/>Node.js 22 LTS — dist-server/server.mjs"]
    PM2 -->|"127.0.0.1:5432<br/>(no public access)"| PG[("PostgreSQL 16/17 CE<br/>(role: neydhal_app)")]
    PM2 -->|"SigV4 HTTPS"| R2["Cloudflare R2<br/>(Public Media + Private Invoices)"]
    CRON["Ubuntu crontab"] -->|"Localhost + CRON_SECRET"| PM2
    CRON -->|"Nightly pg_dump"| BK["Off-Box Backup<br/>(Private R2 / S3 Bucket)"]
```

> For the step-by-step migration procedure, SQL cleanup, `pg` code adapter strategy, Nginx config, and cutover checklist, see **`/docs/AWS_UBUNTU_POSTGRESQL_MIGRATION_GUIDE.md`**.

---

## 10. Environment Variables Reference (Names Only)

| Category | Variables |
| :--- | :--- |
| **Core Runtime** | `APP_URL`, `PORT`, `NODE_ENV`, `SESSION_SECRET`, `ADMIN_RESET_PASSCODE`, `CRON_SECRET` |
| **Database** | *Current:* `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` · *Target AWS PG:* `DATABASE_URL`, `DATABASE_SSL`, `PG_POOL_MAX` |
| **Cloudflare R2** | `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_INVOICES_BUCKET_NAME`, `R2_PUBLIC_BASE_URL` |
| **Google OAuth** | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` |
| **Razorpay** | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` |
| **Web Push (VAPID)** | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` |
| **AI / Optional** | `GEMINI_API_KEY` |

---

## 11. Related Documentation in `/docs`

- `AWS_UBUNTU_POSTGRESQL_MIGRATION_GUIDE.md` — Detailed migration plan from Supabase + Vercel to AWS Ubuntu + PostgreSQL CE.
- `CLOUDFLARE_R2_CDN_GUIDE.md` — Cloudflare R2 bucket, custom domain, and CDN caching setup.
- `RAZORPAY_SETUP_GUIDE.md` — Razorpay keys and webhook setup.
- `CRON_JOB_SETUP_GUIDE.md` — Scheduled job configuration (tracking refresh & deletion purge).
- `SEO_OPTIMIZATION_GUIDE.md` — SSR meta tags, sitemap, and structured data details.
- `WHATSAPP_TEMPLATES_GUIDE.md` — Order status WhatsApp template definitions.
- `PRIVACY_POLICY.md`, `TERMS_AND_CONDITIONS.md`, `ACCOUNT_DELETION_POLICY.md` — Legal & compliance docs.
- `SCAM_ALERT_PAGE_IDEA.md` — Deferred/planned future feature notes (impersonation reporting page).
