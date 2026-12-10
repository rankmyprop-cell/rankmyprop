"use strict";

const crypto = require("node:crypto");
const { firestore } = require("./_lib/clients");
const { HttpError, handler, json, method } = require("./_lib/http");
const { sanitizePermissions } = require("./_lib/rbac-catalog");
const {
  COLS,
  getClientIp,
  verifyCsrf,
  validatePasswordStrength,
  hashPassword,
  generateSecurePassword,
  slugify,
  ensureDefaultRoles,
  logRbacAudit,
  requireSuperAdmin
} = require("./_lib/rbac");

function publicAdminView(doc = {}, rolesMap = new Map()) {
  const role = rolesMap.get(doc.roleId);
  return {
    id: doc.id,
    loginId: doc.loginId,
    email: doc.email,
    name: doc.name,
    roleId: doc.roleId || "",
    roleName: role?.name || doc.roleId || "Custom",
    customPermissions: Array.isArray(doc.customPermissions) ? doc.customPermissions : null,
    effectivePermissions: doc.isSuperAdmin
      ? ["*"]
      : (Array.isArray(doc.customPermissions) ? doc.customPermissions : (role?.permissions || [])),
    assignedFirmSlugs: Array.isArray(doc.assignedFirmSlugs) ? doc.assignedFirmSlugs : [],
    isSuperAdmin: Boolean(doc.isSuperAdmin),
    status: doc.status || "active",
    mustChangePassword: Boolean(doc.mustChangePassword),
    failedLoginAttempts: Number(doc.failedLoginAttempts || 0),
    lockedUntil: doc.lockedUntil || null,
    lastLoginAt: doc.lastLoginAt || null,
    lastLoginIp: doc.lastLoginIp || null,
    createdAt: doc.createdAt || "",
    updatedAt: doc.updatedAt || ""
  };
}

async function uniqueLoginId(db, baseName) {
  const base = slugify(baseName).replace(/-/g, "").slice(0, 12) || "staff";
  for (let i = 0; i < 8; i += 1) {
    const suffix = crypto.randomBytes(2).toString("hex");
    const candidate = `rmp_${base}_${suffix}`;
    const snap = await db.collection(COLS.ADMINS).where("loginId", "==", candidate).limit(1).get();
    if (snap.empty) return candidate;
  }
  return `rmp_${crypto.randomBytes(4).toString("hex")}`;
}

