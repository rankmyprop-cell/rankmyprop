# RankMyProp — RBAC Technical Implementation Plan

**Phase:** 1–5 Architecture & Security Blueprint (Awaiting Approval Before Code Edits)

---

## 1. Database Architecture (Firestore Server-Side Collections via `firebase-admin`)

All RBAC collections will live in **Firestore** and be accessed **exclusively server-side** via `firebase-admin` in `api/` and `server/index.ts` (and locked down in `firestore.rules` with `allow read, write: if false;` for clients so no staff member or user can read or tamper with roles, password hashes, sessions, lockouts, or audit logs directly).

### Collections Schema

1. **`rbacRoles/{roleId}`**
   - `id`: string (slug, e.g., `ticket-manager`, `firm-rep`)
   - `name`: string (unique display name)
   - `description`: string
   - `permissions`: string[] (e.g., `["dashboard.view", "tickets.view", "tickets.reply"]`)
   - `status`: `"active" | "inactive"`
   - `isSystem`: boolean (`true` for Super Admin — immutable)
   - `createdBy`: string (adminId)
   - `createdAt`, `updatedAt`: ISO timestamp / serverTimestamp

2. **`rbacAdmins/{adminId}`**
   - `id`: string (UUID)
   - `loginId`: string (unique, e.g., `rmp-staff-01` or generated `rmp_<short>`)
   - `email`: string (unique, lowercase)
   - `name`: string
   - `passwordHash`: string (`scrypt$<saltHex>$<derivedKeyHex>` — **never plaintext**, never returned in API responses)
   - `roleId`: string (references `rbacRoles/{roleId}`)
   - `customPermissions`: string[] | null (optional per-user permission overrides if customized)
   - `assignedFirmSlugs`: string[] (for **Firm-Specific Access Control**, e.g. `["fxify", "fundednext"]`)
   - `isSuperAdmin`: boolean (`false` for all created staff; `true` only for `rankmyprop@gmail.com`)
   - `status`: `"active" | "suspended" | "locked"`
   - `mustChangePassword`: boolean (`true` on creation / password reset with temp password)
   - `failedLoginAttempts`: number (resets to `0` on success; locks at `5`)
   - `lockedUntil`: string | null (ISO timestamp; temporary lockout + Super Admin manual unlock)
   - `lastLoginAt`, `lastLoginIp`: string | null
   - `sessionVersion`: number (incremented on "Logout all sessions", password reset, or suspension to invalidate all active cookies immediately)
   - `createdBy`, `createdAt`, `updatedAt`: metadata

3. **`rbacSessions/{sessionId}`**
   - `id`: string (random 32-byte hex token ID)
   - `adminId`: string
   - `tokenHash`: string (SHA-256 hash of cookie secret)
   - `sessionVersion`: number
   - `ip`, `userAgent`: string
   - `expiresAt`: string (ISO timestamp, e.g. 12h sliding/absolute)
   - `revoked`: boolean
   - `createdAt`: string

4. **`rbacAuditLogs/{logId}`** (Append-only via server; zero update/delete APIs)
   - `id`: string
   - `adminId`, `adminName`, `adminLoginId`: string
   - `action`: string (e.g., `auth.login.success`, `auth.login.failed`, `auth.lockout`, `rbac.role.create`, `rbac.admin.create`, `rbac.admin.unlock`, `firms.update`, `reviews.approve`, `tickets.reply`)
   - `module`: string
   - `targetResource`: string (e.g., `firm:fxify`, `role:ticket-manager`, `admin:rmp-04`)
   - `status`: `"success" | "failure" | "denied"`
   - `ip`, `userAgent`: string
   - `details`: object (sanitized summary)
   - `timestamp`: string (ISO) + `createdAtMs`: number

---

## 2. Authentication, Password & Session Security Design

- **Password Policy:** Minimum **12 characters**, at least 1 uppercase, 1 lowercase, 1 digit, and 1 special character (`!@#$%^&*...`). Enforced on account creation, password reset, and first-login password change.
- **Password Hashing:** Node's native `crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 })` with a 16-byte cryptographic random salt (`crypto.randomBytes(16)`) and `crypto.timingSafeEqual` verification. Zero native C++ dependency issues on Windows or Vercel.
- **Sessions & Cookies:**
  - `HttpOnly; Secure; SameSite=Lax; Path=/` cookie `rmp_admin_session` containing `<sessionId>.<secret>` signed/verified against `rbacSessions/{sessionId}` + `sessionVersion` check.
  - **CSRF Protection:** Double-submit / custom header `X-RMP-CSRF` matched against an `rmp_csrf` cookie (or `Origin`/`Referer` strict same-origin check) on all mutating `POST`/`PATCH`/`DELETE` requests.
- **Rate Limiting & Lockout:**
  - In-memory sliding window rate limiter per IP + loginId (`10 requests / 5 min`).
  - **5 consecutive failed login attempts** -> sets `status: "locked"`, `lockedUntil: now + 30 min`, logs `auth.lockout` security event, and alerts Super Admin on the dashboard Security Alerts panel.
  - Super Admin can click **Unlock Account** or **Reset Password** at any time (never permanently auto-disabled).
