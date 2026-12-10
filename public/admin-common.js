import { auth, logout } from "./dashboard-common.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";

export const ADMIN_EMAIL = "rankmyprop@gmail.com";

let cachedRbacState = null;

function readCookie(name) {
  const m = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return m ? decodeURIComponent(m[1]) : "";
}

function currentAdminFile() {
  const raw = (window.location.pathname.split("/").pop() || "").toLowerCase();
  if (!raw) return "dashboard-admin.html";
  return raw.includes(".") ? raw : `${raw}.html`;
}

export function getRbacActor() {
  return cachedRbacState?.actor || null;
}

export function hasPermission(perm) {
  const actor = getRbacActor();
  if (!actor) return false;
  if (actor.isSuperAdmin || (actor.permissions || []).includes("*")) return true;
  return (actor.permissions || []).includes(perm);
}

export function canAccessFirm(firmSlug) {
  const actor = getRbacActor();
  if (!actor) return false;
  if (actor.isSuperAdmin || (actor.permissions || []).includes("*")) return true;
  const assigned = (actor.assignedFirmSlugs || []).map((s) => String(s || "").toLowerCase().trim()).filter(Boolean);
  if (!assigned.length) return hasPermission("firms.view") || hasPermission("firms.edit");
  return assigned.includes(String(firmSlug || "").toLowerCase().trim());
}

export async function rbacFetch(url, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.body && !headers["content-type"] && !headers["Content-Type"]) {
    headers["content-type"] = "application/json";
  }
  const csrf = readCookie("rmp_csrf");
  if (csrf && !headers["x-rmp-csrf"]) headers["x-rmp-csrf"] = csrf;

  const fbUser = auth.currentUser;
  const isStaffSession = cachedRbacState?.actor?.authType === "rbac_staff";
  if (!isStaffSession && fbUser && String(fbUser.email || "").toLowerCase() === ADMIN_EMAIL && !headers.Authorization && !headers.authorization) {
    try {
      const token = await fbUser.getIdToken();
      if (token) headers.Authorization = `Bearer ${token}`;
    } catch (_) {}
  }

  const res = await fetch(url, {
    credentials: "include",
    ...options,
    headers
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.code = data?.code || "";
    throw err;
  }
  return data;
}

async function resolveSession(fbUser) {
  const headers = {};
  if (fbUser && String(fbUser.email || "").toLowerCase() === ADMIN_EMAIL) {
    try {
      const token = await fbUser.getIdToken();
      if (token) headers.Authorization = `Bearer ${token}`;
    } catch (_) {}
  }
  const res = await fetch("/api/rbac/auth/me", { credentials: "include", headers, cache: "no-store" });
  if (!res.ok) return null;
  const payload = await res.json().catch(() => null);
  return payload?.ok ? payload : null;
}

export async function enforceAdmin(onAdmin, options = {}) {
  const file = currentAdminFile();

  const handleAuth = async (fbUser) => {
    // 1. Check active RBAC Staff cookie session FIRST so staff logins never inherit a cached CEO Firebase session
    const staffSession = await resolveSession(null).catch(() => null);
    if (staffSession?.actor && staffSession.actor.authType !== "firebase_ceo") {
      if (staffSession.actor.mustChangePassword && file !== "admin-login.html") {
        window.location.href = "/admin-login?changePassword=1";
        return;
      }

      const required = options.requiredPermission || staffSession.pagePermissions?.[file] || "";
      const perms = new Set(staffSession.actor.permissions || []);
      const allowed = staffSession.actor.isSuperAdmin || perms.has("*") || !required || perms.has(required);

      if (!allowed) {
        if (file !== "dashboard-admin.html") {
          window.location.href = "/dashboard-admin?denied=1";
          return;
        }
      }

      cachedRbacState = staffSession;
      window.__rmpRbacState = cachedRbacState;
      window.dispatchEvent(new CustomEvent("rmp:rbac-ready", { detail: cachedRbacState }));

      // Provide a compatible user object for existing admin pages
      const staffUserCompat = {
        uid: staffSession.actor.id,
        email: `${staffSession.actor.name} (${staffSession.actor.roleName})`,
        displayName: staffSession.actor.name,
        rbacActor: staffSession.actor,
        getIdToken: async () => ""
      };
      await onAdmin(staffUserCompat);
      return;
    }

    // 2. Otherwise check Firebase Super Admin if signed in as rankmyprop@gmail.com
    if (fbUser && String(fbUser.email || "").toLowerCase() === ADMIN_EMAIL) {
      const session = await resolveSession(fbUser).catch(() => null);
      cachedRbacState = session || {
        actor: {
          authType: "firebase_ceo",
          id: fbUser.uid,
          loginId: "super-admin",
          email: fbUser.email,
          name: fbUser.displayName || "Super Admin",
          roleId: "super-admin",
          roleName: "Super Admin",
          isSuperAdmin: true,
          permissions: ["*"],
          assignedFirmSlugs: [],
          mustChangePassword: false
        }
      };
      window.__rmpRbacState = cachedRbacState;
      window.dispatchEvent(new CustomEvent("rmp:rbac-ready", { detail: cachedRbacState }));
      await onAdmin(fbUser);
      return;
    }

    // 3. Not authenticated as either Super Admin or RBAC Staff
    if (fbUser && String(fbUser.email || "").toLowerCase() !== ADMIN_EMAIL) {
      alert("Unauthorized access. Admin only.");
      await logout();
      window.location.href = "dashboard.html";
      return;
    }
    window.location.href = "/admin-login";
  };

  let settled = false;
  onAuthStateChanged(auth, async (fbUser) => {
    if (settled) return;
    settled = true;
    await handleAuth(fbUser);
  });
}

