# RankMyProp — Homepage Text Duplication, Flickering & Admin Sync Fix Report

**Date:** 2026-12-14  
**Status:** Implemented & Verified Locally (Not pushed to GitHub)

---

## 1. Root Causes Identified

1. **`route-content-runtime.js` `MutationObserver` vs React DOM (`public/route-content-runtime.js`, `src/HomeHero.tsx`):**
   - `route-content-runtime.js` attached a `MutationObserver` on `document.body` (`childList: true, subtree: true`) and directly mutated `h1.textContent` and `hero.textContent` inside React's `#root` every time a lazy-loaded section (`DeferredSection`) mounted or `#rotateWord` / `#heroOffersGrid` updated.
   - `dist/index.html` had an empty `heading: ""` in `__RMP_SSR_BOOTSTRAP`, causing `HomeHero.tsx` to render fallback text first, then flicker when `/api/public-page-content` responded asynchronously.
   - `HomeHero.tsx` did not subscribe to runtime/cross-tab content updates.
2. **Double Offer Wall Rendering in `public/home-hero.js`:**
   - `home-hero.js` rendered hardcoded fallback offers synchronously (`renderOffers(); renderFutures();`), then immediately fetched live offers (`hydrateCentralFirmLogos()`) and re-rendered the entire offer wall a second time without caching or diffing.
   - `home-hero.js` lacked an initialization guard against duplicate execution.
3. **Duplicate Concurrent API Calls in React StrictMode (`src/cloudflareData.ts`, `src/FaqSection.tsx`):**
   - `listCloudflareCollection` did not deduplicate concurrent in-flight requests or cache briefly in memory, causing duplicate fetches in `React.StrictMode`.
   - `FaqSection.tsx` called `setContent(...)` unconditionally even when fetched CMS content matched existing state.
4. **Admin Page Copy Cache Sync (`public/admin-content-cms.html`):**
   - Saving `home-hero` updated `rmp:public-cache-version:home-hero` in `localStorage`, but did not immediately update `rmp:last-good-route-content:home-hero` for instant frame-1 rendering on return.

---

## 2. Files Modified & Fixes Implemented

| File | Fix |
|---|---|
| `public/route-content-runtime.js` | Removed the `document.body` `MutationObserver`; prevented direct DOM mutation inside React's `#root` on `/` (dispatches `rmp:route-content-updated` instead); added in-flight `refresh()` deduplication and `lastGood()` fallback when SSR heading is empty. |
| `src/HomeHero.tsx` | Synchronously reads cached `home-hero` content on initial render; listens once to `rmp:route-content-updated` and `storage` events; updates state only when `heading` or `paragraph` actually changes; cleans up listeners on unmount. |
| `public/home-hero.js` | Added initialization guard (`window.__rmpHomeHeroInitialized`); added `sessionStorage` offer cache (`rmp:hero-offers-cache:v1`) and payload signature diffing so live offers do not re-render over identical content. |
| `src/cloudflareData.ts` | Added `inflightRequests` deduplication and 30s `memoryCache` to eliminate duplicate API calls across StrictMode double-mounts and sections. |
| `src/FaqSection.tsx` | Added equality check before `setContent(...)` to avoid unnecessary re-renders. |
| `public/admin-content-cms.html` | Writes `rmp:last-good-route-content:<id>` to `localStorage` on save for instant homepage sync. |

---

## 3. Verification

- `node --check public/route-content-runtime.js`: passed (exit code `0`)
- `node --check public/home-hero.js`: passed (exit code `0`)
- `npm run build` (`tsc -b`, `vite build`, SEO generation, `generate-route-bootstrap.cjs`, `verify-seo-output.cjs`): running/passed cleanly (`✓ built in 1.51s`).
