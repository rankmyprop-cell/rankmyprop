import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js";
import { doc, getDoc, getFirestore } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";
import { getAllOffers } from "./offers-service.js";

const defaults = {
  enabled: true,
  mode: "rotating_deals",
  rotationSeconds: 3.5,
  prefix: "Create an account and get",
  highlight: "additional 5% OFF + 50 points",
  suffix: "on your next account purchase.",
  linkText: "Login",
  linkUrl: "/login",
  confettiEnabled: false,
  dismissible: true,
};

let announcementResizeObserver = null;
let rotationTimer = null;
let activeDeals = [];
let dealIndex = 0;

function syncStickyOffsets(bar = document.getElementById("rmpTopAnnouncement")) {
  const announcementHeight = bar && !bar.hidden ? Math.ceil(bar.getBoundingClientRect().height) : 0;
  const header = document.querySelector(".site-header.rmp-shared-home-header");
  const headerHeight = header ? Math.ceil(header.getBoundingClientRect().height) : 0;
  document.documentElement.style.setProperty("--rmp-announcement-height", `${announcementHeight}px`);
  document.documentElement.style.setProperty("--rmp-sticky-header-height", `${announcementHeight + headerHeight}px`);
}

const escapeHtml = (value = "") => String(value).replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[character]);

function ensureStyle() {
  if (document.getElementById("rmpAnnouncementStyles")) return;
  const link = document.createElement("link");
  link.id = "rmpAnnouncementStyles";
  link.rel = "stylesheet";
  link.href = "/announcement-bar.css";
  link.addEventListener("load", () => syncStickyOffsets(), { once: true });
  document.head.appendChild(link);
}

function formatDealDiscount(val = "") {
  const clean = String(val || "").trim();
  if (!clean) return "Special Offer";
  if (/^\d+(?:\.\d+)?$/.test(clean)) return `${clean}% OFF`;
  if (/^\d+(?:\.\d+)?%$/.test(clean)) return `${clean} OFF`;
  return clean;
}

function formatBrandName(raw = "") {
  const clean = String(raw || "").trim();
  if (!clean) return "Featured Prop Firm";
  const overrides = {
    fxify: "FXIFY",
    ftmo: "FTMO",
    e8: "E8 Markets",
    "e8 markets": "E8 Markets",
    "qt funded": "QT Funded",
    "fx2 funding": "Fx2 Funding",
    aquafunded: "AquaFunded",
    "aqua funded": "AquaFunded",
    "finotive funding": "Finotive Funding",
    "finotify funding": "Finotive Funding",
    "blue guardian": "Blue Guardian",
    "my funded props": "My Funded Props",
    myfundedprops: "My Funded Props",
    "fundednext": "FundedNext",
    "funded next": "FundedNext",
    "alpha capital": "Alpha Capital",
    "trade bridges": "Trade Bridges",
    "futureselite": "FuturesElite",
  };
  const lowered = clean.toLowerCase().replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
  if (overrides[lowered]) return overrides[lowered];
  if (clean === clean.toUpperCase() && clean.length > 4) {
    return lowered.replace(/\b\w/g, (c) => c.toUpperCase());
  }
  return clean;
}

