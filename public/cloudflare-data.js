import { CLOUDFLARE_API_URL } from "./cloudflare-config.js";

const cache = new Map();
const isLocal = typeof window !== "undefined" && (location.hostname === "localhost" || location.hostname === "127.0.0.1");
const CACHE_TTL_MS = isLocal ? 60 * 1000 : 5 * 60 * 1000; // 60s on localhost, 5m in prod
const STALE_TTL_MS = 15 * 60 * 1000; // serve stale immediately while revalidating in background

export function invalidateCloudflareCache(collection = "") {
  const prefix = collection ? `${collection}:` : "";
  for (const k of Array.from(cache.keys())) {
    if (!prefix || k.startsWith(prefix)) cache.delete(k);
  }
  try {
    if (typeof sessionStorage !== "undefined") {
      for (let i = sessionStorage.length - 1; i >= 0; i -= 1) {
        const k = sessionStorage.key(i);
        if (!k) continue;
        if (k === "rmp:home-rankings-cache:v1" || (k.startsWith("rmp_cache_") && (!prefix || k.startsWith(`rmp_cache_${prefix}`)))) {
          sessionStorage.removeItem(k);
        }
      }
    }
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
      if (typeof sessionStorage !== "undefined") {
        const stored = sessionStorage.getItem(`rmp_cache_${cacheKey}`);
        if (stored) {
          cached = JSON.parse(stored);
          if (cached) cache.set(cacheKey, cached);
        }
      }
    } catch (_) {}
  }

  if (cached && cached.time >= invalidatedAt && (now - cached.time < CACHE_TTL_MS)) {
    return cached.data;
  }

  const fetchFresh = async () => {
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
          cache: "no-store",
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
      if (typeof sessionStorage !== "undefined") {
        sessionStorage.setItem(`rmp_cache_${cacheKey}`, JSON.stringify(cacheItem));
      }
    } catch (_) {}
    return finalRows;
  };

  if (cached && cached.time >= invalidatedAt && (now - cached.time < STALE_TTL_MS)) {
    fetchFresh().catch(() => {});
    return cached.data;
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
