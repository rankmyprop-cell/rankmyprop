// Universal Firm JSON Schema, Validator, and Bidirectional Mapper for RankMyProp

export const UNIVERSAL_SCHEMA_VERSION = "1.0.0";

export const FIRM_INFO_KEYS = [
  "firm_name", "slug", "logo", "website", "buy_link", "headquarters", "founded_year",
  "ceo", "account_types", "available_platforms", "supported_instruments",
  "account_currencies", "payment_methods", "refund_policy", "general_description",
  "overview_title", "overview_short", "overview_long", "why_choose", "pros", "cons",
  "restricted_countries", "country", "promo_text"
];

export const CHALLENGE_KEYS = [
  "challenge_name", "challenge_type", "phases", "account_sizes", "account_price",
  "profit_target", "daily_loss_limit", "maximum_loss_limit", "drawdown_type",
  "drawdown_calculation", "minimum_trading_days", "maximum_trading_days",
  "minimum_profitable_days", "maximum_trading_period", "leverage", "profit_split",
  "scaling_plan", "challenge_reset_options", "free_retry_conditions",
  "features", "phase1", "phase2", "allocation", "model_rules"
];

export const TRADING_RULE_KEYS = [
  "news_trading", "weekend_holding", "overnight_holding", "expert_advisors",
  "copy_trading", "hedging", "martingale", "grid_trading", "high_frequency_trading",
  "arbitrage", "latency_trading", "vpn_vps_restrictions", "ip_restrictions",
  "lot_size_restrictions", "maximum_open_positions", "maximum_risk_per_trade",
  "consistency_rules", "best_day_rules", "minimum_trade_duration", "prohibited_strategies"
];

export const DRAWDOWN_RULE_KEYS = [
  "daily_drawdown_percentage", "maximum_drawdown_percentage", "static_drawdown",
  "trailing_drawdown", "balance_based_drawdown", "equity_based_drawdown",
  "initial_balance_calculation", "high_water_mark", "daily_reset_time",
  "time_zone", "floating_loss_treatment", "breach_conditions", "drawdown_examples"
];

export const PAYOUT_RULE_KEYS = [
  "first_payout_eligibility", "payout_frequency", "minimum_payout_amount",
  "maximum_payout_amount", "profit_split", "withdrawal_methods",
  "payout_processing_time", "payout_consistency", "minimum_profitable_days",
  "payout_caps", "kyc_requirements", "payout_denial_conditions", "first_payout_restrictions"
];

export const ADDITIONAL_RULE_KEYS = [
  "dormancy_policy", "inactivity_period", "account_termination", "refund_conditions",
  "restricted_countries", "kyc_policy", "multiple_account_policy", "ip_device_policy",
  "account_merging", "breach_consequences", "special_conditions"
];

const KNOWN_TOP_KEYS = new Set([
  "schema_version", "mode", "firm_info", "challenges", "challenge_stats",
  "rules", "trading_rules", "drawdown_rules", "payout_rules", "additional_rules",
  "program_rules", "sections", "violations", "important_note",
  "spreads", "announcements", "custom_rules", "unknown_fields", "source_verification"
]);

function isPlainObject(v) {
  return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}