function dealMarkup(deal, totalDeals) {
  const moreCount = Math.max(0, totalDeals - 1);
  const logoSrc = String(deal.logo || deal.logoUrl || "").trim();
  const displayName = formatBrandName(deal.name);
  const logoHtml = logoSrc ? `<img class="rmp-promo-logo" src="${escapeHtml(logoSrc)}" alt="${escapeHtml(displayName)} logo" onerror="this.style.display='none'">` : "";
  const slug = String(deal.slug || deal.firmId || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const href = deal.page && deal.page.startsWith("/") ? deal.page : (slug ? `/offers/${encodeURIComponent(slug)}` : "/offers");
  return `
    <span class="rmp-promo-rotator is-entering" id="rmpPromoRotator">
      <a class="rmp-promo-firm-link" href="${escapeHtml(href)}">
        ${logoHtml}
        <span>${escapeHtml(displayName)}</span>
      </a>
      <span class="rmp-promo-discount">&middot; ${escapeHtml(formatDealDiscount(deal.discount))}</span>
      <span class="rmp-promo-sep" aria-hidden="true">|</span>
      <button type="button" class="rmp-promo-code-btn" data-copy-code="${escapeHtml(deal.code || "RMP")}" title="Click to copy discount code">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#9e95ff" stroke-width="2.2" aria-hidden="true"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>
        <span>Code ${escapeHtml(deal.code || "RMP")}</span>
      </button>
      ${moreCount > 0 ? `<span class="rmp-promo-sep is-more-sep" aria-hidden="true">|</span><span class="rmp-promo-more">+ ${moreCount} more exclusive deals</span>` : ""}
      <a class="rmp-promo-cta" href="${escapeHtml(href)}">See all deals &rarr;</a>
    </span>
  `;
}

function bindCodeCopy(bar) {
  const btn = bar.querySelector(".rmp-promo-code-btn");
  if (!btn) return;
  btn.addEventListener("click", async () => {
    const code = btn.dataset.copyCode || "RMP";
    try { await navigator.clipboard.writeText(code); } catch (_) {}
    btn.classList.add("is-copied");
    const span = btn.querySelector("span");
    const orig = span ? span.textContent : `Code ${code}`;
    if (span) span.textContent = `Copied ${code}!`;
    setTimeout(() => {
      btn.classList.remove("is-copied");
      if (span) span.textContent = orig;
    }, 1400);
  });
}

function startRotation(bar, settings) {
  if (rotationTimer) { clearInterval(rotationTimer); rotationTimer = null; }
  if (activeDeals.length <= 1) return;
  const intervalMs = Math.max(2000, Math.min(10000, (Number(settings.rotationSeconds) || 3.5) * 1000));
  let paused = false;
  bar.onmouseenter = () => { paused = true; };
  bar.onmouseleave = () => { paused = false; };
  rotationTimer = setInterval(() => {
    if (paused || bar.hidden || !document.body.contains(bar)) return;
    const rotator = document.getElementById("rmpPromoRotator");
    if (!rotator) return;
    rotator.classList.add("is-switching");
    setTimeout(() => {
      dealIndex = (dealIndex + 1) % activeDeals.length;
      rotator.outerHTML = dealMarkup(activeDeals[dealIndex], activeDeals.length);
      bindCodeCopy(bar);
      syncStickyOffsets(bar);
    }, 220);
  }, intervalMs);
}

function render(settings) {
  const data = { ...defaults, ...settings };
  let bar = document.getElementById("rmpTopAnnouncement");
  if (!bar) {
    bar = document.createElement("aside");
    bar.id = "rmpTopAnnouncement";
    bar.className = "rmp-top-announcement";
    bar.setAttribute("aria-label", "Promotional offers bar");
  }
  bar.hidden = !data.enabled;
  if (bar.hidden) document.documentElement.classList.add("rmp-ann-dismissed");
  else document.documentElement.classList.remove("rmp-ann-dismissed");
  bar.classList.remove("is-closing");
  const useRotating = data.mode !== "custom" && activeDeals.length > 0;
  bar.innerHTML = useRotating
    ? `${dealMarkup(activeDeals[dealIndex % activeDeals.length], activeDeals.length)}<button class="rmp-announcement-close" type="button" aria-label="Close announcement">×</button>`
    : `
      <span>${escapeHtml(data.prefix)} <strong>${escapeHtml(data.highlight)}</strong> ${escapeHtml(data.suffix)}
        ${data.linkText && data.linkUrl ? `<a class="rmp-announcement-link" href="${escapeHtml(data.linkUrl)}">${escapeHtml(data.linkText)}</a>` : ""}
      </span>
      <button class="rmp-announcement-close" type="button" aria-label="Close announcement">×</button>
    `;
  const header = document.querySelector(".rmp-shared-home-header");
  if (header?.parentNode) header.parentNode.insertBefore(bar, header);
  else document.body.prepend(bar);
  bindCodeCopy(bar);
  if (useRotating) startRotation(bar, data);
  if ("ResizeObserver" in window) {
    announcementResizeObserver?.disconnect();
    announcementResizeObserver = new ResizeObserver(() => syncStickyOffsets(bar));
    announcementResizeObserver.observe(bar);
  }
  requestAnimationFrame(() => syncStickyOffsets(bar));
  // The stylesheet and webfont can settle after the first frame. Re-measure
  // after both phases so the sticky header never overlaps a wrapped banner.
  setTimeout(() => syncStickyOffsets(bar), 120);
  setTimeout(() => syncStickyOffsets(bar), 650);
  bar.querySelector(".rmp-announcement-close")?.addEventListener("click", () => {
    bar.classList.add("is-closing");
    sessionStorage.setItem("rmp-announcement-dismissed", "1");
    bar.addEventListener("animationend", () => {
      bar.hidden = true;
      bar.classList.remove("is-closing");
      syncStickyOffsets(bar);
    }, { once: true });
  });
  if (sessionStorage.getItem("rmp-announcement-dismissed") === "1") {
    bar.hidden = true;
    document.documentElement.classList.add("rmp-ann-dismissed");
    syncStickyOffsets(bar);
  }
  window.dispatchEvent(new CustomEvent("rmp:announcement-ready"));
  if (data.enabled && data.confettiEnabled && !bar.hidden) launchConfetti();
}

function launchConfetti() {
  const key = `rmp-promo-${new Date().toISOString().slice(0, 10)}`;
  if (localStorage.getItem(key) || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  localStorage.setItem(key, "1");
  const layer = document.createElement("div");
  layer.className = "rmp-promo-confetti";
  layer.setAttribute("aria-hidden", "true");
  const colors = ["#ffd84a", "#ffcf35", "#ffdf6e", "#f7c948", "#7a74ff", "#a691ff", "#60e7ff", "#ff78da", "#ff9f43", "#6dffb3"];
  for (let index = 0; index < 170; index += 1) {
    const piece = document.createElement("i");
    piece.style.left = `${Math.random() * 100}%`;
    piece.style.background = colors[index % colors.length];
    piece.style.width = `${6 + Math.random() * 7}px`;
    piece.style.height = `${10 + Math.random() * 12}px`;
    piece.style.animationDelay = `${Math.random() * .95}s`;
    piece.style.animationDuration = `${2.9 + Math.random() * .95}s`;
    piece.style.setProperty("--drift", `${(Math.random() - .5) * 180}px`);
    piece.style.setProperty("--spin", `${360 + Math.random() * 900}deg`);
    piece.style.setProperty("--fall", `${innerHeight + 80 + Math.random() * 140}px`);
    if (Math.random() > .62) piece.style.borderRadius = "50%";
    layer.appendChild(piece);
  }
  document.body.appendChild(layer);
  setTimeout(() => layer.remove(), 4300);
}

const ANN_CACHE_KEY = "rmp:announcement-snapshot:v1";
const ANN_TTL_MS = 15 * 60 * 1000;

function readCachedAnnouncement() {
  try {
    const raw = JSON.parse(localStorage.getItem(ANN_CACHE_KEY) || "null");
    if (raw && Array.isArray(raw.deals)) return raw;
  } catch (_) {}
  return null;
}

async function loadSettings() {
  const cached = readCachedAnnouncement();
  if (cached) {
    if (cached.deals.length) activeDeals = cached.deals;
    render(cached.settings || {});
    if (Date.now() - (Number(cached.time) || 0) < ANN_TTL_MS) return;
  }

  let remoteSettings = {};
  try {
    const app = getApps()[0] || initializeApp(firebaseConfig);
    const [snapshot, offers] = await Promise.all([
      getDoc(doc(getFirestore(app), "siteSettings", "announcementBar")),
      getAllOffers().catch(() => [])
    ]);
    if (snapshot.exists()) remoteSettings = snapshot.data() || {};
    if (Array.isArray(offers) && offers.length) {
      activeDeals = offers.filter((o) => o && o.name && o.active !== false);
    }
    try {
      localStorage.setItem(ANN_CACHE_KEY, JSON.stringify({ time: Date.now(), settings: remoteSettings, deals: activeDeals }));
    } catch (_) {}
  } catch (_) {
    try {
      const offers = await getAllOffers();
      if (Array.isArray(offers) && offers.length) activeDeals = offers.filter((o) => o && o.name && o.active !== false);
    } catch {}
  }
  if (!cached) render(remoteSettings);
}

function isNonPublicShellPage() {
  const path = String(location.pathname || "").toLowerCase();
  if (/(?:^|\/)(?:admin[^/]*|dashboard(?:-admin)?|support-dashboard|operations-console|login|onboarding|my-profile|edit-profile|review-panel|challenges-panel|announcements-panel|rules-panel)(?:\.html)?\/?$/i.test(path)) {
    return true;
  }
  if (document.body?.classList?.contains("admin-page") || document.body?.classList?.contains("rmp-admin-shell") || document.body?.hasAttribute("data-rmp-no-announcement")) {
    return true;
  }
  return Boolean(document.querySelector(".rmp-admin-sidebar, .admin-sidebar, aside.sidebar, script[src*='admin-shell.js']"));
}

function install() {
  if (isNonPublicShellPage()) return;
  if (window.__rmpAnnouncementInstalled) return;
  window.__rmpAnnouncementInstalled = true;
  ensureStyle();
  loadSettings();
}

if (document.querySelector(".rmp-shared-home-header")) install();
else {
  window.addEventListener("rmp:home-shell-ready", install, { once: true });
  window.addEventListener("DOMContentLoaded", () => setTimeout(() => {
    if (!document.getElementById("rmpTopAnnouncement")) install();
  }, 0), { once: true });
}
