"use strict";

const { firestore } = require("./_lib/clients");
const { HttpError, handler, json, method } = require("./_lib/http");
const { RBAC_MODULES, sanitizePermissions } = require("./_lib/rbac-catalog");
const {
  COLS,
  getClientIp,
  verifyCsrf,
  slugify,
  ensureDefaultRoles,
  logRbacAudit,
  requireSuperAdmin
} = require("./_lib/rbac");

module.exports = handler(async (req, res) => {
  method(req, ["GET", "POST", "PATCH", "DELETE"]);
  verifyCsrf(req);
  const actor = await requireSuperAdmin(req);
  const db = firestore();
  await ensureDefaultRoles(db);
  const ip = getClientIp(req);
  const ua = String(req.headers["user-agent"] || "");

  if (req.method === "GET") {
    const [rolesSnap, adminsSnap] = await Promise.all([
      db.collection(COLS.ROLES).get(),
      db.collection(COLS.ADMINS).get()
    ]);

    const roleCounts = new Map();
    adminsSnap.forEach((d) => {
      const rid = String(d.data()?.roleId || "");
      if (rid) roleCounts.set(rid, (roleCounts.get(rid) || 0) + 1);
    });

    const roles = [];
    rolesSnap.forEach((d) => {
      const r = d.data() || {};
      roles.push({
        id: d.id,
        name: r.name || d.id,
        description: r.description || "",
        permissions: Array.isArray(r.permissions) ? r.permissions : [],
        status: r.status || "active",
        isSystem: Boolean(r.isSystem),
        assignedCount: roleCounts.get(d.id) || 0,
        updatedAt: r.updatedAt || r.createdAt || ""
      });
    });

    roles.sort((a, b) => (a.isSystem === b.isSystem ? a.name.localeCompare(b.name) : a.isSystem ? -1 : 1));
    return json(res, 200, { ok: true, roles, catalog: RBAC_MODULES });
  }

  const body = req.body && typeof req.body === "object" ? req.body : {};

  if (req.method === "POST") {
    const name = String(body.name || "").trim();
    const description = String(body.description || "").trim();
    const permissions = sanitizePermissions(body.permissions);
    if (!name || name.length < 2) throw new HttpError(400, "Role name is required (min 2 chars).", "invalid_role_name");

    const id = slugify(body.id || name);
    if (!id || id === "super-admin") throw new HttpError(400, "Invalid or reserved role ID.", "reserved_role");

    const existing = await db.collection(COLS.ROLES).doc(id).get();
    if (existing.exists) throw new HttpError(409, `A role with ID "${id}" already exists.`, "role_exists");

    const now = new Date().toISOString();
    const roleData = {
      id,
      name,
      description,
      permissions,
      status: body.status === "inactive" ? "inactive" : "active",
      isSystem: false,
      createdBy: actor.id,
      createdAt: now,
      updatedAt: now
    };
    await db.collection(COLS.ROLES).doc(id).set(roleData);

    await logRbacAudit(db, {
      adminId: actor.id,
      adminName: actor.name,
      adminLoginId: actor.loginId,
      action: "rbac.role.create",
      module: "rbac",
      targetResource: `role:${id}`,
      status: "success",
      ip,
      userAgent: ua,
      details: { name, permissionCount: permissions.length }
    });

    return json(res, 201, { ok: true, role: roleData });
  }

  if (req.method === "PATCH") {
    const id = slugify(body.id || "");
    if (!id) throw new HttpError(400, "Role ID is required.", "missing_role_id");
    if (id === "super-admin") {
      throw new HttpError(403, "Super Admin system role is protected and cannot be modified.", "protected_role");
    }

    const ref = db.collection(COLS.ROLES).doc(id);
    const snap = await ref.get();
    if (!snap.exists) throw new HttpError(404, "Role not found.", "not_found");
    const cur = snap.data() || {};
    if (cur.isSystem) throw new HttpError(403, "System roles cannot be modified.", "protected_role");

    const update = { updatedAt: new Date().toISOString() };
    if (body.name !== undefined) {
      const name = String(body.name || "").trim();
      if (!name) throw new HttpError(400, "Role name cannot be empty.", "invalid_role_name");
      update.name = name;
    }
    if (body.description !== undefined) update.description = String(body.description || "").trim();
    if (body.permissions !== undefined) update.permissions = sanitizePermissions(body.permissions);
    if (body.status !== undefined) update.status = body.status === "inactive" ? "inactive" : "active";

    await ref.update(update);

    await logRbacAudit(db, {
      adminId: actor.id,
      adminName: actor.name,
      adminLoginId: actor.loginId,
      action: "rbac.role.update",
      module: "rbac",
      targetResource: `role:${id}`,
      status: "success",
      ip,
      userAgent: ua,
      details: { updatedFields: Object.keys(update) }
    });

    return json(res, 200, { ok: true, role: { ...cur, ...update, id } });
  }

  if (req.method === "DELETE") {
    const id = slugify(body.id || req.query?.id || "");
    if (!id) throw new HttpError(400, "Role ID is required.", "missing_role_id");
    if (id === "super-admin") throw new HttpError(403, "Super Admin role cannot be deleted.", "protected_role");

    const ref = db.collection(COLS.ROLES).doc(id);
    const snap = await ref.get();
    if (!snap.exists) throw new HttpError(404, "Role not found.", "not_found");
    if (snap.data()?.isSystem) throw new HttpError(403, "System roles cannot be deleted.", "protected_role");

    const assignedSnap = await db.collection(COLS.ADMINS).where("roleId", "==", id).limit(1).get();
    if (!assignedSnap.empty) {
      throw new HttpError(409, "Cannot delete a role that is still assigned to admin accounts. Reassign them first.", "role_in_use");
    }

    await ref.delete();

    await logRbacAudit(db, {
      adminId: actor.id,
      adminName: actor.name,
      adminLoginId: actor.loginId,
      action: "rbac.role.delete",
      module: "rbac",
      targetResource: `role:${id}`,
      status: "success",
      ip,
      userAgent: ua
    });

    return json(res, 200, { ok: true });
  }
});
