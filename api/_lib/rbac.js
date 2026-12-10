"use strict";

const crypto = require("node:crypto");
const { ceoIdentity, firestore } = require("./clients");
const { HttpError, bearer } = require("./http");
const { ALL_PERMISSION_KEYS, DEFAULT_ROLES, sanitizePermissions } = require("./rbac-catalog");

const COLS = {
  ROLES: "rbacRoles",
  ADMINS: "rbacAdmins",
  SESSIONS: "rbacSessions",
  AUDIT: "rbacAuditLogs"
};

const SESSION_COOKIE = "rmp_admin_session";
const CSRF_COOKIE = "rmp_csrf";
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MS = 30 * 60 * 1000; // 30 minutes

const rateBuckets = new Map();

function checkRateLimit(key, max = 12, windowMs = 5 * 60 * 1000) {
  const now = Date.now();
  const entry = rateBuckets.get(key);
  if (!entry || entry.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }
  entry.count += 1;
  if (entry.count > max) {
    throw new HttpError(429, "Too many requests. Please wait a few minutes and try again.", "rate_limited");
  }
}

function getClientIp(req) {
  const xff = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  return xff || String(req.socket?.remoteAddress || "unknown");
}

function parseCookies(req) {
  const raw = String(req.headers.cookie || "");
  const out = {};
  raw.split(";").forEach((part) => {
    const idx = part.indexOf("=");
    if (idx <= 0) return;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  });
  return out;
}

function isSecureRequest(req) {
  const proto = String(req.headers["x-forwarded-proto"] || "").toLowerCase();
  const host = String(req.headers.host || "").toLowerCase();
  if (proto === "https") return true;
  if (host.startsWith("localhost") || host.startsWith("127.0.0.1")) return false;
  return true;
}

