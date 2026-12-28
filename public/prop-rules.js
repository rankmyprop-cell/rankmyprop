import { getFirmsByType, slugify } from "./firms-service.js";
import { DEFAULT_BEST_FIRMS, DEFAULT_LISTED_FIRMS } from "./firms-data.js";

const $ = (selector) => document.querySelector(selector);
const escapeHtml = (value = "") => String(value).replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;",
}[char]));
const clean = (value) => {
  const str = String(value ?? "").trim();
  if (/^publish\s+the\s+/i.test(str)) return "";
  return str;
};
const published = (value) => clean(value) || "Not published";
const safeLink = (value = "") => {
  const href = clean(value);
  if (!href) return "#";
  if (/^(https?:\/\/|\/)/i.test(href)) return href;
  return `https://${href}`;
};
const assetUrl = (value = "") => {
  const source = clean(value);
  if (!source) return "";
  if (/^(https?:\/\/|\/|data:|blob:)/i.test(source)) return source;
  return `/${source.replace(/^\.?\//, "")}`;
};
const humanize = (value = "") => clean(value).replace(/[-_]+/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
const initials = (name = "") => clean(name).split(/\s+/).map((part) => part[0]).join("").slice(0, 3).toUpperCase() || "RMP";

function firmSlugFromLocation() {
  const parts = location.pathname.split("/").filter(Boolean);
  const params = new URLSearchParams(location.search);
  return slugify(parts[0] === "prop-firm-rules" && parts[1] ? decodeURIComponent(parts[1]) : (params.get("firm") || ""));
}

function programSlugFromLocation() {
  const parts = location.pathname.split("/").filter(Boolean);
  const params = new URLSearchParams(location.search);
  return slugify(parts[0] === "prop-firm-rules" && parts[2] ? decodeURIComponent(parts[2]) : (params.get("program") || ""));
}

async function loadAllFirms() {
  const listed = await getFirmsByType("listed", { surface: "rules" });
  const best = [];
  const fallbackLogos = new Map([...DEFAULT_LISTED_FIRMS, ...DEFAULT_BEST_FIRMS].map((firm) => [slugify(firm.slug || firm.name), firm.logo]));
  const firms = new Map();
  [...listed, ...best].forEach((firm) => {
    const key = slugify(firm.slug || firm.name || firm.id);
    if (!key) return;
    const current = firms.get(key);
    const weight = (row) => (row.rulesPanelData ? 4 : 0) + (row.challengesPanelData ? 3 : 0) + (row.logo ? 1 : 0);
    if (!current || weight(firm) >= weight(current)) firms.set(key, {
      ...current,
      ...firm,
      logo: clean(firm.logo) || clean(current?.logo) || clean(fallbackLogos.get(key)),
      slug: key,
    });
  });
  return [...firms.values()].sort((a, b) => Number(a.ranking || 9999) - Number(b.ranking || 9999) || a.name.localeCompare(b.name));
}

function logoMarkup(firm, className = "firm-logo") {
  const name = escapeHtml(firm.name);
  const logo = assetUrl(firm.logo);
  return `<span class="${className}">${logo ? `<img src="${escapeHtml(logo)}" alt="${name} logo" loading="lazy" onerror="this.parentElement.textContent='${escapeHtml(initials(firm.name))}'">` : escapeHtml(initials(firm.name))}</span>`;
}

function programRows(firm) {
  const sourceRules = firm.rulesPanelData?.programRules || {};
  const migratedModelSlugs = slugify(firm.slug || firm.name) === "finotive-funding"
    ? ["instant-standard", "1-step-challenge", "instant-lite"]
    : [];
  const savedModelSlugs = Array.isArray(firm.rulesPanelData?.modelSlugs) && firm.rulesPanelData.modelSlugs.length
    ? firm.rulesPanelData.modelSlugs.map(slugify)
    : (migratedModelSlugs.length ? migratedModelSlugs : Object.keys(sourceRules));
  const savedPrograms = savedModelSlugs.map((key) => [key, sourceRules[key]]).filter(([, value]) => value).map(([key, value]) => ({
    program: value?.program || value?.name || key,
    ...(value || {}),
  })).filter((program) => Boolean(slugify(programName(program))));
  // Once the admin has authored account-model blocks, they are the complete
  // public rulebook. Never mix historical evaluation/challenge defaults in.
  if (savedPrograms.length) return savedPrograms;
  const fromPanel = Array.isArray(firm.challengesPanelData?.programs) ? firm.challengesPanelData.programs : [];
  const fromEvaluation = Array.isArray(firm.evaluationPrograms) ? firm.evaluationPrograms : [];
  const rows = fromPanel.length ? fromPanel : fromEvaluation;
  return rows.length ? rows : [{ program: firm.ruleModel || "All published programs" }];
}

async function loadFirmForRoute(slug) {
  if (!slug) return null;
  try {
    const pathname = location.pathname.startsWith("/prop-firm-rules/") ? location.pathname : "/firm-rules";
    const search = location.pathname.startsWith("/prop-firm-rules/") ? location.search : `?firm=${encodeURIComponent(slug)}`;
    const response = await fetch(`/api/public-page-content?pathname=${encodeURIComponent(pathname)}&search=${encodeURIComponent(search)}&includeFirm=1`, { cache: "no-store", headers: { "Cache-Control": "no-cache" } });
    const payload = await response.json();
    if (response.ok && payload?.firm) return { ...payload.firm, slug: slugify(payload.firm.slug || slug) };
  } catch (_) {
    // The directory loader below remains a safe fallback if the fresh endpoint is unavailable.
  }
  return null;
}

function programRulesFor(firm, program) {
  const source = firm.rulesPanelData?.programRules;
  if (!source || typeof source !== "object") return null;
  const requestedSlug = programSlugFromLocation();
  const candidateNames = [
    requestedSlug,
    slugify(programName(program)),
  ].filter(Boolean);
  for (const [key, value] of Object.entries(source)) {
    const normalized = slugify(String(key || "")) || slugify(String(value?.slug || value?.program || value?.title || ""));
    if (candidateNames.includes(normalized)) return value;
  }
  return null;
}

function field(object, aliases) {
  if (!object || typeof object !== "object") return "";
  const normalized = new Map(Object.entries(object).map(([key, value]) => [key.toLowerCase().replace(/[^a-z0-9]/g, ""), value]));
  for (const alias of aliases) {
    const value = normalized.get(alias.toLowerCase().replace(/[^a-z0-9]/g, ""));
    if (value !== undefined && value !== null && clean(value)) return Array.isArray(value) ? value.join(", ") : clean(value);
  }
  return "";
}

function programName(program, index = 0) {
  return field(program, ["program", "name", "title", "challenge", "accountType", "model"]) || `Program ${index + 1}`;
}

function metricsFor(firm, program) {
  const savedRules = new Map((programRulesFor(firm, program)?.rules || []).map((rule) => [
    String(rule?.title || "").toLowerCase().replace(/[^a-z0-9]/g, ""), clean(rule?.text),
  ]));
  const saved = (...aliases) => {
    for (const alias of aliases) {
      const normalizedAlias = String(alias).toLowerCase().replace(/[^a-z0-9]/g, "");
      const value = savedRules.get(normalizedAlias);
      if (value) return value;
      for (const [key, candidate] of savedRules.entries()) {
        if (candidate && (key.endsWith(normalizedAlias) || key.includes(normalizedAlias))) return candidate;
      }
    }
    return "";
  };
  return [
    ["Profit target", saved("profit target") || field(program, ["target", "profitTarget", "phase1", "phaseOneTarget"]) || field(firm, ["profitTarget"]), "Evaluation objective"],
    ["Daily loss", saved("daily loss", "daily drawdown") || field(program, ["dailyLoss", "dailyDrawdown", "dailyLossLimit"]) || firm.dailyDrawdown, "Daily breach limit"],
    ["Max drawdown", saved("maximum drawdown", "max drawdown", "maximum overall loss", "overall loss", "maximum loss") || field(program, ["maxDrawdown", "overallDrawdown", "maximumLoss"]) || firm.maxDrawdown, "Overall loss limit"],
    ["Minimum days", saved("minimum trading days", "minimum days", "payout days", "funded payout days") || field(program, ["minimumDays", "minTradingDays", "tradingDays"]) || firm.cardMetrics?.minTradingDays, "Required activity"],
    ["Profit split", saved("profit split") || field(program, ["split", "profitSplit", "payoutSplit"]) || firm.payoutModel, "Trader share"],
    ["Time limit", saved("time limit", "trading period") || field(program, ["timeLimit", "duration", "challengeDuration"]) || firm.cardMetrics?.timeLimit, "Completion window"],
  ];
}

function cardMetric(firm, label) {
  const lower = label.toLowerCase();
  if (lower.includes("daily")) return firm.dailyDrawdown;
  if (lower.includes("max")) return firm.maxDrawdown;
  if (lower.includes("program")) return `${programRows(firm).length} option${programRows(firm).length === 1 ? "" : "s"}`;
  return "";
}

function programRuleRows(firm, program) {
  const rows = [];
  const add = (title, text) => {
    const value = clean(text);
    if (!value || value === "Not published" || value.toLowerCase() === "none") return;
    rows.push({ title: clean(title) || "Rule", text: value });
  };
  const programRuleSet = programRulesFor(firm, program);
  if (programRuleSet) {
    const saved = Array.isArray(programRuleSet.rules) ? programRuleSet.rules : [];
    saved.forEach((rule) => add(field(rule, ["title", "label", "name"]) || "Rule", field(rule, ["text", "value", "description"])));
    // Admin-written rules are authoritative for an account model. Do not mix
    // stale evaluation/default rows into a model that already has its rulebook.
    if (saved.length) return rows;
  }
  add("Profit target", field(program, ["target", "profitTarget", "phase1", "phaseOneTarget"]));
  add("Daily loss", field(program, ["dailyLoss", "dailyDrawdown", "dailyLossLimit"]) || firm.dailyDrawdown);
  add("Maximum drawdown", field(program, ["maxDrawdown", "overallDrawdown", "maximumLoss"]) || firm.maxDrawdown);
  add("Minimum trading days", field(program, ["minimumDays", "minTradingDays", "tradingDays"]) || firm.cardMetrics?.minTradingDays);
  add("Profit split", field(program, ["split", "profitSplit", "payoutSplit"]) || firm.payoutModel);
  add("Time limit", field(program, ["timeLimit", "duration", "challengeDuration"]) || firm.cardMetrics?.timeLimit);
  const features = Array.isArray(program?.features) ? program.features : [];
  features.forEach((feature) => {
    if (feature && typeof feature === "object") add(field(feature, ["title", "label", "name"]), field(feature, ["text", "value", "description"]));
    else {
      const [title, ...rest] = clean(feature).split(":");
      add(rest.length ? title : "Program condition", rest.length ? rest.join(":") : title);
    }
  });
  ruleSectionsFor(firm).forEach((section) => section.rules.forEach((rule) => {
    add(field(rule, ["title", "label", "name"]), field(rule, ["text", "value", "description"]));
  }));
  const seen = new Set();
  return rows.filter((row) => {
    const key = `${row.title}|${row.text}`.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function firmRuleCategory(firm) {
  const marketsText = (firm.markets || []).join(" ").toLowerCase();
  const programsText = programRows(firm).map((p) => programName(p)).join(" ").toLowerCase();
  const fullText = JSON.stringify({
    rules: firm.rulesPanelData || {},
    conditions: firm.tradingConditions || [],
    markets: firm.markets || [],
    model: firm.ruleModel || "",
  }).toLowerCase();
  return {
    cfd: /forex|cfd|indices|commodit/.test(`${marketsText} ${fullText}`),
    futures: /futures/.test(`${marketsText} ${fullText}`),
    crypto: /crypto/.test(`${marketsText} ${fullText}`),
    instant: /instant/.test(`${programsText} ${fullText}`),
    detailed: Boolean(firm.rulesPanelData && (Object.keys(firm.rulesPanelData?.programRules || {}).length || Object.keys(firm.rulesPanelData?.sections || {}).length)),
  };
}

function firmCard(firm) {
  const programs = programRows(firm);
  const first = programs[0] || {};
  const metrics = new Map(metricsFor(firm, first).map(([label, val]) => [label.toLowerCase(), clean(val)]));
  const score = Number(firm.score || 0);
  const reviewCount = Math.max(0, Number(firm.reviewCount || 0));
  const encodedSlug = encodeURIComponent(firm.slug);
  const marketLabel = (firm.markets && firm.markets.length ? firm.markets[0] : "Prop Firm");
  const splitHeadline = metrics.get("profit split") || clean(firm.payoutModel) || `${programs.length} Model${programs.length === 1 ? "" : "s"}`;
  const starsText = score > 0 ? "★".repeat(Math.round(score)) + "☆".repeat(5 - Math.round(score)) : "☆☆☆☆☆";
  const ratingHtml = score > 0
    ? `<span class="stars">${starsText}</span><strong>${score.toFixed(1)}</strong><span>(${reviewCount} review${reviewCount === 1 ? "" : "s"})</span>`
    : `<span class="stars">☆☆☆☆☆</span><span>Not published</span>`;
  const logo = assetUrl(firm.logo);
  return `
    <article class="rule-firm-card">
      <div class="rule-card-banner">
        <span class="rule-banner-pill">${escapeHtml(marketLabel)} · ${programs.length} model${programs.length === 1 ? "" : "s"}</span>
        <div class="rule-banner-headline">${escapeHtml(splitHeadline)}</div>
        <a class="rule-logo-float" href="/prop-firm-rules/${encodedSlug}" aria-label="Explore ${escapeHtml(firm.name)} rules">
          ${logo ? `<img src="${escapeHtml(logo)}" alt="${escapeHtml(firm.name)} logo" loading="lazy" onerror="this.parentElement.textContent='${escapeHtml(initials(firm.name))}'">` : escapeHtml(initials(firm.name))}
        </a>
      </div>
      <div class="rule-card-body">
        <h3><a href="/prop-firm-rules/${encodedSlug}">${escapeHtml(firm.name)}</a></h3>
        <div class="rule-card-rating">${ratingHtml}</div>
        <div class="rule-model-chips">
          ${programs.slice(0, 3).map((p, i) => `<span class="rule-model-chip">${escapeHtml(programName(p, i))}</span>`).join("")}
          ${programs.length > 3 ? `<span class="rule-model-chip">+${programs.length - 3} more</span>` : ""}
        </div>
        <div class="rule-metrics-mini">
          <div><span>Profit target</span><strong>${escapeHtml(published(metrics.get("profit target")))}</strong></div>
          <div><span>Daily loss</span><strong>${escapeHtml(published(metrics.get("daily loss")))}</strong></div>
          <div><span>Max drawdown</span><strong>${escapeHtml(published(metrics.get("max drawdown")))}</strong></div>
          <div><span>Min days</span><strong>${escapeHtml(published(metrics.get("minimum days")))}</strong></div>
        </div>
        <div class="rule-card-actions">
          <a class="rule-explore-btn" href="/prop-firm-rules/${encodedSlug}">Explore rules &rarr;</a>
          ${firm.showFirmProfile !== false ? `<a class="rule-secondary-btn" href="/prop-firms/${encodedSlug}">Firm</a>` : ""}
        </div>
      </div>
    </article>`;
}

function firmCardSkeleton() {
  return `<article class="rule-firm-card is-skeleton" aria-hidden="true">
    <div class="skeleton-brand"><i></i><span></span><b></b></div>
    <div class="skeleton-line is-wide"></div>
    <div class="skeleton-line"></div>
    <div class="skeleton-panel"><i></i><i></i><i></i></div>
    <div class="skeleton-actions"><i></i><i></i><i></i></div>
  </article>`;
}

function bindFaqList(list) {
  list?.querySelectorAll(".faq-item").forEach((item) => {
    item.querySelector("button")?.addEventListener("click", () => {
      const wasOpen = item.classList.contains("is-open");
      list.querySelectorAll(".faq-item").forEach((row) => {
        row.classList.remove("is-open");
        row.querySelector("button")?.setAttribute("aria-expanded", "false");
      });
      if (!wasOpen) {
        item.classList.add("is-open");
        item.querySelector("button")?.setAttribute("aria-expanded", "true");
      }
    });
  });
}

async function initHub() {
  const grid = $("#rulesFirmGrid");
  const count = $("#rulesCount");
  const empty = $("#rulesEmpty");
  const search = $("#rulesSearch");
  const filters = $("#rulesFilters");
  const sortSelect = $("#rulesSort");
  const total = $("#rulesTotal");
  const modelTotal = $("#rulesModelCount");
  const pagination = $("#rulesPagination");
  const pageSize = 12;
  let page = 1;
  let activeFilter = "all";
  let activeSort = "recommended";
  if (!grid.querySelector(".rule-firm-card:not(.is-skeleton)")) {
    grid.innerHTML = Array.from({ length: 6 }, firmCardSkeleton).join("");
  }
  bindFaqList($("#hubFaqList"));
  const firms = await loadAllFirms();
  if (modelTotal) {
    modelTotal.textContent = String(firms.reduce((sum, f) => sum + programRows(f).length, 0));
  }
  const render = () => {
    const query = clean(search.value).toLowerCase();
    const rows = firms.filter((firm) => {
      const matchesSearch = !query || `${firm.name} ${firm.country} ${(firm.markets || []).join(" ")} ${JSON.stringify(firm.rulesPanelData || {})}`.toLowerCase().includes(query);
      if (!matchesSearch) return false;
      if (activeFilter === "all") return true;
      return Boolean(firmRuleCategory(firm)[activeFilter]);
    });
    if (activeSort === "models") {
      rows.sort((a, b) => programRows(b).length - programRows(a).length || a.name.localeCompare(b.name));
    } else if (activeSort === "name") {
      rows.sort((a, b) => a.name.localeCompare(b.name));
    }
    const pages = Math.max(1, Math.ceil(rows.length / pageSize));
    page = Math.min(page, pages);
    const start = (page - 1) * pageSize;
    const visibleRows = rows.slice(start, start + pageSize);
    grid.innerHTML = visibleRows.map(firmCard).join("");
    grid.hidden = !rows.length;
    empty.hidden = Boolean(rows.length);
    count.textContent = rows.length
      ? `Showing ${start + 1}–${start + visibleRows.length} of ${rows.length} firm rulebooks`
      : "No firm rulebooks available";
    if (total) total.textContent = `${rows.length} Firms`;
    if (pagination) {
      pagination.hidden = pages <= 1 || !rows.length;
      pagination.innerHTML = pages > 1 ? `
        <button type="button" data-rule-page="${page - 1}" ${page === 1 ? "disabled" : ""} aria-label="Previous rulebook page">←</button>
        ${Array.from({ length: pages }, (_, index) => `<button type="button" data-rule-page="${index + 1}" class="${page === index + 1 ? "is-active" : ""}" aria-current="${page === index + 1 ? "page" : "false"}">${index + 1}</button>`).join("")}
        <button type="button" data-rule-page="${page + 1}" ${page === pages ? "disabled" : ""} aria-label="Next rulebook page">→</button>` : "";
    }
    grid.setAttribute("aria-busy", "false");
  };
  search.addEventListener("input", () => { page = 1; render(); });
  sortSelect?.addEventListener("change", () => { activeSort = sortSelect.value || "recommended"; page = 1; render(); });
  filters?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-rule-filter]");
    if (!button) return;
    activeFilter = button.dataset.ruleFilter || "all";
    page = 1;
    filters.querySelectorAll("button").forEach((item) => item.classList.toggle("is-active", item === button));
    render();
  });
  pagination?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-rule-page]");
    if (!button || button.disabled) return;
    page = Number(button.dataset.rulePage) || 1;
    render();
    $(".rules-directory")?.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  $("#clearRulesSearch")?.addEventListener("click", () => { search.value = ""; page = 1; render(); search.focus(); });
  render();
}

