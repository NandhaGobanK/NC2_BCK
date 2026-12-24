# Scam Alert & Impersonation Reporting Page — Idea & Planning Notes

> **Status:** Deferred / Planned (not yet implemented)  
> **Documented on:** December 23, 2026  
> **Proposed public URL:** `https://www.neydhalclothing.in/scam-alert.html`  
> **Note:** This document captures product, legal, operational, and technical notes for future review. It is **not** formal legal advice—have a lawyer review the final wording before publishing any impersonator advisory list.

---

## 1. Background & Goal

Customers have increasingly encountered social media scammers impersonating **Neydhal Clothing** (fake Instagram/YouTube/Facebook/WhatsApp accounts offering fake discounts or collecting payments off-site).

**Original idea:** Add a page to educate customers, collect scam complaints, and publicly expose scammers to both customers and government authorities.

**Recommended direction:** Build a **Scam Alert & Private Report Impersonators** page that protects customers with verified official channels, links directly to official Indian government reporting portals, and collects complaints **privately** for admin review—rather than running an open, user-submitted public "wall of shame."

---

## 2. Legal Risks & Rules to Respect (India)

1. **Defamation Risk (BNS § 356 — formerly IPC § 499/500)**
   - Publicly naming an individual, phone number, or handle as a "scammer" or "fraudster" without legal verification can expose the business to civil or criminal defamation claims if a complaint is mistaken, malicious, or targets a hijacked/similarly named legitimate account.
2. **Data Privacy (DPDP Act, 2023)**
   - Publishing personal data (phone numbers, bank/UPI details, screenshots containing bystanders' names/addresses, or reporter details) without lawful basis or consent creates privacy and compliance exposure.
3. **Intermediary & Platform Liability (IT Act § 79 & IT Rules, 2021)**
   - Hosting unmoderated, user-submitted accusations shifts liability risk onto the site operator. Auto-publishing customer reports weakens safe-harbor protections and forces you to handle legal takedown notices.
4. **False Reports & Competitor Abuse**
   - Public complaint forms attract spam, fake reviews, or competitors attempting to tarnish real accounts or submit abusive/illegal content.

---

## 3. Practical Difficulties

- **Verification burden:** Admins must manually inspect screenshots, payment proofs, handle spellings, and timestamps before acting on any report.
- **Scammer churn:** Scammers abandon handles and phone numbers rapidly, so static "blocked lists" go stale quickly and can falsely reassure customers if a new handle is not listed yet.
- **Harassment / retaliation:** Publicly accusing active scammers can invite retaliatory spam, mass-reporting of your real social handles, or negative review bombing.
- **Maintenance & takedown handling:** You need a clear contact route and response workflow for anyone disputing an advisory entry or requesting removal of mistakenly submitted details.
- **Brand trust trade-off:** An overly alarming page can make first-time visitors hesitate; keeping the tone calm and focused on *how to verify official channels* builds more confidence.

---

## 4. Recommended Safe Design

When this feature is prioritized, structure `/scam-alert.html` around five safe sections:

1. **Verified Official Channels (Primary Focus)**
   - Dynamically hydrated from `GET /api/store/footer-info` so it always matches live store settings (`instagram`, `youtube`, `facebook`, `gmail`, `whatsapp`, official website domain `neydhalclothing.in`).
   - Include a plain reminder: *Neydhal Clothing only accepts orders and support through the verified channels listed here.*
2. **Safe Ordering & Payment Notice**
   - Clear checklist explaining how to spot impersonators (unofficial UPI IDs, DMs asking for OTP/PIN, urgent fake giveaways, misspelled handles, unofficial payment links).
3. **Official Government Reporting Channels**
   - Direct links and instructions so victims report straight to authorities:
     - **National Cyber Crime Helpline:** Call **`1930`** (for immediate financial fraud reporting)
     - **National Cyber Crime Reporting Portal:** `https://cybercrime.gov.in`
     - **Sanchar Saathi — Chakshu Portal:** `https://sancharsaathi.gov.in/sfc/` (report suspected fraud calls, SMS, or WhatsApp messages)
     - Advice to also report the handle directly inside Instagram / Facebook / YouTube / WhatsApp.
4. **Private Impersonation Report Form (Admin-Only — Never Auto-Published)**
   - Fields: suspected handle/URL/phone (optional), platform, date encountered, brief neutral description, optional reporter contact email/phone (for follow-up only), and consent checkbox acknowledging private review only.
   - Rate-limited, input-validated, and stored privately for admin review—never rendered on the public storefront automatically.
5. **Optional: Admin-Approved Neutral Handle Advisory**
   - Only if you choose to warn about widespread impersonators: list **only exact impersonating public handles/domains** with a strictly factual, non-accusatory disclaimer such as:
     > *"Not affiliated with Neydhal Clothing. Please verify our official links above before ordering or sending payments."*
   - **Never** publish personal phone numbers, bank/UPI IDs, photos/faces, Aadhaar/ID proofs, or legal labels like "criminal" / "thief" / "fraudster."

---

## 5. What to Avoid

- Do **not** auto-publish user-submitted complaints or screenshots.
- Do **not** publish accused individuals' personal phone numbers, addresses, photos, or payment account details.
- Do **not** include open public comments or voting on suspected scam reports.
- Do **not** promise law-enforcement action or guaranteed recovery on behalf of the store.

---

## 6. Planned Technical Implementation Outline (When Revisited)

1. **New Storefront Page (`scam-alert.html`)**
   - Match existing storefront header, typography, `#footer-social-links`, `nav#mobile-bottom-nav`, and `/storefront-wishlist.js`.
   - Register in `vite.config.ts` `build.rollupOptions.input` (and check `vercel.json` / `server.ts` routing).
   - Add a **Scam Alert / Report Impersonator** link to the footer Help navigation across all 16 storefront HTML pages.
2. **Backend & Storage (`server.ts` + Supabase)**
   - Create a private Supabase table (e.g., `scam_reports`) with RLS/service-role-only access (no public read access) and optional `impersonator_advisories` table for admin-approved neutral handles.
   - `POST /api/store/scam-reports` — public submit endpoint with strict validation, payload size limits, honeypot/rate limiting, and zero public echo of stored reports.
   - `GET /api/store/scam-advisories` — returns only admin-approved, active, neutral public handles (optional).
   - Protected admin routes (`requireAdmin`) to list, review, approve/reject, or delete reports and set retention expiry (auto-purge unactioned reports after e.g. 90–180 days).
3. **Admin Console (`admin.html`)**
   - Add a **Scam Reports** review tab (private queue with status: `new`, `reviewed`, `reported_to_platform`, `dismissed`) and optional toggle to publish/unpublish a neutral handle advisory.
4. **Operational Checklist Before Launch**
   - [ ] Update Privacy Policy if collecting reporter contact details or evidence uploads.
   - [ ] Define internal SLA for reviewing reports and removing outdated/disputed advisories.
   - [ ] Have legal counsel review disclaimer wording if the public handle advisory section is enabled.
