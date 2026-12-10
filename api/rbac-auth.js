"use strict";

const { firestore } = require("./_lib/clients");
const { HttpError, handler, json, method } = require("./_lib/http");
const { RBAC_MODULES, PAGE_PERMISSION_MAP } = require("./_lib/rbac-catalog");
const {
  COLS,
  MAX_FAILED_ATTEMPTS,
  LOCKOUT_MS,
  checkRateLimit,
  getClientIp,
  clearSessionCookies,
  verifyCsrf,
  validatePasswordStrength,
  hashPassword,
  verifyPassword,
  ensureDefaultRoles,
  logRbacAudit,
  createRbacSession,
  resolveRbacActor
} = require("./_lib/rbac");

function getAction(req) {
  const q = String(req.query?.action || "").trim().toLowerCase();
  if (q) return q;
  const parts = String(req.url || "").split("?")[0].split("/").filter(Boolean);
  const last = String(parts[parts.length - 1] || "").toLowerCase();
  if (["login", "me", "change-password", "logout", "logout-all"].includes(last)) return last;
  return req.method === "GET" ? "me" : "";
}

module.exports = handler(async (req, res) => {
  method(req, ["GET", "POST"]);
  const action = getAction(req);
  const db = firestore();
  const ip = getClientIp(req);
  const ua = String(req.headers["user-agent"] || "");

  if (req.method === "GET" && action === "me") {
    const actor = await resolveRbacActor(req, { allowPasswordChange: true });
    await ensureDefaultRoles(db);
    return json(res, 200, {
      ok: true,
      actor: {
        authType: actor.authType,
        id: actor.id,
        loginId: actor.loginId,
        email: actor.email,
        name: actor.name,
        roleId: actor.roleId,
        roleName: actor.roleName,
        isSuperAdmin: actor.isSuperAdmin,
        permissions: actor.permissions,
        assignedFirmSlugs: actor.assignedFirmSlugs,
        mustChangePassword: actor.mustChangePassword
      },
      catalog: RBAC_MODULES,
      pagePermissions: PAGE_PERMISSION_MAP
    });
  }

  if (req.method === "POST" && action === "login") {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const identifier = String(body.identifier || body.loginId || body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    if (!identifier || !password) {
      throw new HttpError(400, "Login ID (or email) and password are required.", "missing_credentials");
    }

    checkRateLimit(`login:${ip}:${identifier}`, 12, 5 * 60 * 1000);

    // Lookup by loginId or email
    let adminDoc = null;
    const byLogin = await db.collection(COLS.ADMINS).where("loginId", "==", identifier).limit(1).get();
    if (!byLogin.empty) {
      adminDoc = byLogin.docs[0].data();
    } else {
      const byEmail = await db.collection(COLS.ADMINS).where("email", "==", identifier).limit(1).get();
      if (!byEmail.empty) adminDoc = byEmail.docs[0].data();
    }

    if (!adminDoc) {
      await logRbacAudit(db, {
        adminId: "unknown",
        adminName: identifier,
        adminLoginId: identifier,
        action: "auth.login.failed",
        module: "auth",
        targetResource: identifier,
        status: "failure",
        ip,
        userAgent: ua,
        details: { reason: "account_not_found" }
      });
      throw new HttpError(401, "Invalid Login ID or password.", "invalid_credentials");
    }

    if (adminDoc.status === "suspended") {
      await logRbacAudit(db, {
        adminId: adminDoc.id,
        adminName: adminDoc.name,
        adminLoginId: adminDoc.loginId,
        action: "auth.login.blocked",
        module: "auth",
        targetResource: `admin:${adminDoc.loginId}`,
        status: "denied",
        ip,
        userAgent: ua,
        details: { reason: "suspended" }
      });
      throw new HttpError(403, "This account is suspended. Contact the Super Admin.", "account_suspended");
    }

    // Check temporary lockout
    if (adminDoc.status === "locked") {
      const lockedUntilMs = Date.parse(adminDoc.lockedUntil || "");
      if (!Number.isFinite(lockedUntilMs) || lockedUntilMs > Date.now()) {
        await logRbacAudit(db, {
          adminId: adminDoc.id,
          adminName: adminDoc.name,
          adminLoginId: adminDoc.loginId,
          action: "auth.login.blocked",
          module: "auth",
          targetResource: `admin:${adminDoc.loginId}`,
          status: "denied",
          ip,
          userAgent: ua,
          details: { reason: "locked", lockedUntil: adminDoc.lockedUntil || null }
        });
        throw new HttpError(403, "Account temporarily locked after 5 failed attempts. Ask the Super Admin to unlock it.", "account_locked");
      }
    }

    const ok = verifyPassword(password, adminDoc.passwordHash);
    if (!ok) {
      const nextFails = Number(adminDoc.failedLoginAttempts || 0) + 1;
      const shouldLock = nextFails >= MAX_FAILED_ATTEMPTS && !adminDoc.isSuperAdmin;
      const update = {
        failedLoginAttempts: nextFails,
        updatedAt: new Date().toISOString()
      };
      if (shouldLock) {
        update.status = "locked";
        update.lockedUntil = new Date(Date.now() + LOCKOUT_MS).toISOString();
      }
      await db.collection(COLS.ADMINS).doc(adminDoc.id).update(update);

      await logRbacAudit(db, {
        adminId: adminDoc.id,
        adminName: adminDoc.name,
        adminLoginId: adminDoc.loginId,
        action: shouldLock ? "auth.lockout" : "auth.login.failed",
        module: "auth",
        targetResource: `admin:${adminDoc.loginId}`,
        status: "failure",
        ip,
        userAgent: ua,
        details: { failedAttempts: nextFails, locked: shouldLock }
      });

      if (shouldLock) {
        throw new HttpError(403, "Account locked after 5 consecutive failed login attempts. Super Admin has been notified.", "account_locked");
      }
      const remaining = Math.max(1, MAX_FAILED_ATTEMPTS - nextFails);
      throw new HttpError(401, `Invalid Login ID or password. ${remaining} attempt(s) remaining before lockout.`, "invalid_credentials");
    }

    // Successful login: reset counters & unlock if expired
    const nowIso = new Date().toISOString();
    await db.collection(COLS.ADMINS).doc(adminDoc.id).update({
      status: "active",
      failedLoginAttempts: 0,
      lockedUntil: null,
      lastLoginAt: nowIso,
      lastLoginIp: ip,
      updatedAt: nowIso
    });

    await ensureDefaultRoles(db);
    const { csrfToken, expiresAt } = await createRbacSession(db, req, res, adminDoc);

    await logRbacAudit(db, {
      adminId: adminDoc.id,
      adminName: adminDoc.name,
      adminLoginId: adminDoc.loginId,
      action: "auth.login.success",
      module: "auth",
      targetResource: `admin:${adminDoc.loginId}`,
      status: "success",
      ip,
      userAgent: ua
    });

    return json(res, 200, {
      ok: true,
      mustChangePassword: Boolean(adminDoc.mustChangePassword),
      csrfToken,
      expiresAt,
      admin: {
        id: adminDoc.id,
        loginId: adminDoc.loginId,
        email: adminDoc.email,
        name: adminDoc.name,
        roleId: adminDoc.roleId
      }
    });
  }

  if (req.method === "POST" && action === "change-password") {
    verifyCsrf(req);
    const actor = await resolveRbacActor(req, { allowPasswordChange: true });
    if (actor.authType !== "rbac_cookie") {
      throw new HttpError(400, "Super Admin password is managed via Firebase Auth.", "firebase_managed");
    }

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const currentPassword = String(body.currentPassword || "");
    const newPassword = String(body.newPassword || "");

    const pwErr = validatePasswordStrength(newPassword);
    if (pwErr) throw new HttpError(400, pwErr, "weak_password");
    if (currentPassword === newPassword) {
      throw new HttpError(400, "New password must be different from your temporary password.", "same_password");
    }

    const adminSnap = await db.collection(COLS.ADMINS).doc(actor.id).get();
    if (!adminSnap.exists) throw new HttpError(404, "Admin account not found.", "not_found");
    const adminDoc = adminSnap.data() || {};

    if (!verifyPassword(currentPassword, adminDoc.passwordHash)) {
      throw new HttpError(401, "Current password is incorrect.", "invalid_current_password");
    }

    const nextVersion = Number(adminDoc.sessionVersion || 1) + 1;
    const updatedDoc = {
      ...adminDoc,
      passwordHash: hashPassword(newPassword),
      mustChangePassword: false,
      sessionVersion: nextVersion,
      updatedAt: new Date().toISOString()
    };
    await db.collection(COLS.ADMINS).doc(actor.id).update({
      passwordHash: updatedDoc.passwordHash,
      mustChangePassword: false,
      sessionVersion: nextVersion,
      updatedAt: updatedDoc.updatedAt
    });

    const { csrfToken, expiresAt } = await createRbacSession(db, req, res, updatedDoc);

    await logRbacAudit(db, {
      adminId: actor.id,
      adminName: actor.name,
      adminLoginId: actor.loginId,
      action: "auth.password.changed",
      module: "auth",
      targetResource: `admin:${actor.loginId}`,
      status: "success",
      ip,
      userAgent: ua
    });

    return json(res, 200, { ok: true, csrfToken, expiresAt });
  }

  if (req.method === "POST" && (action === "logout" || action === "logout-all")) {
    try {
      verifyCsrf(req);
      const actor = await resolveRbacActor(req, { allowPasswordChange: true });
      if (actor.authType === "rbac_cookie") {
        if (action === "logout-all") {
          const snap = await db.collection(COLS.ADMINS).doc(actor.id).get();
          const curVer = Number(snap.data()?.sessionVersion || 1);
          await db.collection(COLS.ADMINS).doc(actor.id).update({ sessionVersion: curVer + 1 });
        } else if (actor.sessionId) {
          await db.collection(COLS.SESSIONS).doc(actor.sessionId).update({ revoked: true });
        }
        await logRbacAudit(db, {
          adminId: actor.id,
          adminName: actor.name,
          adminLoginId: actor.loginId,
          action: action === "logout-all" ? "auth.logout_all" : "auth.logout",
          module: "auth",
          targetResource: `admin:${actor.loginId}`,
          status: "success",
          ip,
          userAgent: ua
        });
      }
    } catch (_) {
      // Always clear cookies on logout
    }
    clearSessionCookies(req, res);
    return json(res, 200, { ok: true });
  }

  throw new HttpError(400, "Unknown auth action.", "bad_action");
});
