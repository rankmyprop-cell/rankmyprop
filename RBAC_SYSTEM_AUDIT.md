# RankMyProp — RBAC System & Security Audit

**Website:** https://www.rankmyprop.in  
**Audit Date:** 2026-12-03  
**Phase:** 1 (Read-only Analysis — Zero Source Code Modified)

---

## 1. Executive Summary

RankMyProp currently operates **two separate, disconnected administrative authentication planes** with coarse-grained authorization:

1. **CEO / Primary Admin Plane (`public/dashboard-admin.html` & `public/admin-*.html`):**
   - Authenticates via **Firebase Auth** (`public/login.html` / `public/dashboard-common.js`).
   - Authorization in `public/admin-common.js` (`enforceAdmin`) relies on a single hardcoded email (`ADMIN_EMAIL = "rankmyprop@gmail.com"`).
   - Backend Express/Vercel handlers (`api/_lib/clients.js`: `ceoIdentity`) verify the Firebase ID token and strictly check `email === CEO_ADMIN_EMAIL`.
   - Cloudflare Worker (`cloudflare/src/index.js`: `requireAdmin`) verifies the Firebase JWT via `jose` against Google JWKS and checks `payload.admin === true || payload.email === env.ADMIN_EMAIL`.
   - **Gap:** There is no multi-admin or role-based permission system for the 27 admin modules. Every admin page executes Firestore reads/writes directly from the browser using the client SDK.

2. **Support Staff Plane (`public/support-dashboard.html` & `api/support-*.js`):**
   - Authenticates via **Supabase Auth** (`api/support-login.js`, `api/support-session.js`), storing `{ accessToken, refreshToken, expiresAt }` in browser `sessionStorage["rmp_support_session"]`.
   - Accounts are stored in Supabase `support_profiles` (with `app_metadata.role = "support"`).
   - Every support staff member has the **same flat `"support"` role** — there are no granular module permissions, no firm-specific scoping, no failed-login lockout, and no custom role builder.
   - `api/support-actions.js` lets any active support staff directly update `reviews`, `supportTickets`, `reviewReports`, `accountClaims`, `claims`, and `claimRequests` without per-module or per-firm permission checks.

---

## 2. Authentication & Authorization Architecture

### Current Auth Flows
| Plane | Identity Provider | Session Storage / Transport | Backend Verifier |
|---|---|---|---|
| **Trader / User** | Firebase Auth (`login.html`) | Firebase SDK IndexedDB | `requireUser` (Cloudflare) / `firestore.rules` |
| **CEO / Super Admin** | Firebase Auth (`rankmyprop@gmail.com`) | Firebase ID Token (`Authorization: Bearer`) | `ceoIdentity` (`api/_lib/clients.js`), `requireAdmin` (`cloudflare/src/index.js`) |
| **Support Staff** | Supabase Auth (`support-dashboard.html`) | `sessionStorage["rmp_support_session"]` (`Authorization: Bearer`) | `supportIdentity` (`api/_lib/clients.js`) |
| **Cloudflare Web Session** | Firebase Token Exchange (`/v1/auth/exchange`) | `rmp_session` cookie (`HttpOnly; Secure; SameSite=Lax`, HS256 JWT) | `cloudflareIdentity` (`cloudflare/src/index.js`) |

---

## 3. Critical Security Risks & Gaps Identified

1. **`firestore.rules` Operator Precedence Vulnerability (CRITICAL):**
   - Lines 59–64 of `firestore.rules` contain:
     ```
     allow read, write: if request.auth != null && request.auth.token.admin == true || request.auth.token.team_review == true || request.auth.token.moderator == true;
     ```
   - Because `&&` binds tighter than `||`, any user with `team_review == true` or `moderator == true` bypasses `request.auth != null` and gains unrestricted read/write access to the entire Firestore database (`/{document=**}`).
   - Additionally, lines 53–56 and 67–70 grant `admin == true` full database access, making it unsafe to ever set `admin: true` on non-Super-Admin staff tokens if they use client-side Firestore.

2. **Client-Side Only Admin Guard on `admin-*.html`:**
   - All 27 `admin-*.html` pages load static HTML/JS and call `enforceAdmin()` in the browser. While `rankmyprop@gmail.com` is checked in `admin-common.js` and `firestore.rules`, adding custom staff accounts directly to Firebase Auth with `admin: true` would expose *all* Firestore collections unless staff operations go through permission-checked backend APIs!

