# RankMyProp — Universal JSON Management System: Phase 1 Technical Audit

**Date:** 2026-12-12  
**Scope:** Complete codebase analysis of RankMyProp Admin CMS, Firm JSON fields, database persistence, API mirroring, and public page rendering.

---

## 1. Existing Architecture & Add/Edit Firm Flow

| Layer | File(s) | Role |
|---|---|---|
| **Admin Firm CMS** | `public/admin-firm-details.html`, `public/admin-firm-structured.js` | Create, edit, and delete firm records; visual form + JSON textareas + Rules Studio |
| **Category / Indian Manager** | `public/admin-best-indian-prop-firms.html` | Quick-create firm & manage `bestCategories`, `categoryRankings`, `markets`, `bestRegions` |
| **Client-side DB** | Firestore (`firms`, `firmRatingStats`, `firmReviewProfiles`, `offers`) | Primary writable store for Super Admin (`rankmyprop@gmail.com`) |
| **RBAC Backend API** | `api/rbac-workspace.js` (`PUT`/`PATCH /api/rbac/workspace`) | Staff/Firm-Representative firm mutation endpoint with firm-scope checks |
| **Cloudflare Worker Mirror** | `https://rankmyprop-api.theforexclue.workers.dev/v1/collections/firms/:id` | Public read cache read by `public/cloudflare-data.js` |
| **Public Pages** | `public/firm-detail.html`, `public/firm-rules.html`, `public/firms-view.js`, `public/discount-offer.html` | Render firm overview, challenges, rules, spreads, announcements, offers |

---

## 2. Existing JSON Fields in Admin CMS (`admin-firm-details.html`)

Currently, the CMS splits firm JSON across **14 separate raw textareas** plus the **Rules Studio** (`#ruleStudioRoot`) and **Visual Firm Data Builder** (`admin-firm-structured.js`):

1. `performanceJson` → `performance` (object)
2. `radarMetricsJson` → `radarMetrics` (array)
3. `statsJson` → `stats` (array)
4. `keyMetricsJson` → `keyMetrics` (array)
5. `cardMetricsJson` → `cardMetrics` (object)
6. `tradingConditionsJson` → `tradingConditions` (array)
7. `firmDetailsJson` → `firmDetails` (array)
8. `prosConsJson` → `prosCons` (object `{ pros, cons }`)
9. `evaluationProgramsJson` → `evaluationPrograms` (array)
10. `challengesPanelDataJson` → `challengesPanelData` (object `{ programs, stats, ... }`)
11. `spreadsPanelDataJson` → `spreadsPanelData` (object)
12. `announcementsPanelDataJson` → `announcementsPanelData` (object)
13. `rulesPanelDataJson` → `rulesPanelData` (object `{ sections, programRules, modelSlugs, violations, importantNote }`)
14. `teamReviewProfileJson` → `firmReviewProfiles/{id}`

---

## 3. Root Causes: Why JSON Changes Are Dropped or Overwritten on Save

Inspection of `public/admin-firm-details.html` and `public/admin-firm-structured.js` revealed **5 concrete bugs** causing JSON edits to fail, revert, or drop fields:

1. **`RmpFirmStructuredEditor.sync()` overwrites Challenge & JSON textareas on Submit** (`admin-firm-details.html` L1922, `admin-firm-structured.js` L303–327):
   - On form submit, `RmpFirmStructuredEditor.sync()` unconditionally reads the Visual Builder DOM inputs and overwrites `evaluationProgramsJson`, `statsJson`, `keyMetricsJson`, `tradingConditionsJson`, `firmDetailsJson`, `cardMetricsJson`, `performanceJson`, `radarMetricsJson`, and `prosConsJson`.
   - It then overwrites `challengesPanelDataJson` with `Object.assign({}, existingChallenges, { programs: evaluation, stats: stats })` (`admin-firm-structured.js` L310), wiping out any direct edits made to `challengesPanelDataJson` unless the Visual Builder DOM was reloaded first.
2. **`setupColumnEditor` strips extra Challenge fields** (`admin-firm-structured.js` L177–189):
   - Only 7 keys (`program`, `phase1`, `phase2`, `target`, `allocation`, `split`, `features`) are preserved when `evaluationProgramsJson` is synced. Fields such as `accountSizes`, `price`, `dailyLoss`, `maxDrawdown`, `drawdownType`, `minTradingDays`, `maxTradingDays`, `leverage`, `scalingPlan`, `resetOptions`, `freeRetry` are **silently discarded**.
3. **`setupPlatforms` drops unlisted platforms** (`admin-firm-structured.js` L207, L223–225):
   - Only 7 hardcoded checkboxes (`MT4`, `MetaTrader 5`, `cTrader`, `MatchTrader`, `TradeLocker`, `DXtrade`, `Volumetrica`) are synced back to `platformsCsv`. Platforms like `TradingView`, `NinjaTrader`, `Tradovate`, `Rithmic`, or `Quantower` are silently lost on save.
4. **`syncRulesStudioJson()` overwrites `rulesPanelDataJson` on Submit** (`admin-firm-details.html` L1181–1230, L1923):
   - On form submit, `syncRulesStudioJson()` reads the plain-text `#ruleStudioRoot` box (`Model\nRule||Text`) and replaces `programRules` and `modelSlugs` inside `rulesPanelDataJson`, erasing any direct JSON edits or richer fields pasted into `rulesPanelDataJson`.