function fallbackRuleSections(firm) {
  const conditions = Array.isArray(firm.tradingConditions) ? firm.tradingConditions : [];
  const leverage = Array.isArray(firm.leverageRows) ? firm.leverageRows : [];
  return [
    {
      title: "Loss limits",
      desc: "The account-level risk boundaries currently recorded for this firm.",
      rules: [
        { title: "Daily loss", text: published(firm.dailyDrawdown) },
        { title: "Maximum drawdown", text: published(firm.maxDrawdown) },
      ],
    },
    {
      title: "Trading conditions",
      desc: "Published operating conditions and platform restrictions.",
      rules: conditions.length
        ? conditions.slice(0, 8).map((row) => ({ title: field(row, ["label", "title", "name"]) || "Condition", text: field(row, ["value", "text", "description"]) || "Not published" }))
        : [{ title: "Conditions", text: "Detailed trading conditions are not present in the current firm record." }],
    },
    {
      title: "Account structure",
      desc: "Funding and evaluation information available in the directory.",
      rules: [
        { title: "Rule model", text: published(firm.ruleModel) },
        { title: "Maximum funding", text: published(firm.maxFundingLimit) },
        { title: "Payout model", text: published(firm.payoutModel) },
      ],
    },
    {
      title: "Markets and leverage",
      desc: "The instruments and leverage rows published for this listing.",
      rules: [
        { title: "Markets", text: published((firm.markets || []).join(", ")) },
        ...leverage.slice(0, 5).map((row) => ({ title: field(row, ["label", "asset", "market"]) || "Leverage", text: field(row, ["value", "leverage"]) || "Not published" })),
      ],
    },
  ];
}

