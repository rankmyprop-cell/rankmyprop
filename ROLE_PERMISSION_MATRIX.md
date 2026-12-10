# RankMyProp — Dynamic Permission Catalog & Role Matrix

This permission catalog is generated **directly from the actual modules and actions discovered in the RankMyProp codebase**. New modules can register additional `{ moduleKey, permissions[] }` entries in the centralized catalog (`api/_lib/rbac-catalog.js`) without rewriting the RBAC engine.

---

## 1. Granular Permission Checklist (Derived from Existing Modules)

### 1. Dashboard & Monitoring (`dashboard`)
- `dashboard.view` — View Admin Overview & KPI metrics
- `activity.view` — View Activity Log & Inactive Users report

### 2. Prop Firm Management (`firms`)
- `firms.view` — View prop firms list & details
- `firms.create` — Create new prop firms
- `firms.edit` — Edit firm profile, pricing, payout info, and visibility toggles
- `firms.rules.manage` — Edit Rules by Account Models & Evaluation Programs
- `firms.categories.manage` — Assign Best Prop Firm categories & rankings (`CFD`, `Futures`, `Crypto`, `Indian`, `Prediction`, `Perps`)
- `firms.ratings.override` — Manage manual rating overrides & Team Review Profile JSON
- `firms.delete` — Delete prop firms
- `offers.view` — View prop firm discount offers
- `offers.manage` — Create, edit, and seed discount offers
- `offers.delete` — Delete discount offers
- `filters.manage` — Edit Listed & Best Prop Firm country/tag/sort filters

### 3. Reviews & Moderation (`reviews`)
- `reviews.view` — View submitted reviews & proof attachments
- `reviews.approve` — Approve reviews (triggers rating stats & cashpoints)
- `reviews.reject` — Reject reviews
- `reviews.delete` — Delete reviews
- `moderation.cashback` — Approve, pay, reject, or delete cashback & withdrawal requests
- `moderation.claims` — Approve, reject, or delete account/purchase claims
- `moderation.referrals` — Approve/reject referral claims, Ranko coin withdrawals & purchase credits

### 4. Support Tickets & Submissions (`tickets`)
- `tickets.view` — View support tickets (`supportTickets`) and support workspace
- `tickets.reply` — Reply to / update ticket status
- `tickets.assign` — Assign tickets to staff
- `tickets.close` — Close or reopen tickets
- `tickets.delete` — Delete tickets
- `support.submissions.create` — Submit firm/content proposals for Super Admin approval

### 5. User & Purchase Management (`users`)
- `users.view` — View client list, profiles & activity snapshots
- `users.edit` — Edit client profiles, dashboard overrides & leaderboard overrides
- `users.suspend` — Ban or unban client accounts
- `purchases.view` — View user purchases
- `purchases.bonus.manage` — Set or clear Next Purchase Bonus overrides

### 6. Blog & Content Management (`content`)
- `blogs.view` — View blog posts & Watch Now videos (Prop News, Guides, Strategies, Psychology, Tutorials)
- `blogs.create` — Create new blog posts & videos
- `blogs.edit` — Edit existing blog posts, tables & videos
- `blogs.publish` — Publish, unpublish, activate, or feature blog posts
- `blogs.delete` — Delete blog posts & videos
- `community.manage` — Create, edit, and delete Community Posts
- `giveaways.manage` — Create, edit, activate, and delete Giveaways & winners
- `events.manage` — Create, edit, and delete Upcoming Events
- `games.manage` — Manage Quizzes, Question Bank, Snake/Chess settings & reward claims

### 7. Website Management (`website`)
- `website.banners.manage` — Upload, save, and remove blog & dashboard banners
- `website.popups.manage` — Create, edit, enable/disable, and delete Website Popup campaigns
- `website.announcements.manage` — Edit Top Website Bar & Announcement Hub posts

### 8. SEO Management (`seo`)
- `seo.view` — View Page Copy & SEO CMS entries
- `seo.edit` — Edit page headings, paragraphs, meta titles, meta descriptions & keywords
- `seo.delete` — Delete Page Copy / SEO entries
- `faqs.manage` — Create, edit, and delete Page & Firm FAQs

### 9. Notifications & Emails (`notifications`)
- `push.view` — View push notification send logs
- `push.send` — Send web push notifications (`announcements`, `offers`, `firms`)
- `newsletter.view` — View & search newsletter subscribers
- `newsletter.export` — Copy or export subscriber emails (CSV/PDF)

### 10. Super Admin & Security (`rbac` — **Super Admin Exclusive by Default**)
- `rbac.roles.manage` — Create, edit, and delete custom roles
- `rbac.admins.manage` — Create admin/staff accounts, assign roles/firms, suspend/activate, reset passwords, unlock accounts, delete staff
- `rbac.audit.view` — View administrative activity logs, login history & security alerts
- `support.accounts.manage` — Legacy Support Access account & approval queue management

---

## 2. Default Role Matrix

| Permission Group | Super Admin | Firm Representative | Reviews & Moderation Mgr | Content & Blog Mgr | Support Ticket Mgr | Website & Marketing Mgr | SEO Mgr |
|---|---|---|---|---|---|---|---|
| `dashboard.view` | All | Firm-scoped | Reviews/Claims | Blogs | Tickets | Popups/Banners | SEO |
| `firms.view / edit / rules` | All Firms | **Assigned Firms Only** | — | — | — | — | — |
| `firms.create / delete` | Yes | No | No | No | No | No | No |
| `firms.categories / offers` | Yes | No (or if granted) | No | No | No | Offers only | No |
| `reviews.*` | Yes | Assigned Firm View | Yes | No | View | No | No |
| `moderation.*` | Yes | No | Yes | No | Claims View | No | No |
| `tickets.*` | Yes | No | No | No | Yes (no delete) | No | No |
| `users.* / purchases.*` | Yes | No | No | No | View only | No | No |
| `blogs.* / community / giveaways / events / games` | Yes | No | No | Yes | No | No | No |
| `website.*` | Yes | No | No | No | No | Yes | No |
| `seo.* / faqs.manage` | Yes | No | No | No | No | No | Yes |
| `push.* / newsletter.*` | Yes | No | No | No | No | Yes | No |
| `rbac.* / support.accounts.manage` | **Yes (Exclusive)** | **Denied** | **Denied** | **Denied** | **Denied** | **Denied** | **Denied** |

> **Deny-by-Default Rule:** Any permission not explicitly checked on a role/account is denied at both the UI layer and the backend API middleware layer. Super Admin (`rankmyprop@gmail.com` / `isSuperAdmin: true`) always retains 100% access and cannot be downgraded or deleted.