3. **No Account Lockout, Brute-Force Protection, or Login History:**
   - `api/support-login.js` has no failed-attempt counter, no IP/account rate limiting, and no temporary lockout after 5 failed attempts.
   - Password minimum length in `api/support-accounts.js` is 10 characters with no complexity rules (uppercase, lowercase, number, special character) and no forced password change on first login.

4. **Session Storage Exposure for Support Staff:**
   - `support-dashboard.html` stores `{ accessToken, refreshToken }` in `sessionStorage`, making tokens readable by any script if XSS occurs, rather than using `HttpOnly; Secure; SameSite=Lax` cookies.

5. **No Firm-Specific Resource Authorization:**
   - Neither `admin-firm-details.html` / `admin-best-indian-prop-firms.html` nor `api/support-submissions.js` / `api/support-actions.js` supports scoping an admin/representative to specific firm slugs (e.g., Firm A Manager vs Firm B Manager).

6. **No Immutable RBAC Audit Trail for Admin Actions:**
   - Only `support_audit_logs` records support submission approvals; ordinary admin logins, failed logins, role changes, firm edits, review moderations, and deletions are not logged in a tamper-protected RBAC audit log.

7. **Express `server/index.ts` Missing Several `/api/*` Routes:**
   - `server/index.ts` mounts `support-*`, `youtube-latest`, `public-page-content`, `reviews`, `health`, and `firms`, while `admin-stats` and `newsletter-subscribe` exist in `api/` and are served on Vercel/Cloudflare. New RBAC `/api/rbac/*` endpoints must be mounted in **both** `api/` (for Vercel) and `server/index.ts` (for Express/local dev) so they work in every environment.

---

## 4. Database & API Dependencies Summary

- **Firestore (via `firebase-admin` & Web SDK):** `users`, `firms`, `firmRatingStats`, `firmReviewProfiles`, `firmReviews`, `firmFilters`, `offers`, `reviews`, `reviewReports`, `supportTickets`, `accountClaims`, `claims`, `claimRequests`, `cashbackRequests`, `withdrawalRequests`, `referralClaims`, `purchases`, `bonusOffers`, `rewardActions`, `rewardLogs`, `bannedEmails`, `announcements`, `communityAnnouncements`, `giveaways`, `upcomingEvents`, `propNewsPosts`, `propNewsVideos`, `tradingGuidesPosts`, `tradingGuidesVideos`, `fundingStrategiesPosts`, `fundingStrategiesVideos`, `tradingPsychologyPosts`, `tradingPsychologyVideos`, `beginnerTutorialsPosts`, `beginnerTutorialsVideos`, `siteSettings`, `pageHeadingsParagraphs`, `pageSeoContent`, `pageCopy`, `publicPageContent`, `pageFaqs`, `newsletter`, `gameQuizzes`, `gameQuestions`, `gameClaims`, `gameSettings`, `supportSubmissions`.
- **Supabase:** `support_profiles`, `support_submissions`, `support_audit_logs`, plus Edge Function `rmp-email-notifier`.
- **Cloudflare D1 (`rankmyprop-api`):** `auth_users`, `push_subscriptions`, `push_send_logs`, collections mirror (`firms`, etc.), `referral_*`.

---

## 5. Key Architectural Conclusion

To enforce **true deny-by-default RBAC** without breaking `rankmyprop@gmail.com` or existing public/user flows:
- **Super Admin (`rankmyprop@gmail.com`)** keeps full Firebase + backend authority and can never be downgraded or deleted.
- **Staff / Sub-Admin / Firm Representative accounts** authenticate via a dedicated, hardened **server-side RBAC auth system** (`HttpOnly` + `Secure` + `SameSite=Lax` signed session cookies, `scrypt` password hashing, 5-attempt lockout, forced first-login password change, CSRF protection) and perform **all reads/writes through permission-enforced `/api/rbac/*` and `/api/support-*` endpoints** (via `firebase-admin` / Cloudflare Admin API), NEVER receiving `admin: true` client-side Firestore bypass tokens!