function buildCookie(name, value, maxAgeSec, httpOnly, secure) {
  const parts = [`${name}=${encodeURIComponent(value)}`, "Path=/", "SameSite=Lax", `Max-Age=${maxAgeSec}`];
  if (httpOnly) parts.push("HttpOnly");
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

function setSessionCookies(req, res, sessionCookieVal, csrfToken, maxAgeMs = SESSION_TTL_MS) {
  const secure = isSecureRequest(req);
  const maxAgeSec = Math.max(60, Math.floor(maxAgeMs / 1000));
  res.setHeader("Set-Cookie", [
    buildCookie(SESSION_COOKIE, sessionCookieVal, maxAgeSec, true, secure),
    buildCookie(CSRF_COOKIE, csrfToken, maxAgeSec, false, secure)
  ]);
}

function clearSessionCookies(req, res) {
  const secure = isSecureRequest(req);
  res.setHeader("Set-Cookie", [
    buildCookie(SESSION_COOKIE, "", 0, true, secure),
    buildCookie(CSRF_COOKIE, "", 0, false, secure)
  ]);
}

function verifyCsrf(req) {
  const method = String(req.method || "GET").toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return;
  // Firebase Bearer requests don't rely on ambient cookies
  if (String(req.headers.authorization || "").toLowerCase().startsWith("bearer ")) return;
  const cookies = parseCookies(req);
  const headerToken = String(req.headers["x-rmp-csrf"] || "").trim();
  const cookieToken = String(cookies[CSRF_COOKIE] || "").trim();
  if (!cookieToken || !headerToken || cookieToken !== headerToken) {
    throw new HttpError(403, "Invalid CSRF token. Refresh the page and try again.", "csrf_invalid");
  }
}

function validatePasswordStrength(password = "") {
  const pw = String(password || "");
  if (pw.length < 12) return "Password must be at least 12 characters long.";
  if (!/[A-Z]/.test(pw)) return "Password must include at least one uppercase letter.";
  if (!/[a-z]/.test(pw)) return "Password must include at least one lowercase letter.";
  if (!/[0-9]/.test(pw)) return "Password must include at least one number.";
  if (!/[^A-Za-z0-9]/.test(pw)) return "Password must include at least one special character.";
  return "";
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(String(password), salt, 64, { N: 16384, r: 8, p: 1 }).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

function verifyPassword(password, storedHash = "") {
  const parts = String(storedHash || "").split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(String(password), salt, 64, { N: 16384, r: 8, p: 1 });
  const expected = Buffer.from(expectedHex, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function generateSecurePassword(length = 16) {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnopqrstuvwxyz";
  const nums = "23456789";
  const specs = "!@#$%^&*-_+=";
  const all = upper + lower + nums + specs;
  const pick = (chars) => chars[crypto.randomInt(0, chars.length)];
  const chars = [pick(upper), pick(lower), pick(nums), pick(specs)];
  while (chars.length < length) chars.push(pick(all));
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

function slugify(text = "") {
  return String(text || "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

function sha256(value = "") {
  return crypto.createHash("sha256").update(String(value)).digest("hex");
}

async function ensureDefaultRoles(db) {
  const snap = await db.collection(COLS.ROLES).limit(1).get();
  if (!snap.empty) return;
  const now = new Date().toISOString();
  const batch = db.batch();
  DEFAULT_ROLES.forEach((role) => {
    batch.set(db.collection(COLS.ROLES).doc(role.id), {
      ...role,
      createdBy: "system",
      createdAt: now,
      updatedAt: now
    });
  });
  await batch.commit();
}

async function logRbacAudit(db, entry = {}) {
  try {
    const now = new Date();
    const id = `log_${now.getTime()}_${crypto.randomBytes(4).toString("hex")}`;
    await db.collection(COLS.AUDIT).doc(id).set({
      id,
      adminId: String(entry.adminId || "anonymous"),
      adminName: String(entry.adminName || "Unknown"),
      adminLoginId: String(entry.adminLoginId || ""),
      action: String(entry.action || "unknown"),
      module: String(entry.module || "rbac"),
      targetResource: String(entry.targetResource || ""),
      status: String(entry.status || "success"),
      ip: String(entry.ip || ""),
      userAgent: String(entry.userAgent || "").slice(0, 240),
      details: entry.details && typeof entry.details === "object" ? entry.details : {},
      timestamp: now.toISOString(),
      createdAtMs: now.getTime()
    });
  } catch (_) {
    // Audit logging must not crash non-audit flows if DB is temporarily degraded
  }
}

async function createRbacSession(db, req, res, adminDoc) {
  const sessionId = crypto.randomBytes(20).toString("hex");
  const secret = crypto.randomBytes(32).toString("hex");
  const csrfToken = crypto.randomBytes(24).toString("hex");
  const nowMs = Date.now();
  const expiresAt = new Date(nowMs + SESSION_TTL_MS).toISOString();

  await db.collection(COLS.SESSIONS).doc(sessionId).set({
    id: sessionId,
    adminId: adminDoc.id,
    tokenHash: sha256(secret),
    sessionVersion: Number(adminDoc.sessionVersion || 1),
    ip: getClientIp(req),
    userAgent: String(req.headers["user-agent"] || "").slice(0, 240),
    expiresAt,
    revoked: false,
    createdAt: new Date(nowMs).toISOString()
  });

  setSessionCookies(req, res, `${sessionId}.${secret}`, csrfToken, SESSION_TTL_MS);
  return { sessionId, csrfToken, expiresAt };
}

async function resolveRbacActor(req, opts = {}) {
  const authHeader = String(req.headers.authorization || "");
  if (authHeader.toLowerCase().startsWith("bearer ")) {
    try {
      const ceo = await ceoIdentity(req);
      return {
        authType: "firebase_ceo",
        id: ceo.uid,
        loginId: "super-admin",
        email: ceo.email,
        name: ceo.name || "Super Admin",
        roleId: "super-admin",
        roleName: "Super Admin",
        isSuperAdmin: true,
        permissions: ["*"],
        assignedFirmSlugs: [],
        mustChangePassword: false
      };
    } catch (err) {
      // Fall through only if no cookie; if Bearer was explicitly provided and invalid, reject
      if (!parseCookies(req)[SESSION_COOKIE]) throw err;
    }
  }

  const cookies = parseCookies(req);
  const rawSession = String(cookies[SESSION_COOKIE] || "").trim();
  if (!rawSession || !rawSession.includes(".")) {
    throw new HttpError(401, "Admin authentication is required.", "unauthenticated");
  }

  const [sessionId, secret] = rawSession.split(".");
  if (!sessionId || !secret) {
    throw new HttpError(401, "Invalid admin session.", "invalid_session");
  }

  const db = firestore();
  const sessionSnap = await db.collection(COLS.SESSIONS).doc(sessionId).get();
  if (!sessionSnap.exists) {
    throw new HttpError(401, "Session expired or invalid.", "invalid_session");
  }
  const session = sessionSnap.data() || {};
  if (session.revoked || Date.parse(session.expiresAt || "") <= Date.now()) {
    throw new HttpError(401, "Session expired. Please sign in again.", "session_expired");
  }

  const providedHash = Buffer.from(sha256(secret), "hex");
  const expectedHash = Buffer.from(String(session.tokenHash || ""), "hex");
  if (providedHash.length !== expectedHash.length || !crypto.timingSafeEqual(providedHash, expectedHash)) {
    throw new HttpError(401, "Invalid session signature.", "invalid_session");
  }

  const adminSnap = await db.collection(COLS.ADMINS).doc(session.adminId).get();
  if (!adminSnap.exists) {
    throw new HttpError(401, "Admin account no longer exists.", "account_not_found");
  }
  const admin = adminSnap.data() || {};
  if (Number(admin.sessionVersion || 1) !== Number(session.sessionVersion || 1)) {
    throw new HttpError(401, "Session was invalidated. Please sign in again.", "session_revoked");
  }

  if (admin.status === "suspended") {
    throw new HttpError(403, "This administrative account has been suspended by the Super Admin.", "account_suspended");
  }
  if (admin.status === "locked") {
    const lockedUntilMs = Date.parse(admin.lockedUntil || "");
    if (!Number.isFinite(lockedUntilMs) || lockedUntilMs > Date.now()) {
      throw new HttpError(403, "This account is temporarily locked due to failed login attempts. Contact the Super Admin.", "account_locked");
    }
  }

  if (admin.mustChangePassword && !opts.allowPasswordChange) {
    throw new HttpError(403, "You must change your temporary password before continuing.", "password_change_required");
  }

  let roleName = "Custom Role";
  let rolePerms = [];
  if (admin.roleId) {
    const roleSnap = await db.collection(COLS.ROLES).doc(admin.roleId).get();
    if (roleSnap.exists) {
      const roleData = roleSnap.data() || {};
      if (roleData.status === "inactive" && !admin.isSuperAdmin) {
        throw new HttpError(403, "Your assigned role is currently inactive.", "role_inactive");
      }
      roleName = roleData.name || roleName;
      rolePerms = Array.isArray(roleData.permissions) ? roleData.permissions : [];
    }
  }

  const effectivePerms = admin.isSuperAdmin
    ? ["*"]
    : sanitizePermissions(Array.isArray(admin.customPermissions) ? admin.customPermissions : rolePerms);

  return {
    authType: "rbac_cookie",
    sessionId,
    id: admin.id,
    loginId: admin.loginId,
    email: admin.email,
    name: admin.name,
    roleId: admin.roleId || "",
    roleName,
    isSuperAdmin: Boolean(admin.isSuperAdmin),
    permissions: effectivePerms,
    assignedFirmSlugs: Array.isArray(admin.assignedFirmSlugs) ? admin.assignedFirmSlugs : [],
    mustChangePassword: Boolean(admin.mustChangePassword)
  };
}

async function requireSuperAdmin(req) {
  const actor = await resolveRbacActor(req);
  if (!actor.isSuperAdmin) {
    await logRbacAudit(firestore(), {
      adminId: actor.id,
      adminName: actor.name,
      adminLoginId: actor.loginId,
      action: "rbac.superadmin.denied",
      module: "rbac",
      targetResource: req.url || "",
      status: "denied",
      ip: getClientIp(req),
      userAgent: req.headers["user-agent"] || ""
    });
    throw new HttpError(403, "Only the Super Admin can perform this action.", "super_admin_required");
  }
  return actor;
}

async function requirePermission(req, permission) {
  const actor = await resolveRbacActor(req);
  if (actor.isSuperAdmin || actor.permissions.includes("*")) return actor;
  if (!permission || !actor.permissions.includes(permission)) {
    await logRbacAudit(firestore(), {
      adminId: actor.id,
      adminName: actor.name,
      adminLoginId: actor.loginId,
      action: "rbac.permission.denied",
      module: String(permission || "").split(".")[0] || "rbac",
      targetResource: String(permission || ""),
      status: "denied",
      ip: getClientIp(req),
      userAgent: req.headers["user-agent"] || ""
    });
    throw new HttpError(403, `Missing required permission: ${permission}`, "permission_denied");
  }
  return actor;
}

async function requireFirmScope(req, actor, firmSlug) {
  if (actor.isSuperAdmin || actor.permissions.includes("*")) return;
  const target = slugify(firmSlug);
  const assigned = (actor.assignedFirmSlugs || []).map(slugify).filter(Boolean);
  // If the staff member has firm-specific assignments, strictly enforce them
  if (assigned.length > 0 && (!target || !assigned.includes(target))) {
    await logRbacAudit(firestore(), {
      adminId: actor.id,
      adminName: actor.name,
      adminLoginId: actor.loginId,
      action: "rbac.firm_scope.denied",
      module: "firms",
      targetResource: `firm:${target || "unknown"}`,
      status: "denied",
      ip: getClientIp(req),
      userAgent: req.headers["user-agent"] || ""
    });
    throw new HttpError(403, `Access denied for firm "${target || "unknown"}". You are only authorized for your assigned firms.`, "firm_scope_denied");
  }
}

module.exports = {
  COLS,
  MAX_FAILED_ATTEMPTS,
  LOCKOUT_MS,
  checkRateLimit,
  getClientIp,
  parseCookies,
  setSessionCookies,
  clearSessionCookies,
  verifyCsrf,
  validatePasswordStrength,
  hashPassword,
  verifyPassword,
  generateSecurePassword,
  slugify,
  ensureDefaultRoles,
  logRbacAudit,
  createRbacSession,
  resolveRbacActor,
  requireSuperAdmin,
  requirePermission,
  requireFirmScope
};