5. **`normalizeRulesPanelData()` strips unknown/universal rule properties** (`admin-firm-details.html` L1059–1081):
   - Only `{ sections, programRules, modelSlugs, violations, importantNote }` are returned. Structured trading rules, drawdown rules, payout rules, additional rules, `custom_rules`, and `source_verification` metadata are **dropped** before saving to Firestore.

---

## 4. Database & Public Page Rendering Compatibility

- **Public Firm Detail (`public/firm-detail.html`)** reads:
  - Top-level firm identity fields (`name`, `slug`, `country`, `website`, `buyLink`, `detailsLink`, `rulesLink`, `discountPage`, `logo`, `banner`, `bio`, `overviewTitle`, `overviewLongTitle`, `overviewShort`, `overviewLong`, `platforms`, `paymentMethods`, `restrictedCountries`, `whyChoose`, `metaFounded`, `metaHeadquarters`, `metaCeo`, `metaMarkets`)
  - Structured arrays/objects (`evaluationPrograms`, `challengesPanelData`, `rulesPanelData`, `spreadsPanelData`, `announcementsPanelData`, `firmDetails`, `keyMetrics`, `cardMetrics`, `tradingConditions`, `stats`, `performance`, `radarMetrics`, `prosCons`)
- **Public Firm Rules (`public/firm-rules.html`)** reads:
  - `rulesPanelData.sections`, `rulesPanelData.programRules`, `rulesPanelData.modelSlugs`, `rulesPanelData.violations`, `rulesPanelData.importantNote`, plus `evaluationPrograms` fallback.
- **Backward Compatibility Strategy:**
  - All existing Firestore fields (`evaluationPrograms`, `challengesPanelData`, `rulesPanelData`, `firmDetails`, `tradingConditions`, `keyMetrics`, `cardMetrics`, `platforms`, `paymentMethods`, `restrictedCountries`, etc.) remain intact and continue to be populated from the Universal JSON mapper.
  - Extended Universal JSON structures (detailed `trading_rules`, `drawdown_rules`, `payout_rules`, `additional_rules`, `custom_rules`, `unknown_fields`, `source_verification`, and full challenge objects) are **both** mapped to existing CMS/public fields **and** preserved losslessly under `universalJson` (and `rulesPanelData.universalRules` / `challengesPanelData.programs`) so zero data is ever lost on save or reload.

---

## 5. Implementation Plan (Phases 2–7)

1. **Universal JSON Schema & Bidirectional Mapper (`public/universal-firm-json.js`)**:
   - Standardized schema covering: Firm Information (A), Challenge Information (B), Trading Rules (C), Drawdown Rules (D), Payout Rules (E), Additional Rules (F), `custom_rules[]`, `source_verification`, and `unknown_fields`.
   - Supports 3 independent modes:
     - **Option 1: Challenge JSON** (`challenges[]`, `stats[]`, `evaluation_summary`)
     - **Option 2: Rules JSON** (`trading_rules`, `drawdown_rules`, `payout_rules`, `additional_rules`, `program_rules`, `sections`, `violations`, `custom_rules[]`)
     - **Option 3: All-in-One JSON** (complete `firm_info` + `challenges` + `rules` + `spreads` + `announcements` + `custom_rules` + `source_verification`)
   - Validation engine returning: syntax errors, missing recommended fields, unknown fields (preserved, never dropped), duplicate challenge detection, and full import summary counts.
2. **Fix Non-Destructive Save/Sync (`public/admin-firm-structured.js` & `public/admin-firm-details.html`)**:
   - Preserve extra fields on `evaluationPrograms` objects inside `setupColumnEditor` instead of stripping to 7 keys.
   - Preserve custom platforms in `setupPlatforms`.
   - Preserve extra keys inside `normalizeRulesPanelData` and avoid clobbering `rulesPanelDataJson` when edited directly in JSON mode.
   - Add independent **Save Challenge JSON**, **Save Rules JSON**, and **Save All-in-One JSON** actions plus **Validate**, **Preview**, **Import (.json)**, **Export (.json)**, and an **Import & Validation Summary** panel inside `admin-firm-details.html`.
   - Ensure RBAC staff (`/api/rbac/workspace`) and Super Admin (`setDoc` + `mirrorFirmToCloudflare`) both persist the full payload and reload cleanly.
3. **Master Document-to-JSON AI System Prompt (`MASTER_DOCUMENT_TO_JSON_PROMPT.md` + copyable in CMS)**:
   - Reusable system prompt enforcing exact rule preservation, drawdown distinction (daily vs max, static vs trailing, balance vs equity vs previous-day balance), null for unavailable values, source/page/URL attribution, contradiction/conflict detection, and strict JSON output.
4. **Sample JSONs & Verification**:
   - Provide sample Challenge JSON, Rules JSON, and All-in-One JSON, run automated node tests covering all 3 modes + edge cases (`null`, missing fields, unknown fields, duplicate challenges, round-trip reload), run `npm run build`, and deliver `UNIVERSAL_JSON_REPORT.md`.
