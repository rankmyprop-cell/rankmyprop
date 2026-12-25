import { doc, getDoc } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";
import { db } from "./dashboard-common.js";

const EXCLUDED_PATHS = /^\/(?:admin(?:-|\/|$)|dashboard(?:-|\.|\/|$)|login(?:\.|\/|$)|signup(?:\.|\/|$)|onboarding(?:\.|\/|$)|support(?:-|\/|$)|announcements-panel|reviews-panel|offers-panel|rules-panel|challenges-panel)/i;

function sanitizePhone(raw) {
  return String(raw || "").replace(/[^\d]/g, "");
}

function formatTel(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  const digits = sanitizePhone(s);
  if (!digits) return "";
  return s.startsWith("+") ? `+${digits}` : `+${digits}`;
}

async function loadSupportConfig() {
  try {
    const snap = await getDoc(doc(db, "siteSettings", "supportWidget"));
    if (!snap.exists()) return {};
    return snap.data() || {};
  } catch {
    return {};
  }
}

async function mountWhatsAppWidget() {
  if (document.getElementById("rmpWaRoot")) return;
  const config = await loadSupportConfig();
  if (config.enabled === false) return;

  const css = document.createElement("link");
  css.rel = "stylesheet";
  css.href = "/whatsapp-support.css";
  document.head.appendChild(css);

  const DEFAULT_SUPPORT_WHATSAPP = "919241566272";
  const envNumber = String(window.__RMP_RUNTIME_ENV?.VITE_WHATSAPP_SUPPORT_NUMBER || window.__RMP_RUNTIME_ENV?.WHATSAPP_SUPPORT_NUMBER || "").trim();
  const waDigits = sanitizePhone(config.whatsappNumber || envNumber || DEFAULT_SUPPORT_WHATSAPP);
  const callTel = formatTel(config.callNumber || config.whatsappNumber || envNumber || `+${DEFAULT_SUPPORT_WHATSAPP}`);
  const message = String(config.defaultMessage || "Hello RankMyProp Support Team, I need assistance regarding your platform.").trim();
  const title = String(config.title || "Need Quick Help?").trim();
  const subtitle = String(config.subtitle || "Chat with RankMyProp support on WhatsApp or call our support desk.").trim();

  const actionsHtml = waDigits
    ? `<div class="rmp-wa-actions">
        <a class="rmp-wa-action rmp-wa-chat" href="https://wa.me/${waDigits}?text=${encodeURIComponent(message)}" target="_blank" rel="noopener noreferrer">Open Support Desk (WhatsApp)</a>
        ${callTel ? `<a class="rmp-wa-action rmp-wa-call" href="tel:${callTel}">Call Support</a>` : ""}
      </div>`
    : `<div class="rmp-wa-actions">
        <a class="rmp-wa-action rmp-wa-call" href="/support-desk">Open Support Desk</a>
        <div class="rmp-wa-unconfigured">WhatsApp number not configured yet. Set it in Admin Panel &rarr; Website Popup or <code>WHATSAPP_SUPPORT_NUMBER</code>.</div>
      </div>`;

  const root = document.createElement("div");
  root.id = "rmpWaRoot";
  root.className = "rmp-wa-root";
  root.innerHTML = `
    <section class="rmp-wa-panel" aria-labelledby="rmpWaTitle" aria-hidden="true">
      <div class="rmp-wa-kicker">RankMyProp Support</div>
      <h3 id="rmpWaTitle"></h3>
      <p></p>
      ${actionsHtml}
    </section>
    <button class="rmp-wa-btn" type="button" aria-label="Open WhatsApp & Call Support" aria-expanded="false">
      <svg viewBox="0 0 32 32" aria-hidden="true">
        <path d="M16.01 3.2C9.04 3.2 3.38 8.85 3.38 15.82c0 2.22.58 4.39 1.68 6.31L3.2 28.8l6.85-1.8a12.56 12.56 0 0 0 5.96 1.51h.01c6.96 0 12.62-5.66 12.62-12.63 0-3.37-1.31-6.54-3.7-8.93a12.54 12.54 0 0 0-8.93-3.75Zm7.36 17.95c-.31.87-1.82 1.66-2.51 1.76-.64.1-1.45.14-2.34-.15-.54-.17-1.24-.4-2.13-.79-3.74-1.61-6.18-5.38-6.37-5.63-.19-.25-1.52-2.02-1.52-3.85s.96-2.73 1.3-3.1c.34-.37.74-.46.99-.46.25 0 .5 0 .71.01.23.01.54-.09.84.64.31.74 1.05 2.57 1.14 2.75.09.19.15.4.03.65-.12.25-.19.4-.37.62-.19.22-.39.49-.56.65-.19.19-.38.39-.16.76.22.37.97 1.6 2.08 2.59 1.43 1.27 2.64 1.67 3.01 1.85.37.19.59.16.8-.09.22-.25.93-1.08 1.18-1.45.25-.37.5-.31.84-.19.34.12 2.17 1.02 2.54 1.21.37.19.62.28.71.43.09.16.09.9-.22 1.77Z"/>
      </svg>
    </button>
  `;

  root.querySelector("#rmpWaTitle").textContent = title;
  root.querySelector(".rmp-wa-panel p").textContent = subtitle;
  document.body.appendChild(root);

  const btn = root.querySelector(".rmp-wa-btn");
  const panel = root.querySelector(".rmp-wa-panel");
  const setOpen = (open) => {
    root.classList.toggle("is-open", open);
    panel.setAttribute("aria-hidden", String(!open));
    btn.setAttribute("aria-expanded", String(open));
  };

  btn.addEventListener("click", () => setOpen(!root.classList.contains("is-open")));
  document.addEventListener("click", (event) => {
    if (!root.contains(event.target)) setOpen(false);
  });
}

if (window.self === window.top && !EXCLUDED_PATHS.test(window.location.pathname)) {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mountWhatsAppWidget, { once: true });
  } else {
    mountWhatsAppWidget();
  }
}