function slugify(value = "") {
  return String(value || "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

function hasVal(v) {
  if (v === null || v === undefined) return false;
  if (typeof v === "string") return v.trim().length > 0;
  if (Array.isArray(v)) return v.length > 0;
  if (isPlainObject(v)) return Object.values(v).some(hasVal);
  return true;
}

function toStr(v) {
  if (v === null || v === undefined) return "";
  if (Array.isArray(v)) return v.map(toStr).filter(Boolean).join(", ");
  if (isPlainObject(v)) {
    if (hasVal(v.summary)) return String(v.summary).trim();
    if (hasVal(v.value)) return String(v.value).trim();
    if (hasVal(v.rule)) return String(v.rule).trim();
    const vals = Object.values(v).map((x) => (x == null ? "" : String(x).trim())).filter(Boolean);
    if (!vals.length) return "";
    return vals[0];
  }
  const str = String(v).trim();
  if (str === "{}" || str === "[]" || str === "[object Object]") return "";
  return str;
}

function cleanCardVal(v) {
  const s = toStr(v);
  if (!s || /^(not specified|n\/a|na|null|undefined)$/i.test(s)) return "";
  return s;
}

function compactPctRange(v) {
  const raw = cleanCardVal(v);
  if (!raw) return "";
  if (raw.length <= 16 && !/[()]/.test(raw)) return raw;
  const nums = [...raw.matchAll(/(\d+(?:\.\d+)?)\s*%/g)].map((m) => Number(m[1])).filter(Number.isFinite);
  if (nums.length >= 2) {
    const min = Math.min(...nums);
    const max = Math.max(...nums);
    return min === max ? `${min}%` : `${min}% – ${max}%`;
  }
  if (nums.length === 1) return `${nums[0]}%`;
  return raw.replace(/\s*\([^)]*\)/g, "").trim();
}

function toArray(v) {
  if (Array.isArray(v)) return v.filter((x) => x !== null && x !== undefined && String(x).trim() !== "");
  if (typeof v === "string") return v.split(/[,\n]+/).map((s) => s.trim()).filter(Boolean);
  return [];
}

function labelFromKey(key = "") {
  return String(key || "")
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function countNonNullFields(obj) {
  if (!isPlainObject(obj)) return 0;
  return Object.values(obj).filter(hasVal).length;
}

function collectUnknownKeys(obj, knownSet, prefix = "") {
  const unknown = {};
  if (!isPlainObject(obj)) return unknown;
  for (const [k, v] of Object.entries(obj)) {
    if (!knownSet.has(k)) {
      unknown[prefix ? `${prefix}.${k}` : k] = v;
    }
  }
  return unknown;
}

/**
 * Normalizes legacy or universal JSON input into a canonical Universal structure.
 */
export function normalizeUniversalInput(raw, expectedMode = "all_in_one") {
  if (!isPlainObject(raw) && !Array.isArray(raw)) {
    throw new Error("JSON root must be an object (or array of challenges in Challenge mode).");
  }

  // Legacy array of challenges support
  if (Array.isArray(raw)) {
    return {
      schema_version: UNIVERSAL_SCHEMA_VERSION,
      mode: "challenges",
      challenges: raw,
      challenge_stats: [],
      custom_rules: [],
      unknown_fields: {},
      source_verification: {}
    };
  }

  // Legacy challengesPanelData support ({ programs, stats })
  if (expectedMode === "challenges" && Array.isArray(raw.programs) && !Array.isArray(raw.challenges)) {
    const unknown = collectUnknownKeys(raw, new Set(["programs", "stats", "schema_version", "mode", "source_verification", "unknown_fields"]));
    return {
      schema_version: UNIVERSAL_SCHEMA_VERSION,
      mode: "challenges",
      challenges: raw.programs,
      challenge_stats: Array.isArray(raw.stats) ? raw.stats : [],
      custom_rules: Array.isArray(raw.custom_rules) ? raw.custom_rules : [],
      unknown_fields: { ...(isPlainObject(raw.unknown_fields) ? raw.unknown_fields : {}), ...unknown },
      source_verification: isPlainObject(raw.source_verification) ? raw.source_verification : {}
    };
  }

  // Legacy rulesPanelData support ({ sections, programRules, violations, importantNote })
  if (expectedMode === "rules" && !raw.rules && !raw.trading_rules && (raw.sections || raw.programRules)) {
    const unknown = collectUnknownKeys(raw, new Set(["sections", "programRules", "modelSlugs", "violations", "importantNote", "custom_rules", "unknown_fields", "source_verification"]));
    return {
      schema_version: UNIVERSAL_SCHEMA_VERSION,
      mode: "rules",
      rules: {
        trading_rules: {},
        drawdown_rules: {},
        payout_rules: {},
        additional_rules: {}
      },
      program_rules: isPlainObject(raw.programRules) ? raw.programRules : {},
      sections: isPlainObject(raw.sections) ? raw.sections : {},
      violations: Array.isArray(raw.violations) ? raw.violations : [],
      important_note: isPlainObject(raw.importantNote) ? raw.importantNote : {},
      custom_rules: Array.isArray(raw.custom_rules) ? raw.custom_rules : [],
      unknown_fields: { ...(isPlainObject(raw.unknown_fields) ? raw.unknown_fields : {}), ...unknown },
      source_verification: isPlainObject(raw.source_verification) ? raw.source_verification : {}
    };
  }

  const rulesBlock = isPlainObject(raw.rules) ? raw.rules : {};
  const normalized = {
    schema_version: String(raw.schema_version || UNIVERSAL_SCHEMA_VERSION),
    mode: String(raw.mode || expectedMode || "all_in_one"),
    firm_info: isPlainObject(raw.firm_info) ? raw.firm_info : undefined,
    challenges: Array.isArray(raw.challenges) ? raw.challenges : undefined,
    challenge_stats: Array.isArray(raw.challenge_stats) ? raw.challenge_stats : undefined,
    rules: (isPlainObject(raw.rules) || isPlainObject(raw.trading_rules) || isPlainObject(raw.drawdown_rules) || isPlainObject(raw.payout_rules) || isPlainObject(raw.additional_rules))
      ? {
          trading_rules: isPlainObject(rulesBlock.trading_rules) ? rulesBlock.trading_rules : (isPlainObject(raw.trading_rules) ? raw.trading_rules : {}),
          drawdown_rules: isPlainObject(rulesBlock.drawdown_rules) ? rulesBlock.drawdown_rules : (isPlainObject(raw.drawdown_rules) ? raw.drawdown_rules : {}),
          payout_rules: isPlainObject(rulesBlock.payout_rules) ? rulesBlock.payout_rules : (isPlainObject(raw.payout_rules) ? raw.payout_rules : {}),
          additional_rules: isPlainObject(rulesBlock.additional_rules) ? rulesBlock.additional_rules : (isPlainObject(raw.additional_rules) ? raw.additional_rules : {})
        }
      : undefined,
    program_rules: isPlainObject(raw.program_rules) ? raw.program_rules : (isPlainObject(rulesBlock.program_rules) ? rulesBlock.program_rules : undefined),
    sections: isPlainObject(raw.sections) ? raw.sections : (isPlainObject(rulesBlock.sections) ? rulesBlock.sections : undefined),
    violations: Array.isArray(raw.violations) ? raw.violations : (Array.isArray(rulesBlock.violations) ? rulesBlock.violations : undefined),
    important_note: isPlainObject(raw.important_note) ? raw.important_note : (isPlainObject(rulesBlock.important_note) ? rulesBlock.important_note : undefined),
    spreads: isPlainObject(raw.spreads) ? raw.spreads : undefined,
    announcements: isPlainObject(raw.announcements) ? raw.announcements : undefined,
    custom_rules: Array.isArray(raw.custom_rules) ? raw.custom_rules : (Array.isArray(rulesBlock.custom_rules) ? rulesBlock.custom_rules : []),
    source_verification: isPlainObject(raw.source_verification) ? raw.source_verification : {},
    unknown_fields: isPlainObject(raw.unknown_fields) ? { ...raw.unknown_fields } : {}
  };

  // Capture any unknown keys at top-level and inside known sections so nothing is silently dropped
  Object.assign(normalized.unknown_fields, collectUnknownKeys(raw, KNOWN_TOP_KEYS));
  if (normalized.firm_info) {
    Object.assign(normalized.unknown_fields, collectUnknownKeys(normalized.firm_info, new Set(FIRM_INFO_KEYS), "firm_info"));
  }
  if (normalized.rules) {
    Object.assign(normalized.unknown_fields, collectUnknownKeys(normalized.rules.trading_rules, new Set(TRADING_RULE_KEYS), "trading_rules"));
    Object.assign(normalized.unknown_fields, collectUnknownKeys(normalized.rules.drawdown_rules, new Set(DRAWDOWN_RULE_KEYS), "drawdown_rules"));
    Object.assign(normalized.unknown_fields, collectUnknownKeys(normalized.rules.payout_rules, new Set(PAYOUT_RULE_KEYS), "payout_rules"));
    Object.assign(normalized.unknown_fields, collectUnknownKeys(normalized.rules.additional_rules, new Set(ADDITIONAL_RULE_KEYS), "additional_rules"));
  }
  if (Array.isArray(normalized.challenges)) {
    const knownChallengeSet = new Set(CHALLENGE_KEYS);
    normalized.challenges.forEach((ch, idx) => {
      if (isPlainObject(ch)) {
        Object.assign(normalized.unknown_fields, collectUnknownKeys(ch, knownChallengeSet, `challenges[${idx}]`));
      }
    });
  }

  return normalized;
}

/**
 * Validates JSON text + produces complete diagnostics (missing, unknown, duplicates, conflicts, summary).
 */
export function validateAndAnalyzeUniversalJson(jsonText, mode = "all_in_one") {
  const txt = String(jsonText || "").trim();
  if (!txt) {
    return {
      ok: false,
      syntaxError: "JSON editor is empty. Paste valid JSON before validating or saving.",
      normalized: null,
      summary: null
    };
  }

  let parsed;
  try {
    parsed = JSON.parse(txt);
  } catch (err) {
    return {
      ok: false,
      syntaxError: `JSON Syntax Error: ${err.message}`,
      normalized: null,
      summary: null
    };
  }

  let normalized;
  try {
    normalized = normalizeUniversalInput(parsed, mode);
  } catch (err) {
    return {
      ok: false,
      syntaxError: err.message || "Invalid JSON structure.",
      normalized: null,
      summary: null
    };
  }

  const missingFields = [];
  let totalFieldsDetected = 0;
  let totalFieldsMapped = 0;

  if (mode === "all_in_one" || normalized.firm_info) {
    const fi = normalized.firm_info || {};
    const c = countNonNullFields(fi);
    totalFieldsDetected += c;
    totalFieldsMapped += c;
    for (const reqKey of ["firm_name", "website", "available_platforms", "general_description"]) {
      if (!hasVal(fi[reqKey])) missingFields.push(`firm_info.${reqKey}`);
    }
  }

  const challenges = Array.isArray(normalized.challenges) ? normalized.challenges : [];
  const duplicateChallenges = [];
  const seenChallenges = new Set();
  if (mode === "challenges" || mode === "all_in_one") {
    if (!challenges.length && mode === "challenges") {
      missingFields.push("challenges (at least 1 challenge recommended)");
    }
    challenges.forEach((ch, idx) => {
      if (!isPlainObject(ch)) return;
      const c = countNonNullFields(ch);
      totalFieldsDetected += c;
      totalFieldsMapped += c;
      const name = toStr(ch.challenge_name || ch.program || ch.name || `Challenge ${idx + 1}`);
      const type = toStr(ch.challenge_type || ch.phases || "");
      const sig = `${slugify(name)}::${slugify(type)}`;
      if (sig !== "::") {
        if (seenChallenges.has(sig)) duplicateChallenges.push(`${name}${type ? ` (${type})` : ""}`);
        seenChallenges.add(sig);
      }
      if (!hasVal(ch.challenge_name || ch.program || ch.name)) missingFields.push(`challenges[${idx}].challenge_name`);
      if (!hasVal(ch.profit_target || ch.target || ch.phase1)) missingFields.push(`challenges[${idx}].profit_target`);
      if (!hasVal(ch.daily_loss_limit || ch.dailyLoss)) missingFields.push(`challenges[${idx}].daily_loss_limit`);
      if (!hasVal(ch.maximum_loss_limit || ch.maxDrawdown)) missingFields.push(`challenges[${idx}].maximum_loss_limit`);
    });
  }

  if (mode === "rules" || mode === "all_in_one") {
    const r = normalized.rules || {};
    const sections = [
      ["trading_rules", r.trading_rules, ["news_trading", "weekend_holding", "expert_advisors", "copy_trading"]],
      ["drawdown_rules", r.drawdown_rules, ["daily_drawdown_percentage", "maximum_drawdown_percentage", "drawdown_type" in (r.drawdown_rules || {}) ? "drawdown_type" : "static_drawdown"]],
      ["payout_rules", r.payout_rules, ["first_payout_eligibility", "payout_frequency", "profit_split"]],
      ["additional_rules", r.additional_rules, ["restricted_countries", "kyc_policy"]]
    ];
    sections.forEach(([secName, secObj, keyChecks]) => {
      const c = countNonNullFields(secObj || {});
      totalFieldsDetected += c;
      totalFieldsMapped += c;
      keyChecks.forEach((k) => {
        if (k === "static_drawdown" && (hasVal(secObj?.static_drawdown) || hasVal(secObj?.trailing_drawdown))) return;
        if (!hasVal(secObj?.[k])) missingFields.push(`rules.${secName}.${k}`);
      });
    });
    if (Array.isArray(normalized.custom_rules)) {
      totalFieldsDetected += normalized.custom_rules.length;
      totalFieldsMapped += normalized.custom_rules.length;
    }
  }

  const unknownKeys = Object.keys(normalized.unknown_fields || {});
  totalFieldsDetected += unknownKeys.length;

  const sv = normalized.source_verification || {};
  const conflictingValues = Array.isArray(sv.contradictions) ? sv.contradictions : [];
  const manualVerificationFields = [
    ...(Array.isArray(sv.manual_verification_required) ? sv.manual_verification_required : []),
    ...(normalized.custom_rules || []).filter((x) => x?.needs_verification).map((x) => `custom_rule: ${x.title || x.description}`)
  ];

  return {
    ok: true,
    syntaxError: "",
    normalized,
    summary: {
      mode,
      totalFieldsDetected,
      totalFieldsMapped,
      challengeCount: challenges.length,
      customRulesCount: (normalized.custom_rules || []).length,
      missingFields,
      unknownFields: unknownKeys,
      duplicateChallenges,
      conflictingValues,
      manualVerificationFields,
      sources: Array.isArray(sv.sources) ? sv.sources : []
    }
  };
}

function challengeToEvaluationProgram(ch = {}, idx = 0) {
  const name = toStr(ch.challenge_name || ch.program || ch.name || `Program ${idx + 1}`);
  const sizes = Array.isArray(ch.account_sizes) ? ch.account_sizes.map(toStr).filter(Boolean) : [];
  const allocation = toStr(ch.allocation) || (sizes.length ? sizes.join(" / ") : "");
  const features = Array.isArray(ch.features) && ch.features.length
    ? ch.features.map(toStr).filter(Boolean)
    : [
        hasVal(ch.account_price) ? `Price: ${toStr(ch.account_price)}` : "",
        hasVal(ch.drawdown_type) ? `Drawdown: ${toStr(ch.drawdown_type)}` : "",
        hasVal(ch.leverage) ? `Leverage: ${toStr(ch.leverage)}` : "",
        hasVal(ch.minimum_trading_days) ? `Min Days: ${toStr(ch.minimum_trading_days)}` : "",
        hasVal(ch.scaling_plan) ? `Scaling: ${toStr(ch.scaling_plan)}` : ""
      ].filter(Boolean);

  return {
    ...ch,
    program: name,
    name,
    challengeType: toStr(ch.challenge_type || ch.challengeType || ""),
    phases: ch.phases ?? null,
    phase1: toStr(ch.phase1 || ch.profit_target || ch.target || ""),
    phase2: toStr(ch.phase2 || ""),
    target: toStr(ch.profit_target || ch.target || ch.phase1 || ""),
    allocation,
    accountSizes: sizes,
    price: ch.account_price ?? ch.price ?? null,
    dailyLoss: toStr(ch.daily_loss_limit || ch.dailyLoss || ""),
    maxDrawdown: toStr(ch.maximum_loss_limit || ch.maxDrawdown || ""),
    drawdownType: toStr(ch.drawdown_type || ch.drawdownType || ""),
    drawdownCalculation: toStr(ch.drawdown_calculation || ch.drawdownCalculation || ""),
    minTradingDays: toStr(ch.minimum_trading_days ?? ch.minTradingDays ?? ""),
    maxTradingDays: toStr(ch.maximum_trading_days ?? ch.maxTradingDays ?? ""),
    minProfitableDays: toStr(ch.minimum_profitable_days ?? ch.minProfitableDays ?? ""),
    timeLimit: toStr(ch.maximum_trading_period || ch.timeLimit || ""),
    leverage: toStr(ch.leverage || ""),
    split: toStr(ch.profit_split || ch.split || ""),
    scalingPlan: toStr(ch.scaling_plan || ch.scalingPlan || ""),
    resetOptions: toStr(ch.challenge_reset_options || ch.resetOptions || ""),
    freeRetry: toStr(ch.free_retry_conditions || ch.freeRetry || ""),
    features
  };
}

function buildRuleRows(obj = {}, keys = []) {
  const rows = [];
  if (!isPlainObject(obj)) return rows;
  const used = new Set();
  keys.forEach((k) => {
    used.add(k);
    if (hasVal(obj[k])) {
      rows.push({ title: labelFromKey(k), text: toStr(obj[k]) });
    }
  });
  Object.entries(obj).forEach(([k, v]) => {
    if (!used.has(k) && hasVal(v)) {
      rows.push({ title: labelFromKey(k), text: toStr(v) });
    }
  });
  return rows;
}

/**
 * Maps a normalized Universal JSON object to existing RankMyProp Firestore fields + lossless universalJson.
 */
export function mapUniversalToFirmPatch(normalized, mode = "all_in_one", existingRow = {}) {
  const patch = {};
  const existingUniversal = isPlainObject(existingRow.universalJson) ? existingRow.universalJson : {};

  // A. Firm Info (All-in-One)
  if (mode === "all_in_one" && isPlainObject(normalized.firm_info)) {
    const fi = normalized.firm_info;
    if (hasVal(fi.firm_name)) patch.name = toStr(fi.firm_name);
    if (hasVal(fi.slug)) patch.slug = slugify(fi.slug);
    if (hasVal(fi.logo)) patch.logo = toStr(fi.logo);
    if (hasVal(fi.website)) patch.website = toStr(fi.website);
    if (hasVal(fi.buy_link)) patch.buyLink = toStr(fi.buy_link);
    if (hasVal(fi.headquarters)) {
      patch.metaHeadquarters = toStr(fi.headquarters);
      patch.country = toStr(fi.country || fi.headquarters);
    } else if (hasVal(fi.country)) {
      patch.country = toStr(fi.country);
    }
    if (hasVal(fi.founded_year)) patch.metaFounded = toStr(fi.founded_year);
    if (hasVal(fi.ceo)) patch.metaCeo = toStr(fi.ceo);
    if (hasVal(fi.available_platforms)) patch.platforms = toArray(fi.available_platforms);
    if (hasVal(fi.supported_instruments)) {
      patch.markets = toArray(fi.supported_instruments);
      patch.metaMarkets = toArray(fi.supported_instruments);
    }
    if (hasVal(fi.payment_methods)) patch.paymentMethods = toArray(fi.payment_methods);
    if (hasVal(fi.restricted_countries)) patch.restrictedCountries = toArray(fi.restricted_countries);
    if (hasVal(fi.general_description)) {
      patch.bio = toStr(fi.general_description);
      if (!hasVal(fi.overview_short)) patch.overviewShort = toStr(fi.general_description);
    }
    if (hasVal(fi.overview_title)) patch.overviewTitle = toStr(fi.overview_title);
    if (hasVal(fi.overview_short)) patch.overviewShort = toStr(fi.overview_short);
    if (hasVal(fi.overview_long)) patch.overviewLong = toStr(fi.overview_long);
    if (hasVal(fi.why_choose)) patch.whyChoose = toArray(fi.why_choose);
    if (hasVal(fi.promo_text)) patch.promoText = toStr(fi.promo_text);
    if (hasVal(fi.pros) || hasVal(fi.cons)) {
      patch.prosCons = {
        pros: toArray(fi.pros),
        cons: toArray(fi.cons)
      };
    }

    const firmDetails = Array.isArray(existingRow.firmDetails) ? [...existingRow.firmDetails] : [];
    const upsertDetail = (label, value) => {
      if (!hasVal(value)) return;
      const strVal = toStr(value);
      const idx = firmDetails.findIndex((d) => String(d?.label || "").toLowerCase() === label.toLowerCase());
      if (idx >= 0) firmDetails[idx] = { label, value: strVal };
      else firmDetails.push({ label, value: strVal });
    };
    upsertDetail("Headquarters", fi.headquarters);
    upsertDetail("Founded Year", fi.founded_year);
    upsertDetail("Account Types", fi.account_types);
    upsertDetail("Account Currencies", fi.account_currencies);
    upsertDetail("Refund Policy", fi.refund_policy);
    if (firmDetails.length) patch.firmDetails = firmDetails;
  }

  // B. Challenges (Challenge Mode or All-in-One)
  if ((mode === "challenges" || mode === "all_in_one") && Array.isArray(normalized.challenges)) {
    const programs = normalized.challenges.map((ch, idx) => challengeToEvaluationProgram(ch, idx));
    patch.evaluationPrograms = programs;
    const prevChallengesPanel = isPlainObject(existingRow.challengesPanelData) ? existingRow.challengesPanelData : {};
    patch.challengesPanelData = {
      ...prevChallengesPanel,
      programs,
      stats: Array.isArray(normalized.challenge_stats) && normalized.challenge_stats.length
        ? normalized.challenge_stats
        : (Array.isArray(prevChallengesPanel.stats) ? prevChallengesPanel.stats : []),
      universalChallenges: normalized.challenges
    };

    if (programs.length) {
      const first = programs[0];
      const prevCard = isPlainObject(existingRow.cardMetrics) ? existingRow.cardMetrics : {};
      patch.cardMetrics = {
        ...prevCard,
        allocation: cleanCardVal(prevCard.allocation) || first.allocation || "",
        leverage: cleanCardVal(prevCard.leverage) || first.leverage || "",
        profitSplit: cleanCardVal(prevCard.profitSplit) || first.split || "",
        minTradingDays: cleanCardVal(prevCard.minTradingDays) || first.minTradingDays || "",
        timeLimit: cleanCardVal(prevCard.timeLimit) || first.timeLimit || "",
        startingPrice: cleanCardVal(prevCard.startingPrice) || cleanCardVal(first.price) || "",
        maxDrawdown: compactPctRange(cleanCardVal(prevCard.maxDrawdown) || first.maxDrawdown || "")
      };
    }
  }

  // C, D, E, F. Rules (Rules Mode or All-in-One)
  if ((mode === "rules" || mode === "all_in_one") && (normalized.rules || normalized.program_rules || normalized.sections || (normalized.custom_rules && normalized.custom_rules.length))) {
    const r = normalized.rules || {};
    const prevRulesPanel = isPlainObject(existingRow.rulesPanelData) ? existingRow.rulesPanelData : {};
    const sections = { ...(isPlainObject(prevRulesPanel.sections) ? prevRulesPanel.sections : {}), ...(isPlainObject(normalized.sections) ? normalized.sections : {}) };

    const tradingRows = buildRuleRows(r.trading_rules, TRADING_RULE_KEYS);
    if (tradingRows.length) {
      sections.trading = { title: "Trading Rules", desc: "Allowed and prohibited trading behaviors.", notice: "", rules: tradingRows };
    }
    const drawdownRows = buildRuleRows(r.drawdown_rules, DRAWDOWN_RULE_KEYS);
    if (drawdownRows.length) {
      sections.drawdown = { title: "Drawdown Rules", desc: "Daily, maximum, static/trailing, and calculation basis.", notice: "", rules: drawdownRows };
    }
    const payoutRows = buildRuleRows(r.payout_rules, PAYOUT_RULE_KEYS);
    if (payoutRows.length) {
      sections.payout = { title: "Payout Rules", desc: "Eligibility, frequency, minimum/maximum payout, and KYC.", notice: "", rules: payoutRows };
    }
    const addRows = buildRuleRows(r.additional_rules, ADDITIONAL_RULE_KEYS);
    if (addRows.length) {
      sections.additional = { title: "Additional & Account Rules", desc: "Dormancy, multi-account, restricted countries, and compliance.", notice: "", rules: addRows };
    }
    if (Array.isArray(normalized.custom_rules) && normalized.custom_rules.length) {
      sections.custom = {
        title: "Firm-Specific Custom Rules",
        desc: "Special conditions and exceptions preserved verbatim.",
        notice: "",
        rules: normalized.custom_rules.map((cr) => ({
          title: toStr(cr.title || cr.category || "Custom Rule"),
          text: [toStr(cr.description || cr.text || cr.rule), cr.applies_to ? `(Applies to: ${toStr(cr.applies_to)})` : "", cr.source_ref ? `[Source: ${toStr(cr.source_ref)}]` : ""].filter(Boolean).join(" ")
        }))
      };
    }

    const programRules = {
      ...(isPlainObject(prevRulesPanel.programRules) ? prevRulesPanel.programRules : {}),
      ...(isPlainObject(normalized.program_rules) ? normalized.program_rules : {})
    };
    const modelSlugs = Object.keys(programRules);

    patch.rulesPanelData = {
      ...prevRulesPanel,
      sections,
      programRules,
      modelSlugs,
      violations: Array.isArray(normalized.violations) && normalized.violations.length
        ? normalized.violations
        : (Array.isArray(prevRulesPanel.violations) ? prevRulesPanel.violations : []),
      importantNote: isPlainObject(normalized.important_note) && Object.keys(normalized.important_note).length
        ? normalized.important_note
        : (prevRulesPanel.importantNote || {}),
      universalRules: r,
      customRules: normalized.custom_rules || []
    };

    // Update Trading Conditions & Card Metrics without erasing unrelated existing entries
    const tcMap = new Map();
    (Array.isArray(existingRow.tradingConditions) ? existingRow.tradingConditions : []).forEach((item) => {
      if (item?.label) tcMap.set(String(item.label).toLowerCase(), { label: item.label, value: toStr(item.value) });
    });
    const setTc = (label, val) => {
      if (hasVal(val)) tcMap.set(label.toLowerCase(), { label, value: toStr(val) });
    };
    setTc("News Trading", r.trading_rules?.news_trading);
    setTc("Weekend Holding", r.trading_rules?.weekend_holding);
    setTc("Expert Advisors (EA)", r.trading_rules?.expert_advisors);
    setTc("Copy Trading", r.trading_rules?.copy_trading);
    setTc("Hedging", r.trading_rules?.hedging);
    setTc("Consistency Rule", r.trading_rules?.consistency_rules);
    setTc("Daily Drawdown", r.drawdown_rules?.daily_drawdown_percentage);
    setTc("Max Drawdown", r.drawdown_rules?.maximum_drawdown_percentage);
    setTc("Payout Frequency", r.payout_rules?.payout_frequency);
    if (tcMap.size) patch.tradingConditions = Array.from(tcMap.values());

    if (hasVal(r.payout_rules?.restricted_countries) || hasVal(r.additional_rules?.restricted_countries)) {
      patch.restrictedCountries = toArray(r.additional_rules?.restricted_countries || r.payout_rules?.restricted_countries);
    }

    const prevCard = isPlainObject(patch.cardMetrics || existingRow.cardMetrics) ? (patch.cardMetrics || existingRow.cardMetrics) : {};
    patch.cardMetrics = {
      ...prevCard,
      newsTrading: hasVal(r.trading_rules?.news_trading) ? toStr(r.trading_rules.news_trading) : (prevCard.newsTrading || ""),
      eaAllowed: hasVal(r.trading_rules?.expert_advisors) ? toStr(r.trading_rules.expert_advisors) : (prevCard.eaAllowed || ""),
      payoutCycle: hasVal(r.payout_rules?.payout_frequency) ? toStr(r.payout_rules.payout_frequency) : (prevCard.payoutCycle || "")
    };
  }

  if (mode === "all_in_one") {
    if (isPlainObject(normalized.spreads)) patch.spreadsPanelData = normalized.spreads;
    if (isPlainObject(normalized.announcements)) patch.announcementsPanelData = normalized.announcements;
  }

  // Always preserve full lossless Universal JSON payload on the firm record
  patch.universalJson = {
    schema_version: UNIVERSAL_SCHEMA_VERSION,
    ...existingUniversal,
    ...(mode === "all_in_one" && normalized.firm_info ? { firm_info: normalized.firm_info } : {}),
    ...((mode === "challenges" || mode === "all_in_one") && normalized.challenges ? { challenges: normalized.challenges, challenge_stats: normalized.challenge_stats || existingUniversal.challenge_stats || [] } : {}),
    ...((mode === "rules" || mode === "all_in_one") && normalized.rules ? { rules: normalized.rules } : {}),
    custom_rules: normalized.custom_rules?.length ? normalized.custom_rules : (existingUniversal.custom_rules || []),
    unknown_fields: { ...(existingUniversal.unknown_fields || {}), ...(normalized.unknown_fields || {}) },
    source_verification: Object.keys(normalized.source_verification || {}).length ? normalized.source_verification : (existingUniversal.source_verification || {})
  };

  return patch;
}

/**
 * Exports an existing RankMyProp firm record into Challenge JSON, Rules JSON, or All-in-One JSON.
 */
export function exportFirmToUniversalJson(row = {}, mode = "all_in_one") {
  const u = isPlainObject(row.universalJson) ? row.universalJson : {};
  const programs = Array.isArray(row.challengesPanelData?.programs) && row.challengesPanelData.programs.length
    ? row.challengesPanelData.programs
    : (Array.isArray(row.evaluationPrograms) ? row.evaluationPrograms : []);

  const challenges = Array.isArray(u.challenges) && u.challenges.length
    ? u.challenges
    : programs.map((p) => ({
        challenge_name: p.program || p.name || "",
        challenge_type: p.challengeType || null,
        phases: p.phases ?? null,
        account_sizes: Array.isArray(p.accountSizes) ? p.accountSizes : (p.allocation ? [p.allocation] : []),
        account_price: p.price ?? null,
        profit_target: p.target || p.phase1 || null,
        daily_loss_limit: p.dailyLoss || null,
        maximum_loss_limit: p.maxDrawdown || null,
        drawdown_type: p.drawdownType || null,
        drawdown_calculation: p.drawdownCalculation || null,
        minimum_trading_days: p.minTradingDays || null,
        maximum_trading_days: p.maxTradingDays || null,
        minimum_profitable_days: p.minProfitableDays || null,
        maximum_trading_period: p.timeLimit || null,
        leverage: p.leverage || null,
        profit_split: p.split || null,
        scaling_plan: p.scalingPlan || null,
        challenge_reset_options: p.resetOptions || null,
        free_retry_conditions: p.freeRetry || null,
        features: Array.isArray(p.features) ? p.features : []
      }));

  if (mode === "challenges") {
    return {
      schema_version: UNIVERSAL_SCHEMA_VERSION,
      mode: "challenges",
      challenges,
      challenge_stats: row.challengesPanelData?.stats || u.challenge_stats || [],
      source_verification: u.source_verification || { sources: [], contradictions: [], manual_verification_required: [] }
    };
  }

  const r = u.rules || row.rulesPanelData?.universalRules || {};
  const rulesObj = {
    trading_rules: r.trading_rules || {},
    drawdown_rules: r.drawdown_rules || {},
    payout_rules: r.payout_rules || {},
    additional_rules: r.additional_rules || {}
  };

  if (mode === "rules") {
    return {
      schema_version: UNIVERSAL_SCHEMA_VERSION,
      mode: "rules",
      rules: rulesObj,
      program_rules: row.rulesPanelData?.programRules || {},
      sections: row.rulesPanelData?.sections || {},
      violations: row.rulesPanelData?.violations || [],
      custom_rules: u.custom_rules || row.rulesPanelData?.customRules || [],
      unknown_fields: u.unknown_fields || {},
      source_verification: u.source_verification || { sources: [], contradictions: [], manual_verification_required: [] }
    };
  }

  const firmInfo = isPlainObject(u.firm_info) ? u.firm_info : {
    firm_name: row.name || "",
    slug: row.slug || row.id || "",
    logo: row.logo || null,
    website: row.website || null,
    buy_link: row.buyLink || null,
    headquarters: row.metaHeadquarters || row.country || null,
    founded_year: row.metaFounded || null,
    ceo: row.metaCeo || null,
    account_types: [],
    available_platforms: Array.isArray(row.platforms) ? row.platforms : [],
    supported_instruments: Array.isArray(row.markets) ? row.markets : [],
    account_currencies: [],
    payment_methods: Array.isArray(row.paymentMethods) ? row.paymentMethods : [],
    refund_policy: null,
    general_description: row.bio || row.overviewShort || null,
    overview_title: row.overviewTitle || null,
    overview_short: row.overviewShort || null,
    overview_long: row.overviewLong || null,
    why_choose: Array.isArray(row.whyChoose) ? row.whyChoose : [],
    pros: Array.isArray(row.prosCons?.pros) ? row.prosCons.pros : [],
    cons: Array.isArray(row.prosCons?.cons) ? row.prosCons.cons : [],
    restricted_countries: Array.isArray(row.restrictedCountries) ? row.restrictedCountries : [],
    country: row.country || null,
    promo_text: row.promoText || null
  };

  return {
    schema_version: UNIVERSAL_SCHEMA_VERSION,
    mode: "all_in_one",
    firm_info: firmInfo,
    challenges,
    challenge_stats: row.challengesPanelData?.stats || u.challenge_stats || [],
    rules: rulesObj,
    program_rules: row.rulesPanelData?.programRules || {},
    sections: row.rulesPanelData?.sections || {},
    violations: row.rulesPanelData?.violations || [],
    spreads: row.spreadsPanelData || null,
    announcements: row.announcementsPanelData || null,
    custom_rules: u.custom_rules || row.rulesPanelData?.customRules || [],
    unknown_fields: u.unknown_fields || {},
    source_verification: u.source_verification || { sources: [], contradictions: [], manual_verification_required: [] }
  };
}
