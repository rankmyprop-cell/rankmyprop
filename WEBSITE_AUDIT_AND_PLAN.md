# RankMyProp – Complete Website Audit & Upgrade Plan

## 1. Reference Website Analysis
1. **Prop Firm Compare (`https://propfirm.compare/comparisons`)**:
   - Top rotating discount bar with firm logo, firm name, discount %, promo code pill, `+ N more exclusive deals`, and `See all deals →`.
   - URL-synced comparison state (`?f1=...`), green best-in-row highlighting, and shareable comparison links.
2. **Prop Firm Match – Announcements (`https://propfirmmatch.com/prop-firm-announcements`)**:
   - Sort (`Recent`) + Search controls, firm-linked cards with trust metrics, featured banner image, formatted announcement body, and CTA links.
3. **Prop Firm Match – Reviews (`https://propfirmmatch.com/prop-firm-reviews#table-scroll-target`)**:
   - `#table-scroll-target` jump anchor, 4 sub-ratings (`Trading conditions`, `Customer care`, `User friendliness`, `Payout process`), color-coded score legend (`Excellent`, `Average`, `Low`), and stage/verified filter pills.
4. **Prop Firm Match – Rules (`https://propfirmmatch.com/prop-firm-rules`)**:
   - Mode tabs (`Key rules`, `Rule Changes`, `EA's, Copy Trading & Platforms`), search, compact 3–4 bullet summary at top of each firm card, and expandable rule categories with inline promo code copy.

## 2. Existing RankMyProp Audit
- **Top Announcement Bar (`public/announcement-bar.js`, `public/announcement-bar.css`):** Currently static (`siteSettings/announcementBar` single text). Needs dynamic rotation from live `offers` + `firms` collections with expiration & delist filtering.
- **Offers & Deals (`public/admin-offers.html`, `public/offers-service.js`, `public/offers-page.js`):** Supports active/exclusive/sortOrder/SEO fields, but lacks `expiresAt` expiration date filtering and display; `firm-detail-view.js` needs a prominent `See All Deals` button.
- **Announcements (`public/announcements.html`, `public/admin-announcements.html`):** Currently lacks category filters, search, sorting, related firm linking, featured images, and publish/draft status.
- **Rules (`public/prop-rules.js`) & Reviews (`public/reviews-directory.js`, `public/reviews.html`):** Already have strong foundations (rule categories, mobile review cards); can be enhanced with inline quick summaries, `#table-scroll-target` anchor, and score legend.
- **Admin Dashboard (`public/admin-shell.js`, `public/dashboard-admin.html`):** Already RBAC-protected and categorized; keep permissions and existing CRUD intact.

## 3. Implementation Phases
1. **Rotating Promotional Discount Bar + Offer Expiration Dates** (`announcement-bar.js`, `announcement-bar.css`, `admin-announcements.html`, `admin-offers.html`, `offers-service.js`, `offers-page.js`).
2. **Firm Detail "See All Deals" CTA** (`firm-detail-view.js`).
3. **Announcements Page & Admin Upgrade** (`announcements.html`, `admin-announcements.html`).
4. **Reviews & Rules Polish** (`reviews.html`, `prop-rules.js`).
5. **Verification & Build** (`npm run build`, local route & browser checks, no GitHub push without approval).