export async function rbacLogout(allSessions = false) {
  try {
    await rbacFetch(allSessions ? "/api/rbac/auth/logout-all" : "/api/rbac/auth/logout", { method: "POST" });
  } catch (_) {}
  const wasFb = Boolean(auth.currentUser);
  try { await logout(); } catch (_) {}
  window.location.href = wasFb ? "login.html" : "/admin-login";
}

export function bindLogout(buttonId) {
  const btn = document.getElementById(buttonId);
  if (!btn) return;
  btn.addEventListener("click", async (e) => {
    e.preventDefault();
    await rbacLogout(false);
  });
}

function showFloatingToast(message, type = "ok") {
  let toast = document.getElementById("rmpAdminToast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "rmpAdminToast";
    toast.className = "rmp-toast";
    toast.setAttribute("role", "status");
    toast.setAttribute("aria-live", "polite");
    document.body.appendChild(toast);
  }
  toast.textContent = String(message || "");
  toast.classList.toggle("is-error", type === "error");
  toast.classList.add("is-show");
  clearTimeout(toast._hideTimer);
  toast._hideTimer = setTimeout(() => toast.classList.remove("is-show"), 3200);
}

export function showNotice(el, message, type = "ok") {
  showFloatingToast(message, type);
  if (!el) return;
  el.style.display = "inline-flex";
  el.textContent = message;

  if (type === "error") {
    el.style.borderColor = "rgba(239,68,68,0.55)";
    el.style.color = "#ffd5db";
    el.style.background = "rgba(239,68,68,0.12)";
  } else {
    el.style.borderColor = "rgba(34,197,94,0.45)";
    el.style.color = "#d7ffe8";
    el.style.background = "rgba(34,197,94,0.12)";
  }

  clearTimeout(el._hideTimer);
  el._hideTimer = setTimeout(() => {
    el.style.display = "none";
  }, 3200);
}

export function confirmAction({
  title = "Confirm Action",
  message = "Are you sure you want to continue?",
  confirmText = "Confirm",
  cancelText = "Cancel",
  danger = true
} = {}) {
  return new Promise((resolve) => {
    const backdrop = document.createElement("div");
    backdrop.className = "rmp-confirm-backdrop";
    backdrop.innerHTML = `
      <div class="rmp-confirm-box" role="dialog" aria-modal="true">
        <div class="rmp-confirm-title"></div>
        <div class="rmp-confirm-msg"></div>
        <div class="rmp-confirm-actions">
          <button type="button" class="btn rmp-confirm-cancel"></button>
          <button type="button" class="btn ${danger ? "btn-danger" : "btn-primary"} rmp-confirm-ok"></button>
        </div>
      </div>
    `;
    backdrop.querySelector(".rmp-confirm-title").textContent = title;
    backdrop.querySelector(".rmp-confirm-msg").textContent = message;
    backdrop.querySelector(".rmp-confirm-cancel").textContent = cancelText;
    backdrop.querySelector(".rmp-confirm-ok").textContent = confirmText;

    const done = (val) => {
      document.removeEventListener("keydown", onKey);
      backdrop.remove();
      resolve(val);
    };
    const onKey = (e) => {
      if (e.key === "Escape") done(false);
    };
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) done(false);
    });
    backdrop.querySelector(".rmp-confirm-cancel").addEventListener("click", () => done(false));
    backdrop.querySelector(".rmp-confirm-ok").addEventListener("click", () => done(true));
    document.addEventListener("keydown", onKey);
    document.body.appendChild(backdrop);
    backdrop.querySelector(".rmp-confirm-ok").focus();
  });
}

export function formDataToObj(form) {
  const fd = new FormData(form);
  const obj = {};
  for (const [k, v] of fd.entries()) obj[k] = String(v || "").trim();
  return obj;
}

export function sortByCreatedDesc(rows) {
  const ts = (v) => {
    if (!v) return 0;
    if (typeof v?.toDate === "function") return v.toDate().getTime();
    if (typeof v?.seconds === "number") return v.seconds * 1000;
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? 0 : d.getTime();
  };
  return rows.sort((a, b) => ts(b.updatedAt || b.createdAt) - ts(a.updatedAt || a.createdAt));
}
