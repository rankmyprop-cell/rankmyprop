import { getAllOffers } from "./offers-service.js";

function esc(value = "") {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;",
  }[char]));
}

function slugify(value = "") {
  return String(value || "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

function currentFirmSlug() {
  const params = new URLSearchParams(window.location.search);
  const qs = params.get("slug") || params.get("firmSlug") || params.get("firm");
  if (qs) return slugify(qs);
  const parts = String(window.location.pathname || "").split("/").filter(Boolean);
  if ((parts[0] === "prop-firms" || parts[0] === "firms") && parts[1]) return slugify(parts[1]);
  return "";
}

function formatDiscount(value = "") {
  const raw = String(value || "").trim();
  if (!raw) return "Offer";
  if (/^\d+(?:\.\d+)?$/.test(raw)) return `${raw}% OFF`;
  if (/^\d+(?:\.\d+)?%$/.test(raw)) return `${raw} OFF`;
  return raw;
}

function cardsPerView() {
  if (window.innerWidth <= 640) return 1;
  if (window.innerWidth <= 980) return 2;
  return 3;
}

function ensureCss() {
  if (document.getElementById("rmpOtherOffersCss")) return;
  const link = document.createElement("link");
  link.id = "rmpOtherOffersCss";
  link.rel = "stylesheet";
  link.href = "/other-firm-offers.css";
  document.head.appendChild(link);
}

async function mountOtherFirmOffers() {
  if (document.getElementById("rmpOtherFirmOffers")) return;
  ensureCss();

  const section = document.createElement("section");
  section.id = "rmpOtherFirmOffers";
  section.className = "rmp-other-offers";
  section.setAttribute("aria-labelledby", "rmpOtherOffersTitle");
  section.innerHTML = `
    <div class="rmp-other-offers-head">
      <div>
        <span class="rmp-other-offers-kicker">VERIFIED PROP FIRM DEALS</span>
        <h2 id="rmpOtherOffersTitle">Offers From Other Prop Firms</h2>
      </div>
      <div class="rmp-other-offers-nav">
        <a class="rmp-other-offers-all" href="/offers">See all deals &rarr;</a>
        <button type="button" class="rmp-carousel-arrow" id="rmpOtherPrev" aria-label="Previous offers" disabled>&larr;</button>
        <button type="button" class="rmp-carousel-arrow" id="rmpOtherNext" aria-label="Next offers">&rarr;</button>
      </div>
    </div>
    <div class="rmp-other-offers-viewport">
      <div class="rmp-other-offers-track" id="rmpOtherOffersTrack">
        <div class="rmp-other-offer-card" style="opacity:.45">Loading offers…</div>
        <div class="rmp-other-offer-card" style="opacity:.45">Loading offers…</div>
        <div class="rmp-other-offer-card" style="opacity:.45">Loading offers…</div>
      </div>
    </div>
  `;

  const faqAnchor = document.querySelector(".firm-review-faq");
  const footerAnchor = document.querySelector("footer, .rmp-global-footer");
  if (faqAnchor?.parentNode) {
    faqAnchor.parentNode.insertBefore(section, faqAnchor);
  } else if (footerAnchor?.parentNode) {
    footerAnchor.parentNode.insertBefore(section, footerAnchor);
  } else {
    document.body.appendChild(section);
  }

  const currentSlug = currentFirmSlug();
  let offers = [];
  try {
    const all = await getAllOffers();
    offers = (Array.isArray(all) ? all : []).filter((o) => {
      const s = slugify(o.slug || o.firmId || o.name);
      return o && o.name && o.active !== false && (!currentSlug || s !== currentSlug);
    });
  } catch {
    offers = [];
  }

  const track = document.getElementById("rmpOtherOffersTrack");
  const prevBtn = document.getElementById("rmpOtherPrev");
  const nextBtn = document.getElementById("rmpOtherNext");
  if (!track) return;

  if (!offers.length) {
    section.hidden = true;
    return;
  }

  track.innerHTML = offers.map((offer) => {
    const name = String(offer.name || "Prop Firm");
    const slug = slugify(offer.slug || offer.firmId || name);
    const code = String(offer.code || "RMP").trim() || "RMP";
    const logo = String(offer.logoUrl || offer.logo || "").trim();
    const initials = name.split(/\s+/).filter(Boolean).map((w) => w[0]).join("").slice(0, 2).toUpperCase() || "RM";
    const rating = Number(offer.rating || 0);
    const reviews = Math.max(0, Number(offer.reviews || 0));
    const ratingLine = rating > 0 ? `★ ${rating.toFixed(1)} (${reviews.toLocaleString()} reviews)` : "Verified offer";
    const claimUrl = String(offer.affiliateLink || offer.link || offer.buyLink || offer.website || "").trim();
    const safeClaim = /^(https?:\/\/|\/)/i.test(claimUrl) ? claimUrl : `/offers/${encodeURIComponent(slug)}`;
    const isExternal = /^https?:\/\//i.test(safeClaim);

    return `
      <article class="rmp-other-offer-card">
        <div class="rmp-other-offer-top">
          <div class="rmp-other-offer-brand">
            <span class="rmp-other-offer-logo">
              ${logo ? `<img src="${esc(logo)}" alt="${esc(name)} logo" loading="lazy" onerror="this.remove()">` : esc(initials)}
            </span>
            <div>
              <h3>${esc(name)}</h3>
              <small>${esc(ratingLine)}</small>
            </div>
          </div>
          <span class="rmp-other-offer-badge">${esc(formatDiscount(offer.discount))}</span>
        </div>
        <p class="rmp-other-offer-desc">${esc(offer.description || `Save on ${name} evaluations with verified promo code ${code}.`)}</p>
        <div class="rmp-other-offer-actions">
          <button type="button" class="rmp-other-copy-btn" data-copy-code="${esc(code)}">Code: ${esc(code)}</button>
          <a class="rmp-other-claim-btn" href="${esc(safeClaim)}"${isExternal ? ' target="_blank" rel="noopener noreferrer sponsored"' : ""}>Claim Offer &rarr;</a>
        </div>
      </article>
    `;
  }).join("");

  let index = 0;
  function syncSlider() {
    const perView = cardsPerView();
    const maxIdx = Math.max(0, offers.length - perView);
    if (index > maxIdx) index = maxIdx;
    const firstCard = track.querySelector(".rmp-other-offer-card");
    const cardWidth = firstCard ? firstCard.getBoundingClientRect().width : 0;
    const gap = 16;
    track.style.transform = `translate3d(-${index * (cardWidth + gap)}px, 0, 0)`;
    if (prevBtn) prevBtn.disabled = index <= 0;
    if (nextBtn) nextBtn.disabled = index >= maxIdx;
  }

  prevBtn?.addEventListener("click", () => {
    index = Math.max(0, index - 1);
    syncSlider();
  });
  nextBtn?.addEventListener("click", () => {
    const maxIdx = Math.max(0, offers.length - cardsPerView());
    index = Math.min(maxIdx, index + 1);
    syncSlider();
  });
  window.addEventListener("resize", syncSlider);
  requestAnimationFrame(syncSlider);

  track.querySelectorAll("[data-copy-code]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const code = btn.dataset.copyCode || "RMP";
      try { await navigator.clipboard.writeText(code); } catch (_) {}
      const orig = btn.textContent;
      btn.classList.add("is-copied");
      btn.textContent = `Copied ${code}!`;
      setTimeout(() => {
        btn.classList.remove("is-copied");
        btn.textContent = orig;
      }, 1500);
    });
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", mountOtherFirmOffers, { once: true });
} else {
  mountOtherFirmOffers();
}
