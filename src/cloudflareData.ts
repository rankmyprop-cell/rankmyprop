const API_URL = String(import.meta.env.VITE_CLOUDFLARE_API_URL || 'https://rankmyprop-api.theforexclue.workers.dev').replace(/\/$/, '')

const memoryCache = new Map<string, { time: number; data: unknown[] }>()
const inflightRequests = new Map<string, Promise<unknown[]>>()
let snapshotPromise: Promise<Record<string, unknown> | null> | null = null
const MEMORY_TTL_MS = 15 * 60 * 1000
const STALE_TTL_MS = 24 * 60 * 60 * 1000
const STORAGE_PREFIX = 'rmp_swr_v1_'

async function loadStaticSnapshot(collection: string): Promise<unknown[] | null> {
  if (!['firms', 'offers', 'firmRatingStats'].includes(collection)) return null
  try {
    if (!snapshotPromise) {
      snapshotPromise = fetch('/seo-evidence.json').then((r) => (r.ok ? r.json() : null)).catch(() => null)
    }
    const ev = await snapshotPromise as { firms?: Record<string, Record<string, unknown>>; offers?: Record<string, Record<string, unknown>> } | null
    if (!ev) return null
    if (collection === 'firms' && ev.firms) {
      return Object.values(ev.firms).map((f) => ({ id: f.slug, ...f }))
    }
    if (collection === 'offers' && ev.offers) {
      return Object.values(ev.offers).map((o) => ({ id: o.slug, active: true, ...o }))
    }
    if (collection === 'firmRatingStats' && ev.firms) {
      return Object.values(ev.firms).map((f) => ({ id: f.slug, firmSlug: f.slug, firmName: f.name, averageRating: f.score || 0, reviewCount: f.reviewCount || 0 }))
    }
  } catch { /* ignore */ }
  return null
}

export async function listCloudflareCollection<T extends Record<string, unknown>>(collection: string, limit = 100): Promise<T[]> {
  const cacheKey = `${collection}:${limit}:{} `
  const shortKey = `${collection}:${limit}`
  const now = Date.now()
  let invalidatedAt = 0
  try {
    invalidatedAt = Number(localStorage.getItem(`rmp_cache_invalidated_at:${collection}`) || 0) || 0
  } catch { /* ignore */ }

  let cached = memoryCache.get(shortKey)
  if (!cached) {
    try {
      const stored = localStorage.getItem(`${STORAGE_PREFIX}${cacheKey.trim()}`) || localStorage.getItem(`${STORAGE_PREFIX}${shortKey}`)
      if (stored) {
        cached = JSON.parse(stored) as { time: number; data: unknown[] }
        if (cached) memoryCache.set(shortKey, cached)
      }
    } catch { /* ignore */ }
  }

  if (cached && cached.time >= invalidatedAt && (now - cached.time) < MEMORY_TTL_MS) {
    return cached.data as T[]
  }

  const fetchFresh = () => {
    const existing = inflightRequests.get(shortKey)
    if (existing) return existing as Promise<T[]>
    const request = (async () => {
      const rows: T[] = []
      let cursor = ''
      do {
        const url = new URL(`${API_URL}/v1/collections/${encodeURIComponent(collection)}`)
        url.searchParams.set('limit', String(Math.min(100, Math.max(1, limit - rows.length))))
        if (cursor) url.searchParams.set('cursor', cursor)
        const response = await fetch(url, { headers: { accept: 'application/json' } })
        if (!response.ok) throw new Error(`Cloudflare collection ${collection} failed (${response.status})`)
        const payload = await response.json() as { data?: T[]; nextCursor?: string | null }
        rows.push(...(payload.data || []))
        cursor = payload.nextCursor || ''
      } while (cursor && rows.length < limit)
      const sliced = rows.slice(0, limit)
      const entry = { time: Date.now(), data: sliced }
      memoryCache.set(shortKey, entry)
      try { localStorage.setItem(`${STORAGE_PREFIX}${shortKey}`, JSON.stringify(entry)) } catch { /* ignore */ }
      return sliced
    })().finally(() => {
      inflightRequests.delete(shortKey)
    })
    inflightRequests.set(shortKey, request)
    return request
  }

  if (cached && cached.time >= invalidatedAt && (now - cached.time) < STALE_TTL_MS) {
    setTimeout(() => { fetchFresh().catch(() => {}) }, 1200)
    return cached.data as T[]
  }

  if (!invalidatedAt) {
    const snap = await loadStaticSnapshot(collection)
    if (snap && snap.length) {
      memoryCache.set(shortKey, { time: Date.now() - (MEMORY_TTL_MS - 60000), data: snap })
      setTimeout(() => { fetchFresh().catch(() => {}) }, 1200)
      return snap.slice(0, limit) as T[]
    }
  }

  return fetchFresh()
}
