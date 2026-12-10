# Existing Admin & Support Modules Inventory

**Scope:** Every actual module discovered in `public/` and `api/` as of 2026-12-03. No hypothetical modules included.

---

## 1. Dashboard & Monitoring

| Module | File / Route | Available Actions | Data / APIs |
|---|---|---|---|
| **Admin Home** | `dashboard-admin.html` (`/dashboard-admin`) | View platform KPIs (Total Firms, Users, Reviews, Pending Reviews, Published Blogs, Pending Claims/Cashback), view Pending Alerts, view Recent Activity feed, Quick Actions | `GET /api/admin-stats`, Firestore (`firms`, `users`, `reviews`, `cashbackRequests`, `accountClaims`, `claims`, `claimRequests`, blog collections) |
| **Activity Log** | `admin-activity.html` (`/admin-activity`) | View 30d summary cards, filter Inactive Users (`7+`/`15+`/`30+`/`60+` days), filter Unified Activity Feed by type (`signup`, `login`, `purchase`, `discount`, `referral`, `payout`, `claim`) & date range | Firestore (`users`, `purchases`, `referralClaims`, `cashbackRequests`, `withdrawalRequests`, `accountClaims`, `claims`, `claimRequests`) |

---

## 2. Prop Firm Management

| Module | File / Route | Available Actions | Data / APIs |
|---|---|---|---|
| **Firm Detail CMS** | `admin-firm-details.html` (`/admin-firm-details`) | View firms, create new firm, edit firm identity/details/pricing/payout info/visibility toggles/rating overrides, upload logo/banner, manage Rules by Account Models, edit Team Review Profile JSON, send New Firm Push Alert, delete firm | Firestore (`firms`, `firmRatingStats`, `firmReviewProfiles`, `firmReviews`, `offers`), Cloudflare `GET/PUT /v1/collections/firms/{id}`, `POST /v1/admin/push/send` |
| **Best Prop Firms & Categories** | `admin-best-indian-prop-firms.html` (`/admin-best-indian-prop-firms`) | View category counts, filter by category (`CFD`, `Futures`, `Crypto`, `Indian`, `Prediction`, `Perps`), quick-create firm, assign categories & per-category rankings, toggle markets & publish state, delete firm | Firestore (`firms`), Cloudflare `GET/PUT/DELETE /v1/collections/firms/{id}` |
| **Offers Control** | `admin-offers.html` (`/admin-offers`) | View offers, create/edit/delete offers, inline New/Unlisted firm logo upload, seed 13 default offers, send Offer Push Alert | Firestore (`offers`, `firms`), Cloudinary, Cloudflare `POST /v1/admin/push/send` |
| **Filters Control** | `admin-filters.html` (`/admin-filters`) | View/edit Listed Props filters (countries, tags), Best Prop Firms filters (countries, tags), Sort Options | Firestore (`firmFilters/default`) |

---

## 3. Reviews & Moderation Management

| Module | File / Route | Available Actions | Data / APIs |
|---|---|---|---|
| **Reviews Hub** | `admin-reviews.html` (`/admin-reviews`) | View/filter reviews by firm & status, copy Public Review API URL, view review details & proofs, approve/reject/delete reviews (recomputes `firmRatingStats`), ban user email | Firestore (`reviews`, `users`, `bannedEmails`, `rewardActions`, `rewardLogs`, `firmRatingStats`, `firms`), Email notifier |
| **Moderation & Payouts** | `admin-moderation.html` (`/admin-moderation`) | Moderate Cashback Approvals & Payouts, Claim Verification, Review Moderation, Referral Claims, Ranko Coin Withdrawals, Ranko Purchase Credits, Withdrawal Requests (Approve, Pay, Reject, Delete, Ban user) | Firestore (`cashbackRequests`, `withdrawalRequests`, `accountClaims`, `claims`, `claimRequests`, `reviews`, `referralClaims`, `purchases`, `rewardActions`, `rewardLogs`, `bannedEmails`), `GET/PATCH /api/referral-withdrawals`, `GET/PATCH /api/referral-credits` |

---

## 4. User, Purchase & Support Management

| Module | File / Route | Available Actions | Data / APIs |
|---|---|---|---|
| **Client Access** | `admin-clients.html` (`/admin-clients`) | View users (up to 600), inspect Client Activity Snapshot, edit profile/dashboard overrides/referral & leaderboard overrides, ban/unban user | Firestore (`users`, `bannedEmails`, `cashbackRequests`, `reviews`, `accountClaims`, `purchases`, `bonusOffers`, `referralClaims`) |
| **Purchases & Bonuses** | `admin-purchases.html` (`/admin-purchases`) | View purchases (30/90/all days), set or clear Next Purchase Bonus override (`nextBonusCode`, discount %, cashback %, URL) | Firestore (`purchases`, `bonusOffers`) |
| **Support Access (CEO)** | `admin-support-access.html` (`/admin-support-access`) | Create support staff accounts, enable/disable accounts, change passwords, approve/reject Support Approval Queue submissions | `GET/POST/PATCH /api/support-accounts`, `GET/PATCH /api/support-approvals` |
| **Support Workspace (Staff)** | `support-dashboard.html` (`/support-dashboard`) | Staff login/refresh, view overview & PII-stripped collections, submit `firm_create` / `firm_update` / `brand_assets` / `offer` / `content` / `cms_update` proposals, moderate `reviews` / `supportTickets` / `reviewReports` / `claims` | `POST /api/support-login`, `GET/POST /api/support-session`, `GET /api/support-overview`, `GET /api/support-workspace`, `GET/POST /api/support-submissions`, `PATCH /api/support-actions` |