module.exports = handler(async (req, res) => {
  method(req, ["GET", "POST", "PATCH", "DELETE"]);
  verifyCsrf(req);
  const actor = await requireSuperAdmin(req);
  const db = firestore();
  await ensureDefaultRoles(db);
  const ip = getClientIp(req);
  const ua = String(req.headers["user-agent"] || "");

  if (req.method === "GET") {
    const [adminsSnap, rolesSnap, firmsSnap] = await Promise.all([
      db.collection(COLS.ADMINS).get(),
      db.collection(COLS.ROLES).get(),
      db.collection("firms").get()
    ]);

    const rolesMap = new Map();
    const roles = [];
    rolesSnap.forEach((d) => {
      const r = { id: d.id, ...(d.data() || {}) };
      rolesMap.set(d.id, r);
      roles.push(r);
    });

    const admins = [];
    adminsSnap.forEach((d) => {
      admins.push(publicAdminView({ id: d.id, ...(d.data() || {}) }, rolesMap));
    });
    admins.sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));

    const firms = [];
    firmsSnap.forEach((d) => {
      const f = d.data() || {};
      const slug = slugify(f.slug || d.id || f.name);
      if (slug) firms.push({ slug, name: f.name || slug });
    });
    if (!firms.length && db.__isLocalFallback) {
      try {
        const projectId = String(process.env.VITE_FIREBASE_PROJECT_ID || process.env.FIREBASE_PROJECT_ID || "").trim();
        if (projectId) {
          const restHeaders = {};
          if (req.headers.authorization) restHeaders.Authorization = req.headers.authorization;
          const restRes = await fetch(
            `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/firms?pageSize=200`,
            { headers: restHeaders }
          );
          if (restRes.ok) {
            const payload = await restRes.json().catch(() => ({}));
            for (const doc of payload.documents || []) {
              const fields = doc.fields || {};
              const docId = String(doc.name || "").split("/").pop() || "";
              const name = fields.name?.stringValue || docId;
              const slug = slugify(fields.slug?.stringValue || docId || name);
              if (slug) firms.push({ slug, name });
            }
          }
        }
      } catch (_) {}
    }
    firms.sort((a, b) => a.name.localeCompare(b.name));

    return json(res, 200, { ok: true, admins, roles, firms });
  }

  const body = req.body && typeof req.body === "object" ? req.body : {};

  if (req.method === "POST") {
    const name = String(body.name || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const roleId = slugify(body.roleId || "");
    const rawLoginId = String(body.loginId || "").trim().toLowerCase();
    const tempPassword = String(body.password || "") || generateSecurePassword(16);

    if (!name || name.length < 2) throw new HttpError(400, "Employee name is required.", "invalid_name");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "Valid email address is required.", "invalid_email");
    if (!roleId || roleId === "super-admin") throw new HttpError(400, "Select a valid staff role (cannot create extra Super Admin).", "invalid_role");

    const pwErr = validatePasswordStrength(tempPassword);
    if (pwErr) throw new HttpError(400, pwErr, "weak_password");

    const roleSnap = await db.collection(COLS.ROLES).doc(roleId).get();
    if (!roleSnap.exists) throw new HttpError(404, "Selected role does not exist.", "role_not_found");

    const dupEmail = await db.collection(COLS.ADMINS).where("email", "==", email).limit(1).get();
    if (!dupEmail.empty) throw new HttpError(409, "An admin account with this email already exists.", "duplicate_email");

    const loginId = rawLoginId || (await uniqueLoginId(db, name));
    if (!/^[a-z0-9_-]{4,32}$/.test(loginId)) {
      throw new HttpError(400, "Login ID must be 4–32 characters (letters, numbers, _ or -).", "invalid_login_id");
    }
    const dupLogin = await db.collection(COLS.ADMINS).where("loginId", "==", loginId).limit(1).get();
    if (!dupLogin.empty) throw new HttpError(409, `Login ID "${loginId}" is already taken.`, "duplicate_login_id");

    const assignedFirmSlugs = Array.isArray(body.assignedFirmSlugs)
      ? Array.from(new Set(body.assignedFirmSlugs.map(slugify).filter(Boolean)))
      : [];
    const customPermissions = Array.isArray(body.customPermissions)
      ? sanitizePermissions(body.customPermissions)
      : null;

    const id = `adm_${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    const adminDoc = {
      id,
      loginId,
      email,
      name,
      passwordHash: hashPassword(tempPassword),
      roleId,
      customPermissions,
      assignedFirmSlugs,
      isSuperAdmin: false,
      status: "active",
      mustChangePassword: true,
      failedLoginAttempts: 0,
      lockedUntil: null,
      lastLoginAt: null,
      lastLoginIp: null,
      sessionVersion: 1,
      createdBy: actor.id,
      createdAt: now,
      updatedAt: now
    };

    await db.collection(COLS.ADMINS).doc(id).set(adminDoc);

    await logRbacAudit(db, {
      adminId: actor.id,
      adminName: actor.name,
      adminLoginId: actor.loginId,
      action: "rbac.admin.create",
      module: "rbac",
      targetResource: `admin:${loginId}`,
      status: "success",
      ip,
      userAgent: ua,
      details: { email, roleId, assignedFirmSlugs }
    });

    return json(res, 201, {
      ok: true,
      admin: publicAdminView(adminDoc, new Map([[roleId, roleSnap.data()]])),
      oneTimeCredentials: {
        loginId,
        email,
        temporaryPassword: tempPassword
      }
    });
  }

  if (req.method === "PATCH") {
    const id = String(body.id || "").trim();
    const action = String(body.action || "update").trim().toLowerCase();
    if (!id) throw new HttpError(400, "Admin ID is required.", "missing_id");

    const ref = db.collection(COLS.ADMINS).doc(id);
    const snap = await ref.get();
    if (!snap.exists) throw new HttpError(404, "Admin account not found.", "not_found");
    const cur = snap.data() || {};

    if (cur.isSuperAdmin) {
      throw new HttpError(403, "Super Admin account is protected against modification or privilege reduction.", "protected_super_admin");
    }

    const now = new Date().toISOString();
    const update = { updatedAt: now };
    let auditAction = "rbac.admin.update";
    let oneTimePassword = null;

    if (action === "suspend") {
      update.status = "suspended";
      update.sessionVersion = Number(cur.sessionVersion || 1) + 1;
      auditAction = "rbac.admin.suspend";
    } else if (action === "activate") {
      update.status = "active";
      update.failedLoginAttempts = 0;
      update.lockedUntil = null;
      auditAction = "rbac.admin.activate";
    } else if (action === "unlock") {
      update.status = "active";
      update.failedLoginAttempts = 0;
      update.lockedUntil = null;
      auditAction = "rbac.admin.unlock";
    } else if (action === "logout_all") {
      update.sessionVersion = Number(cur.sessionVersion || 1) + 1;
      auditAction = "rbac.admin.logout_all";
    } else if (action === "reset_password") {
      const nextPw = String(body.password || "") || generateSecurePassword(16);
      const pwErr = validatePasswordStrength(nextPw);
      if (pwErr) throw new HttpError(400, pwErr, "weak_password");
      update.passwordHash = hashPassword(nextPw);
      update.mustChangePassword = true;
      update.failedLoginAttempts = 0;
      update.lockedUntil = null;
      update.status = "active";
      update.sessionVersion = Number(cur.sessionVersion || 1) + 1;
      oneTimePassword = nextPw;
      auditAction = "rbac.admin.password_reset";
    } else {
      if (body.name !== undefined) {
        const name = String(body.name || "").trim();
        if (!name) throw new HttpError(400, "Name cannot be empty.", "invalid_name");
        update.name = name;
      }
      if (body.roleId !== undefined) {
        const roleId = slugify(body.roleId);
        if (!roleId || roleId === "super-admin") throw new HttpError(400, "Invalid or reserved role.", "invalid_role");
        const roleSnap = await db.collection(COLS.ROLES).doc(roleId).get();
        if (!roleSnap.exists) throw new HttpError(404, "Selected role not found.", "role_not_found");
        update.roleId = roleId;
      }
      if (body.customPermissions !== undefined) {
        update.customPermissions = Array.isArray(body.customPermissions)
          ? sanitizePermissions(body.customPermissions)
          : null;
      }
      if (body.assignedFirmSlugs !== undefined) {
        update.assignedFirmSlugs = Array.isArray(body.assignedFirmSlugs)
          ? Array.from(new Set(body.assignedFirmSlugs.map(slugify).filter(Boolean)))
          : [];
      }
    }

    await ref.update(update);

    await logRbacAudit(db, {
      adminId: actor.id,
      adminName: actor.name,
      adminLoginId: actor.loginId,
      action: auditAction,
      module: "rbac",
      targetResource: `admin:${cur.loginId}`,
      status: "success",
      ip,
      userAgent: ua,
      details: { action, updatedFields: Object.keys(update).filter((k) => k !== "passwordHash") }
    });

    return json(res, 200, {
      ok: true,
      oneTimePassword
    });
  }

  if (req.method === "DELETE") {
    const id = String(body.id || req.query?.id || "").trim();
    if (!id) throw new HttpError(400, "Admin ID is required.", "missing_id");

    const ref = db.collection(COLS.ADMINS).doc(id);
    const snap = await ref.get();
    if (!snap.exists) throw new HttpError(404, "Admin account not found.", "not_found");
    const cur = snap.data() || {};

    if (cur.isSuperAdmin) {
      throw new HttpError(403, "Super Admin account cannot be deleted.", "protected_super_admin");
    }

    await ref.delete();

    await logRbacAudit(db, {
      adminId: actor.id,
      adminName: actor.name,
      adminLoginId: actor.loginId,
      action: "rbac.admin.delete",
      module: "rbac",
      targetResource: `admin:${cur.loginId}`,
      status: "success",
      ip,
      userAgent: ua,
      details: { email: cur.email }
    });

    return json(res, 200, { ok: true });
  }
});