function ruleSectionsFor(firm) {
  const source = firm.rulesPanelData?.sections;
  if (!source || typeof source !== "object") return fallbackRuleSections(firm);
  const sections = Object.entries(source).map(([key, section]) => ({
    key,
    title: clean(section?.title) || humanize(key),
    desc: clean(section?.desc || section?.description),
    rules: Array.isArray(section?.rules) ? section.rules : [],
  })).filter((section) => {
    const name = `${section.key} ${section.title}`.toLowerCase().trim();
    return !/(^|\s)trading(\s|$)/.test(name) && (section.title || section.rules.length);
  });
  return sections.length ? sections : fallbackRuleSections(firm);
}

function renderMetrics(firm, program) {
  $("#ruleMetricGrid").innerHTML = metricsFor(firm, program).map(([label, value, note]) => `
    <article class="rule-metric"><span>${escapeHtml(label)}</span><strong title="${escapeHtml(published(value))}">${escapeHtml(published(value))}</strong><small>${escapeHtml(note)}</small></article>
  `).join("");
}

function renderSections(firm, program) {
  const rows = programRuleRows(firm, program);
  const name = programName(program);
  const sizesRaw = Array.isArray(program?.accountSizes) ? program.accountSizes
    : (Array.isArray(program?.plans) ? program.plans
      : (Array.isArray(program?.tiers) ? program.tiers : []));
  const sizesHtml = sizesRaw.length ? `
    <div class="rules-overview-table-wrap">
      <table class="rules-overview-table">
        <thead><tr><th>Account Size</th><th>Price</th><th>Profit Target</th><th>Daily DD</th><th>Max DD</th><th>Profit Split</th></tr></thead>
        <tbody>
          ${sizesRaw.map((s) => `<tr>
            <td><strong>${escapeHtml(published(s.size || s.accountSize || s.capital || s.label))}</strong></td>
            <td>${escapeHtml(published(s.price || s.fee || s.cost))}</td>
            <td>${escapeHtml(published(s.profitTarget || s.target || program?.target))}</td>
            <td>${escapeHtml(published(s.dailyDrawdown || s.dailyLoss || program?.dailyLoss || firm.dailyDrawdown))}</td>
            <td>${escapeHtml(published(s.maxDrawdown || s.overallDrawdown || program?.maxDrawdown || firm.maxDrawdown))}</td>
            <td>${escapeHtml(published(s.profitSplit || s.split || program?.split || firm.payoutModel))}</td>
          </tr>`).join("")}
        </tbody>
      </table>
    </div>` : "";
  $("#selectedProgramLabel").textContent = `${name} rule sheet`;
  $("#publishedRulesTitle").textContent = `${firm.name} · ${name}`;
  $("#publishedRulesDescription").textContent = `The published conditions below apply to the selected ${name} account record. Switch models above to compare the differences.`;
  $("#ruleSections").innerHTML = `
    ${sizesHtml}
    <article class="model-rule-sheet">
      <div class="model-rule-sheet-head">
        <span>${escapeHtml(name.toUpperCase())}</span>
        <strong>${rows.length} published checks</strong>
      </div>
      <ul class="model-rule-list">
        ${(rows.length ? rows : [{ title: "Rule information", text: "Not published in current firm record." }]).map((row) => `
          <li><i></i><p><strong>${escapeHtml(row.title)}:</strong> ${escapeHtml(row.text)}</p></li>
        `).join("")}
      </ul>
    </article>`;
}