- **Super Admin Dual Compatibility:**
  - Existing Super Admin (`rankmyprop@gmail.com`) continues logging in via Firebase Auth seamlessly **and** is recognized as `isSuperAdmin: true` with `*` (all permissions) across all RBAC endpoints.
  - Other admins/staff log in via `/login` (or dedicated staff tab on `/admin-login` / `/login.html` using `loginId` or `email` + password -> `POST /api/rbac/auth/login`).
  - If `mustChangePassword === true`, staff are forced onto a "Set New Password" step before accessing any module.

---

## 3. Strict Multi-Layer Permission Enforcement

1. **Backend Middleware (`api/_lib/rbac.js`):**
   - `resolveRbacActor(req)`:
     - Checks `Authorization: Bearer <firebaseToken>` (for Super Admin `rankmyprop@gmail.com` -> returns `{ isSuperAdmin: true, permissions: ["*"] }`), OR
     - Checks `rmp_admin_session` cookie (for RBAC staff -> validates `rbacSessions`, `status === "active"`, `sessionVersion`, `!mustChangePassword`, loads role permissions + custom overrides).
     - **Deny-by-default:** Unauthenticated or inactive/locked/suspended -> `401` / `403`.
   - `requireSuperAdmin(req)` -> Only `isSuperAdmin === true` (protects `/api/rbac/roles`, `/api/rbac/admins`, `/api/rbac/audit`, `/api/support-accounts`).
   - `requirePermission(perm)` -> Denies (`403`) unless `actor.isSuperAdmin || actor.permissions.includes(perm)`.
   - `requireFirmScope(firmSlug)` -> For firm-scoped operations, verifies `actor.isSuperAdmin || actor.assignedFirmSlugs.length === 0 && actor.hasGlobalFirmPerm || actor.assignedFirmSlugs.includes(firmSlug)`. If a Firm A Manager tampers with the URL or API payload to target Firm B, backend returns `403 Forbidden` and logs `status: "denied"` to `rbacAuditLogs`.

2. **Server-Side Data Proxy for Staff (`/api/rbac/data` & Module Endpoints):**
   - Because staff members do **not** get Firebase `admin: true` tokens (which would bypass Firestore rules), staff pages call `/api/rbac/*` endpoints which run `requirePermission(...)` + `requireFirmScope(...)` on the server and execute reads/writes via `firebase-admin` + Cloudflare Admin API!
   - Super Admin (`rankmyprop@gmail.com`) continues working 100% as before, plus can also use all `/api/rbac/*` endpoints.

3. **Frontend Route & UI Guard (`public/admin-shell.js` & `public/admin-common.js`):**
   - `enforceAdmin(onAdmin, { requiredPermission })` checks `/api/rbac/auth/me` (or Firebase Super Admin), redirects unauthorized staff to `/dashboard-admin` (their role dashboard) or `/admin-login`, and filters the 9-category sidebar to show **only** modules the user is permitted to open.
   - Hides unauthorized action buttons (e.g., hides Delete if `*.delete` is unchecked).

---

## 4. New Admin Pages & Role-Specific Dashboard

1. **`public/admin-login.html`** — Clean staff login page (Login ID or Email + Password, forced temporary password change flow, lockout/error feedback).
2. **`public/admin-roles.html`** — **Custom Role Management** (Role list, search, assigned user count, status, Create/Edit Role modal with expandable module accordions, per-module `Select All` / `Deselect All`, permission checkboxes, and pre-save permission summary).
3. **`public/admin-staff.html`** — **Admin & Staff Management** (Create Admin wizard with auto-generated unique `loginId`, secure password generator, role selector, firm assignment multi-select for Firm Representatives, permission preview, one-time credential copy modal, plus table with Suspend/Activate, Unlock, Reset Password, Logout All Sessions, Edit Permissions, Delete).
4. **`public/admin-security-logs.html`** — **Activity Logs & Security Monitoring** (Filterable audit log table, failed login history, lockout alerts, Super Admin only).
5. **Dynamic Role Dashboard (`public/dashboard-admin.html`):**
   - **Super Admin:** Total Admins, Active/Suspended/Locked counts, Available Roles, Security Alerts (lockouts/denied attempts), Recent Admin Activities, plus platform KPIs.
   - **Firm Representative:** Assigned Firms cards, quick edit links for assigned firms only.
   - **Ticket / Moderation Manager:** Assigned/Open Tickets, Pending Reviews, Pending Claims.
   - **Blog / Content Manager:** Total Blogs, Drafts, Published Blogs.

---

## 5. `firestore.rules` Fix & Safe Migration

- Fix the operator precedence bug in `firestore.rules` lines 59–64 (parenthesize `(request.auth.token.admin == true || ...)` and remove overly broad wildcard access for non-admins).
- Add explicit `allow read, write: if false;` on `rbacRoles`, `rbacAdmins`, `rbacSessions`, `rbacAuditLogs` so all RBAC state is 100% server-controlled.
- Mount all `/api/rbac/*` endpoints in both `api/` (Vercel) and `server/index.ts` (Express) and register new admin routes in `dashboard-routes.ts`.
- Preserve `rankmyprop@gmail.com` as immutable Super Admin and keep existing `support-dashboard.html` / `support-*` APIs working.
