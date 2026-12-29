import { CLOUDFLARE_API_URL } from "./cloudflare-config.js";

const cache = new Map();
const inflight = new Map();
let snapshotPromise = null;
const isLocal = typeof window !== "undefined" && (location.hostname === "localhost" || location.hostname === "127.0.0.1");
const CACHE_TTL_MS = isLocal ? 5 * 60 * 1000 : 15 * 60 * 1000; // 5m on localhost, 15m in prod
const STALE_TTL_MS = 24 * 60 * 60 * 1000; // serve cached snapshot immediately for up to 24h while revalidating in idle background
const STORAGE_PREFIX = "rmp_swr_v1_";

async function loadStaticSnapshot(collection) {
  if (!["firms", "offers", "firmRatingStats"].includes(collection)) return null;
  try {
    if (!snapshotPromise) {
      snapshotPromise = fetch("/seo-evidence.json")
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);
    }
    const ev = await snapshotPromise;
    if (!ev) return null;
    if (collection === "firms" && ev.firms) {
      return Object.values(ev.firms).map((f) => ({ id: f.slug, ...f, rulesPanelData: f.programRules ? { programRules: f.programRules, sections: f.ruleSections } : f.rulesPanelData }));
    }
    if (collection === "offers" && ev.offers) {
      return Object.values(ev.offers).map((o) => ({ id: o.slug, active: true, ...o }));
    }
    if (collection === "firmRatingStats" && ev.firms) {
      return Object.values(ev.firms).map((f) => ({ id: f.slug, firmSlug: f.slug, firmName: f.name, averageRating: f.score || 0, reviewCount: f.reviewCount || 0 }));
    }
  } catch (_) {}
  return null;
}

if (typeof document !== "undefined" && !document.querySelector('link[data-rmp-cf-preconnect]')) {
  const link = document.createElement("link");
  link.rel = "preconnect";
  link.href = CLOUDFLARE_API_URL;
  link.crossOrigin = "anonymous";
  link.dataset.rmpCfPreconnect = "1";
  document.head?.appendChild(link);
}

function scheduleIdle(fn) {
  if (typeof requestIdleCallback === "function") requestIdleCallback(() => fn(), { timeout: 2500 });
  else setTimeout(fn, 1200);
}

export function invalidateCloudflareCache(collection = "") {
  const prefix = collection ? `${collection}:` : "";
  for (const k of Array.from(cache.keys())) {
    if (!prefix || k.startsWith(prefix)) cache.delete(k);
  }
  try {
    [typeof localStorage !== "undefined" ? localStorage : null, typeof sessionStorage !== "undefined" ? sessionStorage : null].forEach((store) => {
      if (!store) return;
      for (let i = store.length - 1; i >= 0; i -= 1) {
        const k = store.key(i);
        if (!k) continue;
        if (k === "rmp:home-rankings-cache:v1" || k.startsWith("rmp_cache_") || k.startsWith(STORAGE_PREFIX)) {
          if (!prefix || k.includes(prefix) || k === "rmp:home-rankings-cache:v1") store.removeItem(k);
        }
      }
    });
    if (typeof localStorage !== "undefined" && collection) {
      localStorage.setItem(`rmp_cache_invalidated_at:${collection}`, String(Date.now()));
    }
  } catch (_) {}
}

export async function listDocuments(collection, maxRows = 500, params = {}) {
  const cacheKey = `${collection}:${maxRows}:${JSON.stringify(params)}`;
  const now = Date.now();
  let invalidatedAt = 0;
  try {
    if (typeof localStorage !== "undefined") {
      invalidatedAt = Number(localStorage.getItem(`rmp_cache_invalidated_at:${collection}`) || 0) || 0;
    }
  } catch (_) {}
  let cached = cache.get(cacheKey);
  if (!cached) {
    try {
      const store = typeof localStorage !== "undefined" ? localStorage : (typeof sessionStorage !== "undefined" ? sessionStorage : null);
      const stored = store?.getItem(`${STORAGE_PREFIX}${cacheKey}`);
      if (stored) {
        cached = JSON.parse(stored);
        if (cached) cache.set(cacheKey, cached);
      }
    } catch (_) {}
  }

  if (cached && cached.time >= invalidatedAt && (now - cached.time < CACHE_TTL_MS)) {
    return cached.data;
  }

  const fetchFresh = () => {
    if (inflight.has(cacheKey)) return inflight.get(cacheKey);
    const req = (async () => {
      const rows = [];
      let cursor = "";
      do {
        const url = new URL(`${CLOUDFLARE_API_URL}/v1/collections/${encodeURIComponent(collection)}`);
        url.searchParams.set("limit", String(Math.min(100, Math.max(1, maxRows - rows.length))));
        if (cursor) url.searchParams.set("cursor", cursor);
        Object.entries(params).forEach(([key, value]) => { if (value != null && value !== "") url.searchParams.set(key, String(value)); });

        const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
        const timeout = controller ? setTimeout(() => controller.abort(), 10000) : null;
        try {
          const response = await fetch(url, {
            headers: { accept: "application/json" },
            signal: controller?.signal
          });
          if (timeout) clearTimeout(timeout);
          if (!response.ok) throw new Error(`Cloudflare ${collection} request failed (${response.status})`);
          const payload = await response.json();
          rows.push(...(Array.isArray(payload.data) ? payload.data : []));
          cursor = String(payload.nextCursor || "");
        } catch (err) {
          if (timeout) clearTimeout(timeout);
          throw err;
        }
      } while (cursor && rows.length < maxRows);

      const finalRows = rows.slice(0, maxRows);
      const cacheItem = { time: Date.now(), data: finalRows };
      cache.set(cacheKey, cacheItem);
      try {
        if (typeof localStorage !== "undefined") {
          localStorage.setItem(`${STORAGE_PREFIX}${cacheKey}`, JSON.stringify(cacheItem));
        }
      } catch (_) {}
      return finalRows;
    })().finally(() => inflight.delete(cacheKey));
    inflight.set(cacheKey, req);
    return req;
  };

  if (cached && cached.time >= invalidatedAt && (now - cached.time < STALE_TTL_MS)) {
    scheduleIdle(() => { fetchFresh().catch(() => {}); });
    return cached.data;
  }

  if (!invalidatedAt && Object.keys(params).length === 0) {
    const snap = await loadStaticSnapshot(collection);
    if (snap && snap.length) {
      const entry = { time: Date.now() - (CACHE_TTL_MS - 60000), data: snap };
      cache.set(cacheKey, entry);
      scheduleIdle(() => { fetchFresh().catch(() => {}); });
      return snap.slice(0, maxRows);
    }
  }

  return fetchFresh();
}

export async function getDocument(collection, id) {
  const cacheKey = `doc:${collection}:${id}`;
  const now = Date.now();
  const cached = cache.get(cacheKey);
  if (cached && (now - cached.time < CACHE_TTL_MS)) {
    return cached.data;
  }

  const response = await fetch(`${CLOUDFLARE_API_URL}/v1/collections/${encodeURIComponent(collection)}/${encodeURIComponent(id)}`, { headers: { accept: "application/json" } });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Cloudflare ${collection}/${id} request failed (${response.status})`);
  const data = (await response.json()).data || null;
  cache.set(cacheKey, { time: now, data });
  return data;
}

export function clearCache() {
  cache.clear();
  try {
    if (typeof sessionStorage !== "undefined") {
      Object.keys(sessionStorage).forEach((key) => {
        if (key.startsWith("rmp_cache_")) sessionStorage.removeItem(key);
      });
    }
  } catch (_) {}
}