function renderFaq(firm, selectedProgram) {
  const name = firm.name;
  const program = programName(selectedProgram);
  const ruleRows = programRuleRows(firm, selectedProgram);
  const preferred = ["Profit target", "Daily loss", "Maximum drawdown", "Minimum trading days", "Profit split", "Time limit", "News Trading", "Expert Advisors", "Copy Trading"];
  const selected = preferred
    .map((title) => ruleRows.find((row) => row.title.toLowerCase() === title.toLowerCase()))
    .filter(Boolean);
  const accountLabel = /(challenge|account|program)/i.test(program) ? program : `${program} challenge`;
  ruleRows.forEach((row) => {
    if (selected.length < 6 && !selected.includes(row)) selected.push(row);
  });
  const rows = selected.slice(0, 6).map((row) => {
    const normalizedTitle = row.title.toLowerCase();
    const question = normalizedTitle.includes("profit target")
      ? `What is the profit target for ${name} ${accountLabel}?`
      : normalizedTitle.includes("daily loss")
        ? `How does the daily loss limit work on ${name} ${program}?`
        : normalizedTitle.includes("drawdown")
          ? `What is the maximum drawdown for ${name} ${program}?`
          : `What is the ${row.title} rule for ${name} ${program}?`;
    return [
      question,
      `For the ${program} account, the current published record states: ${row.text}. Confirm the calculation method, account stage and any exception in the official ${name} terms before trading.`,
    ];
  });
  if (!rows.length) {
    rows.push([
      `Which rules apply to the ${name} ${program} account?`,
      `The current record does not contain a complete program breakdown. Confirm the ${program} limits directly in the official ${name} rulebook before checkout.`,
    ]);
  }
  $("#firmFaqLabel").textContent = `${program.toUpperCase()} RULE FAQ`;
  $("#firmFaqTitle").innerHTML = `Questions about ${escapeHtml(name)}<br><em>${escapeHtml(program)} rules.</em>`;
  $("#firmFaqIntro").textContent = `Program-specific answers based on the published ${program} rule record. Switch account models above to update this section.`;
  $("#firmFaqSupportTitle").textContent = `Check the ${program} terms.`;
  $("#firmFaqSupportText").textContent = `${name} can use different limits across its account models. Verify that every value matches the ${program} option selected at checkout.`;
  $("#firmFaqList").innerHTML = rows.map(([question, answer], index) => `
    <article class="faq-item${index === 0 ? " is-open" : ""}">
      <button type="button" aria-expanded="${index === 0}" aria-controls="firmFaqAnswer${index}">
        <span class="faq-number">${String(index + 1).padStart(2, "0")}</span>
        <strong>${escapeHtml(question)}</strong>
        <span class="faq-toggle" aria-hidden="true"><i></i><i></i></span>
      </button>
      <div class="faq-answer" id="firmFaqAnswer${index}"><div><p>${escapeHtml(answer)}</p></div></div>
    </article>`).join("");
  bindFaqList($("#firmFaqList"));
  return rows;
}