---

## 5. Content, Blog & Games Management

| Module | File / Route | Available Actions | Data / APIs |
|---|---|---|---|
| **Prop News CMS** | `admin-propnews.html` (`/admin-propnews`) | View/create/edit/publish/unpublish/activate/feature/delete Prop News posts, upload images, build article tables & FAQs, import legacy blogs, manage Watch Now videos + YouTube oEmbed fetch | Firestore (`propNewsPosts`, `propNewsVideos`, `pageFaqs`), Cloudinary, YouTube oEmbed |
| **Trading Guides CMS** | `admin-trading-guides.html` (`/admin-trading-guides`) | Create/edit/publish/unpublish/activate/feature/delete Trading Guides posts & Watch Now videos | Firestore (`tradingGuidesPosts`, `tradingGuidesVideos`, `pageFaqs`), Cloudinary |
| **Funding Strategies CMS** | `admin-funding-strategies.html` (`/admin-funding-strategies`) | Create/edit/publish/unpublish/activate/feature/delete Funding Strategies posts & Watch Now videos | Firestore (`fundingStrategiesPosts`, `fundingStrategiesVideos`, `pageFaqs`), Cloudinary |
| **Trading Psychology CMS** | `admin-trading-psychology.html` (`/admin-trading-psychology`) | Create/edit/publish/unpublish/activate/feature/delete Trading Psychology posts & Watch Now videos | Firestore (`tradingPsychologyPosts`, `tradingPsychologyVideos`, `pageFaqs`), Cloudinary |
| **Beginner Tutorials CMS** | `admin-beginner-tutorials.html` (`/admin-beginner-tutorials`) | Create/edit/publish/unpublish/activate/feature/delete Beginner Tutorials posts & Watch Now videos | Firestore (`beginnerTutorialsPosts`, `beginnerTutorialsVideos`, `pageFaqs`), Cloudinary |
| **Community Posts** | `admin-community.html` (`/admin-community`) | View/create/edit/delete community announcements | Firestore (`communityAnnouncements`) |
| **Giveaways CMS** | `admin-giveaways.html` (`/admin-giveaways`) | View/create/edit/set-active/delete giveaways, prizes, rules, progress items, winners | Firestore (`giveaways`, `pageCopy`) |
| **Upcoming Events** | `admin-events.html` (`/admin-events`) | View/create/edit/delete upcoming events | Firestore (`upcomingEvents`) |
| **Games & Live Quiz** | `admin-games.html` (`/admin-games`) | View game stats, create/go-live/stop/delete Quizzes, add/delete Question Bank items, configure Snake & Chess settings, approve/reject game reward claims | Firestore (`gameQuizzes`, `gameQuestions`, `gameClaims`, `gameSettings`) |

---

## 6. Website, SEO & Notifications Management

| Module | File / Route | Available Actions | Data / APIs |
|---|---|---|---|
| **Banner Manager** | `admin-blog-banner.html` (`/admin-blog-banner`) | View/upload/save/remove banners for `blog` (300x600), `earnings` (600x730), `quickLinks` (600x1100) | Firestore (`siteSettings/blogSidebarBanner`, `siteSettings/clientDashboardBanners`), Cloudinary |
| **Website Popup** | `admin-website-popup.html` (`/admin-website-popup`) | View/create/edit/duplicate/enable/disable/delete popup campaigns with `all`/`firm`/`paths` targeting & Cloudinary creatives | Firestore (`siteSettings/websitePopups`, `siteSettings/websitePopup`), Sitemaps, Cloudinary |
| **Announcement Hub** | `admin-announcements.html` (`/admin-announcements`) | Edit Top Website Bar settings, send Announcement Push Alert, create/edit/delete announcements | Firestore (`siteSettings/announcementBar`, `announcements`), Cloudflare Push |
| **Page Copy & SEO CMS** | `admin-content-cms.html` (`/admin-content-cms`) | View/create/edit/delete page headings, paragraphs, SEO titles/descriptions/keywords, contact settings; sitemap auto-sync; Copy/CSV/PDF export | Firestore (`pageHeadingsParagraphs`, `pageSeoContent`, `pageCopy`, `publicPageContent`, `publicCache`, `offers`) |
| **FAQ CMS** | `admin-faqs.html` (`/admin-faqs`) | View/create/edit/delete page-scoped & type-scoped FAQs | Firestore (`pageFaqs`, `firms`) |
| **Push Notifications** | `admin-push.html` (`/admin-push`) | Send web push notifications (`announcements`, `offers`, `firms`), view Recent Send Logs | Cloudflare `POST /v1/admin/push/send`, `GET /v1/admin/push/logs` |
| **Newsletter Subscribers** | `admin-newsletter.html` (`/admin-newsletter`) | View/search/sort newsletter subscribers, copy emails, export CSV/PDF | `GET /api/newsletter-subscribe` |
