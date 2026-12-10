"use strict";

const { FieldValue } = require("firebase-admin/firestore");
const { firestore } = require("./_lib/clients");
const { HttpError, handler, json, method } = require("./_lib/http");
const {
  COLS,
  getClientIp,
  verifyCsrf,
  slugify,
  logRbacAudit,
  resolveRbacActor,
  requirePermission,
  requireFirmScope
} = require("./_lib/rbac");

async function safeCount(db, col, statusVal = null) {
  try {
    const ref = db.collection(col);
    if (!statusVal) {
      const snap = await ref.count().get();
      return Number(snap.data().count || 0);
    }
    const [a, b] = await Promise.all([
      ref.where("status", "==", statusVal).count().get(),
      ref.where("status", "==", statusVal.toLowerCase()).count().get()
    ]);
    return Number(a.data().count || 0) + Number(b.data().count || 0);
  } catch (_) {
    return 0;
  }
}

module.exports = handler(async (req, res) => {
  method(req, ["GET", "PUT", "PATCH"]);
  verifyCsrf(req);
  const db = firestore();
  const ip = getClientIp(req);
  const ua = String(req.headers["user-agent"] || "");

  if (req.method === "GET") {
    const resource = String(req.query?.resource || "dashboard").trim().toLowerCase();

    if (resource === "dashboard") {
      const actor = await requirePermission(req, "dashboard.view");
      const perms = new Set(actor.permissions || []);
      const has = (p) => actor.isSuperAdmin || perms.has("*") || perms.has(p);

      const data = { roleName: actor.roleName, isSuperAdmin: actor.isSuperAdmin, assignedFirmSlugs: actor.assignedFirmSlugs };

      if (actor.isSuperAdmin) {
        const [adminsSnap, rolesSnap, lockoutsSnap] = await Promise.all([
          db.collection(COLS.ADMINS).get(),
          db.collection(COLS.ROLES).get(),
          db.collection(COLS.AUDIT).where("action", "==", "auth.lockout").limit(20).get()
        ]);
        let activeAdmins = 0;
        let suspendedAdmins = 0;
        let lockedAdmins = 0;
        adminsSnap.forEach((d) => {
          const st = String(d.data()?.status || "active");
          if (st === "suspended") suspendedAdmins += 1;
          else if (st === "locked") lockedAdmins += 1;
          else activeAdmins += 1;
        });
        data.security = {
          totalAdmins: adminsSnap.size,
          activeAdmins,
          suspendedAdmins,
          lockedAdmins,
          totalRoles: rolesSnap.size,
          recentLockouts: lockoutsSnap.size
        };
      }

      if (has("firms.view")) {
        const firmsSnap = await db.collection("firms").get();
        const assigned = (actor.assignedFirmSlugs || []).map(slugify).filter(Boolean);
        const list = [];
        firmsSnap.forEach((d) => {
          const f = d.data() || {};
          const slug = slugify(f.slug || d.id || f.name);
          if (!assigned.length || assigned.includes(slug)) {
            list.push({ id: d.id, slug, name: f.name || slug, country: f.country || "Global", publishState: f.publishState || "published" });
          }
        });
        data.firmsCount = list.length;
        data.assignedFirms = list.slice(0, 12);
      }

      if (has("reviews.view")) {
        const [totalReviews, pendingReviews] = await Promise.all([
          safeCount(db, "reviews"),
          safeCount(db, "reviews", "Pending")
        ]);
        data.totalReviews = totalReviews;
        data.pendingReviews = pendingReviews;
      }

      if (has("tickets.view")) {
        data.openTickets = await safeCount(db, "supportTickets", "open");
      }

      if (has("blogs.view")) {
        const blogCols = ["propNewsPosts", "tradingGuidesPosts", "fundingStrategiesPosts", "tradingPsychologyPosts", "beginnerTutorialsPosts"];
        const counts = await Promise.all(blogCols.map((c) => safeCount(db, c, "published")));
        data.publishedBlogs = counts.reduce((s, n) => s + n, 0);
      }

      if (has("moderation.claims") || has("moderation.cashback")) {
        const [cb, ac, cl, cr] = await Promise.all([
          safeCount(db, "cashbackRequests"),
          safeCount(db, "accountClaims", "Pending"),
          safeCount(db, "claims", "Pending"),
          safeCount(db, "claimRequests", "Pending")
        ]);
        data.cashbackCount = cb;
        data.pendingClaims = ac + cl + cr;
      }

      if (has("users.view")) {
        data.usersCount = await safeCount(db, "users");
      }

      return json(res, 200, { ok: true, dashboard: data });
    }

    if (resource === "firms") {
      const actor = await requirePermission(req, "firms.view");
      const slug = slugify(req.query?.slug || "");
      if (slug) await requireFirmScope(req, actor, slug);

      const snap = await db.collection("firms").get();
      const assigned = (actor.assignedFirmSlugs || []).map(slugify).filter(Boolean);
      const firms = [];
      snap.forEach((d) => {
        const f = { id: d.id, ...(d.data() || {}) };
        const s = slugify(f.slug || d.id || f.name);
        if (slug && s !== slug) return;
        if (!actor.isSuperAdmin && assigned.length > 0 && !assigned.includes(s)) return;
        firms.push(f);
      });

      return json(res, 200, { ok: true, firms, scoped: assigned.length > 0 && !actor.isSuperAdmin });
    }

    throw new HttpError(400, "Unknown workspace resource.", "bad_resource");
  }

  // Mutating firm update via backend RBAC gateway (for Firm Representatives & Staff)
  if (req.method === "PUT" || req.method === "PATCH") {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const resource = String(body.resource || "firm").trim().toLowerCase();

    if (resource === "firm") {
      const firmId = String(body.firmId || body.id || "").trim();
      const firmSlug = slugify(body.slug || firmId);
      if (!firmId) throw new HttpError(400, "firmId is required.", "missing_firm_id");

      const permNeeded = body.isRulesUpdate ? "firms.rules.manage" : (body.isCategoryUpdate ? "firms.categories.manage" : "firms.edit");
      const actor = await requirePermission(req, permNeeded);
      await requireFirmScope(req, actor, firmSlug || firmId);

      const payload = body.data && typeof body.data === "object" ? { ...body.data } : {};
      delete payload.__proto__;
      payload.updatedAt = FieldValue.serverTimestamp();
      payload.updatedByAdminId = actor.id;

      await db.collection("firms").doc(firmId).set(payload, { merge: true });

      await logRbacAudit(db, {
        adminId: actor.id,
        adminName: actor.name,
        adminLoginId: actor.loginId,
        action: body.isRulesUpdate ? "firms.rules.update" : "firms.update",
        module: "firms",
        targetResource: `firm:${firmSlug || firmId}`,
        status: "success",
        ip,
        userAgent: ua,
        details: { fields: Object.keys(payload) }
      });

      return json(res, 200, { ok: true, firmId });
    }

    throw new HttpError(400, "Unsupported workspace mutation resource.", "bad_resource");
  }
});