function setMeta(firm, program, faqRows) {
  const model = programName(program);
  const modelSlug = slugify(model);
  const requestedProgramSlug = programSlugFromLocation();
  const hasProgramRoute = Boolean(requestedProgramSlug);
  const title = hasProgramRoute
    ? `${firm.name} ${model} Rules 2026 | Trading Rules & Requirements`
    : `${firm.name} Prop Firm Rules: Drawdown & Restrictions (2026) | Rank My Prop`;
  const description = hasProgramRoute
    ? `Check ${firm.name} ${model} rules for 2026, including profit targets, daily loss, maximum drawdown, minimum trading days, profit split, payouts, news trading and other requirements.`
    : `Check ${firm.name} rules for 2026, including daily loss, maximum drawdown, profit targets, payout terms and trading restrictions.`;
  const canonical = `https://www.rankmyprop.in/prop-firm-rules/${encodeURIComponent(firm.slug)}${hasProgramRoute ? `/${encodeURIComponent(requestedProgramSlug || modelSlug)}` : ""}`;
  document.title = title;
  [
    ["meta[name='description']", description],
    ["meta[property='og:title']", title],
    ["meta[property='og:description']", description],
    ["meta[property='og:url']", canonical],
    ["meta[name='twitter:title']", title],
    ["meta[name='twitter:description']", description],
  ].forEach(([selector, value]) => {
    let node = document.querySelector(selector);
    if (!node) {
      node = document.createElement("meta");
      const match = selector.match(/\[(name|property)='([^']+)'\]/);
      if (match) node.setAttribute(match[1], match[2]);
      document.head.appendChild(node);
    }
    node.setAttribute("content", value);
  });
  document.querySelector("link[rel='canonical']")?.setAttribute("href", canonical);
  const schema = document.createElement("script");
  schema.type = "application/ld+json";
  schema.dataset.rulesSchema = "true";
  schema.textContent = JSON.stringify({
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "WebPage", name: title, description, url: canonical, isPartOf: { "@type": "WebSite", name: "Rank My Prop", url: "https://www.rankmyprop.in/" }, about: { "@type": "Organization", name: firm.name } },
      { "@type": "BreadcrumbList", itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: "https://www.rankmyprop.in/" },
        { "@type": "ListItem", position: 2, name: "Prop Firm Rules", item: "https://www.rankmyprop.in/prop-firm-rules" },
        { "@type": "ListItem", position: 3, name: hasProgramRoute ? `${firm.name} ${model} Rules` : `${firm.name} Rules`, item: canonical },
      ] },
      { "@type": "FAQPage", mainEntity: faqRows.map(([question, answer]) => ({ "@type": "Question", name: question, acceptedAnswer: { "@type": "Answer", text: answer } })) },
    ],
  });
  document.head.appendChild(schema);
}

