"use strict";

const { firestore } = require("./_lib/clients");
const { handler, json, method } = require("./_lib/http");
const { COLS, requireSuperAdmin } = require("./_lib/rbac");

module.exports = handler(async (req, res) => {
  method(req, ["GET"]);
  await requireSuperAdmin(req);
  const db = firestore();

  const limitNum = Math.max(10, Math.min(500, Number(req.query?.limit || 200)));
  const statusFilter = String(req.query?.status || "").trim().toLowerCase();
  const moduleFilter = String(req.query?.module || "").trim().toLowerCase();

  let snap;
  try {
    snap = await db.collection(COLS.AUDIT).orderBy("createdAtMs", "desc").limit(limitNum).get();
  } catch (_) {
    snap = await db.collection(COLS.AUDIT).limit(limitNum).get();
  }

  let logs = [];
  let failedLogins = 0;
  let lockouts = 0;
  let deniedActions = 0;

  snap.forEach((d) => {
    const row = d.data() || {};
    if (row.action === "auth.login.failed") failedLogins += 1;
    if (row.action === "auth.lockout") lockouts += 1;
    if (row.status === "denied") deniedActions += 1;
    logs.push(row);
  });

  logs.sort((a, b) => Number(b.createdAtMs || 0) - Number(a.createdAtMs || 0));

  if (statusFilter) logs = logs.filter((l) => String(l.status || "").toLowerCase() === statusFilter);
  if (moduleFilter) logs = logs.filter((l) => String(l.module || "").toLowerCase() === moduleFilter);

  return json(res, 200, {
    ok: true,
    summary: { total: logs.length, failedLogins, lockouts, deniedActions },
    logs
  });
});