async function initFirm() {
  // The selected program controls this page's hero and metadata after the
  // route-specific SSR bootstrap has hydrated the initial document.
  document.documentElement.dataset.rmpDynamicRouteContent = "true";
  document.body.classList.add("is-rules-loading");
  $("#programTabs").innerHTML = Array.from({ length: 4 }, () => '<i class="program-tab-skeleton"></i>').join("");
  $("#ruleMetricGrid").innerHTML = Array.from({ length: 6 }, () => '<i class="rule-metric-skeleton"></i>').join("");
  $("#ruleSections").innerHTML = '<div class="rule-sheet-skeleton"><i></i><i></i><i></i><i></i></div>';
  const slug = firmSlugFromLocation();
  if (slug) {
    const temporaryName = humanize(slug);
    $("#firmRulesHeading").innerHTML = `${escapeHtml(temporaryName)} <span>Rules Explained</span>`;
    $("#firmRulesIntro").textContent = `Review ${temporaryName} challenge limits and trading conditions by account type.`;
  }
  const directFirm = await loadFirmForRoute(slug);
  const firms = directFirm ? [] : await loadAllFirms();
  const firm = directFirm || firms.find((row) => slugify(row.slug || row.name || row.id) === slug);
  if (!firm) {
    document.body.classList.remove("is-rules-loading");
    $("#firmRulesHeading").innerHTML = `Firm rulebook <span>not found</span>`;
    $("#firmRulesIntro").textContent = "This firm is not present in the current published directory.";
    $("#programWorkspace").innerHTML = `<div class="rules-empty"><h3>Choose another firm from the rules directory.</h3><a class="read-rules" href="/prop-firm-rules">Browse prop firm rules</a></div>`;
    return;
  }

  const logo = $("#firmRulesLogo");
  if (logo) {
    logo.classList.remove("is-loading");
    logo.setAttribute("aria-hidden", "false");
    logo.innerHTML = clean(firm.logo)
      ? `<img src="${escapeHtml(assetUrl(firm.logo))}" alt="${escapeHtml(firm.name)} logo" onerror="this.parentElement.textContent='${escapeHtml(initials(firm.name))}'">`
      : escapeHtml(initials(firm.name));
  }

  const official = $("#officialRulesLink");
  official.href = safeLink(firm.website || firm.buyLink || firm.detailsLink || `/prop-firms/${firm.slug}`);
  $("#firmFaqOfficialLink").href = official.href;

  const programs = programRows(firm);
  const firmDetailLink = $("#firmDetailLink");
  if (firmDetailLink) {
    firmDetailLink.href = `/prop-firms/${encodeURIComponent(firm.slug)}`;
    firmDetailLink.hidden = firm.showFirmProfile === false;
  }
  const routeProgram = programSlugFromLocation();
  const matchedIndex = routeProgram ? programs.findIndex((program, index) => slugify(programName(program, index)) === routeProgram) : -1;
  let selectedIndex = routeProgram ? (matchedIndex >= 0 ? matchedIndex : 0) : -1;

  const renderOverview = () => {
    $("#selectedProgramLabel").textContent = "Firm overview & model comparison";
    $("#publishedRulesTitle").textContent = `${firm.name} · Overview`;
    $("#publishedRulesDescription").textContent = `Compare all ${programs.length} published account models for ${firm.name}, or switch to a dedicated model tab above for full rules and account sizes.`;
    $("#ruleMetricGrid").innerHTML = [
      ["Models offered", `${programs.length} model${programs.length === 1 ? "" : "s"}`, "Available programs"],
      ["Daily loss", published(firm.dailyDrawdown), "Published baseline"],
      ["Max drawdown", published(firm.maxDrawdown), "Overall limit"],
      ["Payout model", published(firm.payoutModel), "Profit split & cycle"],
      ["Max allocation", published(firm.maxFundingLimit), "Funding cap"],
      ["Markets", published((firm.markets || []).join(", ")), "Supported assets"],
    ].map(([label, value, note]) => `<article class="rule-metric"><span>${escapeHtml(label)}</span><strong title="${escapeHtml(value)}">${escapeHtml(value)}</strong><small>${escapeHtml(note)}</small></article>`).join("");

    const modelRowsHtml = programs.map((prog, idx) => {
      const m = new Map(metricsFor(firm, prog).map(([l, v]) => [l.toLowerCase(), published(v)]));
      const pName = programName(prog, idx);
      return `<tr>
        <td><strong>${escapeHtml(pName)}</strong></td>
        <td>${escapeHtml(m.get("profit target") || "Not published")}</td>
        <td>${escapeHtml(m.get("daily loss") || "Not published")}</td>
        <td>${escapeHtml(m.get("max drawdown") || "Not published")}</td>
        <td>${escapeHtml(m.get("profit split") || "Not published")}</td>
        <td><button type="button" class="rules-overview-model-btn" data-jump-program="${idx}">View rules &rarr;</button></td>
      </tr>`;
    }).join("");

    const firmSections = ruleSectionsFor(firm).map((sec) => `
      <article class="model-rule-sheet">
        <div class="model-rule-sheet-head"><span>${escapeHtml(sec.title.toUpperCase())}</span><strong>${sec.rules.length} checks</strong></div>
        <ul class="model-rule-list">
          ${(sec.rules.length ? sec.rules : [{ title: "Details", text: "Not published" }]).map((r) => `<li><i></i><p><strong>${escapeHtml(r.title || "Rule")}:</strong> ${escapeHtml(published(r.text))}</p></li>`).join("")}
        </ul>
      </article>`).join("");

    $("#ruleSections").innerHTML = `
      <div class="rules-overview-table-wrap">
        <table class="rules-overview-table">
          <thead><tr><th>Model</th><th>Profit Target</th><th>Daily Loss</th><th>Max Drawdown</th><th>Profit Split</th><th>Action</th></tr></thead>
          <tbody>${modelRowsHtml}</tbody>
        </table>
      </div>
      ${firmSections}`;
    $("#ruleSections").querySelectorAll("[data-jump-program]").forEach((btn) => {
      btn.addEventListener("click", () => {
        selectedIndex = Number(btn.dataset.jumpProgram) || 0;
        renderProgram({ updateUrl: true });
      });
    });
  };

  const renderProgram = ({ updateUrl = false } = {}) => {
    document.querySelectorAll(".program-tab").forEach((button) => {
      const idx = Number(button.dataset.programIndex);
      button.classList.toggle("is-active", idx === selectedIndex);
      button.setAttribute("aria-selected", String(idx === selectedIndex));
    });
    if (selectedIndex < 0) {
      if (updateUrl) history.pushState({ program: "" }, "", `/prop-firm-rules/${encodeURIComponent(firm.slug)}`);
      $("#programTitle").textContent = `${firm.name} Overview & Models`;
      $("#firmRulesHeading").innerHTML = `${escapeHtml(firm.name)} <span>Prop Firm Rules</span>`;
      $("#firmRulesIntro").textContent = firm.overviewShort || `Review ${firm.name} challenge models, drawdown limits, payout terms, and trading restrictions.`;
      renderOverview();
      const faqRows = renderFaq(firm, programs[0] || {});
      document.querySelector("script[data-rules-schema]")?.remove();
      setMeta(firm, programs[0] || {}, faqRows);
      return;
    }
    const selected = programs[selectedIndex];
    const model = programName(selected, selectedIndex);
    const modelSlug = slugify(model);
    if (updateUrl) {
      history.pushState({ program: modelSlug }, "", `/prop-firm-rules/${encodeURIComponent(firm.slug)}/${encodeURIComponent(modelSlug)}`);
    }
    const hasProgramRoute = Boolean(programSlugFromLocation());
    $("#programTitle").textContent = `${firm.name} ${model} conditions`;
    $("#firmRulesHeading").innerHTML = hasProgramRoute
      ? `${escapeHtml(firm.name)} ${escapeHtml(model)} Rules 2026: <span>Complete Trading Rules</span>`
      : `${escapeHtml(firm.name)} <span>${escapeHtml(model)} Rules</span>`;
    $("#firmRulesIntro").textContent = hasProgramRoute
      ? `Review the ${model} rules for ${firm.name}, including profit targets, daily loss limits, maximum drawdown, minimum trading days, profit split, trading restrictions, and payout conditions.`
      : `Review the ${model} rules for ${firm.name}, including profit targets, drawdown limits, trading permissions and payout conditions for this account model.`;
    renderMetrics(firm, selected);
    renderSections(firm, selected);
    const faqRows = renderFaq(firm, selected);
    document.querySelector("script[data-rules-schema]")?.remove();
    setMeta(firm, selected, faqRows);
  };
  $("#programTabs").innerHTML = [
    `<button class="program-tab${selectedIndex === -1 ? " is-active" : ""}" type="button" role="tab" aria-selected="${selectedIndex === -1}" data-program-index="-1">Overview</button>`,
    ...programs.map((program, index) => `<button class="program-tab${index === selectedIndex ? " is-active" : ""}" type="button" role="tab" aria-selected="${index === selectedIndex}" data-program-index="${index}">${escapeHtml(programName(program, index))}</button>`),
  ].join("");
  $("#programTabs").addEventListener("click", (event) => {
    const button = event.target.closest("[data-program-index]");
    if (!button) return;
    selectedIndex = Number(button.dataset.programIndex);
    renderProgram({ updateUrl: true });
  });
  window.addEventListener("popstate", () => {
    const nextProgram = programSlugFromLocation();
    const nextIndex = nextProgram ? programs.findIndex((program, index) => slugify(programName(program, index)) === nextProgram) : -1;
    selectedIndex = nextProgram ? (nextIndex >= 0 ? nextIndex : 0) : -1;
    renderProgram();
  });
  renderProgram();
  document.body.classList.remove("is-rules-loading");
}

const view = document.body.dataset.rulesView;
if (view === "hub") initHub().catch((error) => {
  console.error(error);
  $("#rulesCount").textContent = "Firm rules could not be loaded.";
  $("#rulesFirmGrid").setAttribute("aria-busy", "false");
});
if (view === "firm") initFirm().catch((error) => {
  console.error(error);
  $("#firmRulesIntro").textContent = "The published rule record could not be loaded. Please try again.";
});
