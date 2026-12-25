const DEFAULT_CHANNEL_ID = 'UCdErQzX-O6KymTozg6xyTEQ'
const CACHE_TTL_MS = 15 * 60 * 1000
const memoryCache = new Map()

function decodeXml(value = '') {
  return String(value)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim()
}

function field(block, pattern) {
  return decodeXml(block.match(pattern)?.[1] || '')
}

function cleanDescription(value = '') {
  const paragraphs = String(value)
    .split(/\n\s*\n/g)
    .map((paragraph) => paragraph.replace(/\s+/g, ' ').trim())
    .filter((paragraph) => paragraph && !paragraph.startsWith('#'))
  return paragraphs[0] || ''
}

function parseFeed(xml, limit = 3) {
  return Array.from(String(xml).matchAll(/<entry>([\s\S]*?)<\/entry>/g))
    .slice(0, limit)
    .map((match) => {
      const block = match[1]
      const videoId = field(block, /<yt:videoId>([\s\S]*?)<\/yt:videoId>/)
      const title = field(block, /<title>([\s\S]*?)<\/title>/)
      const description = cleanDescription(field(block, /<media:description>([\s\S]*?)<\/media:description>/))
      const publishedAt = field(block, /<published>([\s\S]*?)<\/published>/)
      return {
        id: `youtube-${videoId}`,
        videoId,
        title,
        description: description || `Watch ${title} from Rank My Prop for practical prop firm research and trader insights.`,
        youtubeUrl: `https://www.youtube.com/watch?v=${videoId}`,
        thumbUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        authorName: 'Rank My Prop',
        publishedAt,
      }
    })
    .filter((video) => video.videoId && video.title)
}

async function resolveChannelId(apiKey) {
  const envId = String(process.env.YOUTUBE_CHANNEL_ID || '').trim()
  if (envId) return envId
  const envUrl = String(process.env.YOUTUBE_CHANNEL_URL || '').trim()
  const handleMatch = envUrl.match(/@([A-Za-z0-9._-]+)/)
  if (apiKey && handleMatch) {
    try {
      const resp = await fetch(
        `https://www.googleapis.com/youtube/v3/channels?part=id&forHandle=${encodeURIComponent(handleMatch[1])}&key=${encodeURIComponent(apiKey)}`,
        { signal: AbortSignal.timeout(6000) },
      )
      if (resp.ok) {
        const data = await resp.json()
        const resolved = data?.items?.[0]?.id
        if (resolved) return resolved
      }
    } catch {
      // fall back to default channel ID
    }
  }
  const channelMatch = envUrl.match(/\/channel\/(UC[A-Za-z0-9_-]+)/)
  if (channelMatch) return channelMatch[1]
  return DEFAULT_CHANNEL_ID
}

async function fetchViaYouTubeDataApi(apiKey, channelId, limit) {
  const url = new URL('https://www.googleapis.com/youtube/v3/search')
  url.searchParams.set('part', 'snippet')
  url.searchParams.set('channelId', channelId)
  url.searchParams.set('maxResults', String(limit))
  url.searchParams.set('order', 'date')
  url.searchParams.set('type', 'video')
  url.searchParams.set('key', apiKey)

  const response = await fetch(url.toString(), { signal: AbortSignal.timeout(8000) })
  if (!response.ok) {
    throw new Error(`YouTube Data API returned ${response.status}`)
  }
  const payload = await response.json()
  const items = Array.isArray(payload.items) ? payload.items : []
  return items
    .map((item) => {
      const videoId = String(item?.id?.videoId || '').trim()
      const snippet = item?.snippet || {}
      const title = decodeXml(snippet.title || '')
      const description = cleanDescription(decodeXml(snippet.description || ''))
      const thumbUrl =
        snippet.thumbnails?.high?.url ||
        snippet.thumbnails?.medium?.url ||
        snippet.thumbnails?.default?.url ||
        (videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : '')
      return {
        id: `youtube-${videoId}`,
        videoId,
        title,
        description: description || `Watch ${title} from Rank My Prop for practical prop firm research and trader insights.`,
        youtubeUrl: `https://www.youtube.com/watch?v=${videoId}`,
        thumbUrl,
        authorName: decodeXml(snippet.channelTitle || 'Rank My Prop'),
        publishedAt: String(snippet.publishedAt || '').trim(),
      }
    })
    .filter((video) => video.videoId && video.title)
    .sort((a, b) => Date.parse(b.publishedAt || '') - Date.parse(a.publishedAt || ''))
}

async function fetchViaAtomFeed(channelId, limit) {
  const feedUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`
  const response = await fetch(feedUrl, {
    headers: { 'User-Agent': 'RankMyProp/1.0 (+https://www.rankmyprop.in)' },
    signal: AbortSignal.timeout(8000),
  })
  if (!response.ok) throw new Error(`YouTube feed returned ${response.status}`)
  return parseFeed(await response.text(), limit)
}

module.exports = async function youtubeLatest(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const rawLimit = Number(req.query?.limit || 3)
  const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(6, Math.round(rawLimit))) : 3
  const cacheKey = `yt:${limit}`
  const cached = memoryCache.get(cacheKey)
  if (cached && Date.now() - cached.time < CACHE_TTL_MS) {
    res.setHeader('Cache-Control', 'public, s-maxage=900, stale-while-revalidate=3600')
    return res.status(200).json(cached.payload)
  }

  const apiKey = String(process.env.YOUTUBE_API_KEY || '').trim()
  try {
    const channelId = await resolveChannelId(apiKey)
    let source = 'youtube-feed'
    let videos = []

    if (apiKey) {
      try {
        videos = await fetchViaYouTubeDataApi(apiKey, channelId, limit)
        source = 'youtube-data-api-v3'
      } catch (apiErr) {
        console.warn('[youtube-latest] Data API v3 fallback to feed:', apiErr?.message || apiErr)
      }
    }

    if (!videos.length) {
      videos = await fetchViaAtomFeed(channelId, limit)
      source = 'youtube-feed'
    }

    const payload = { channelId, source, fetchedAt: new Date().toISOString(), videos }
    memoryCache.set(cacheKey, { time: Date.now(), payload })
    res.setHeader('Cache-Control', 'public, s-maxage=900, stale-while-revalidate=3600')
    return res.status(200).json(payload)
  } catch (error) {
    console.error('[youtube-latest]', error)
    if (cached?.payload) {
      return res.status(200).json({ ...cached.payload, stale: true })
    }
    return res.status(502).json({ error: 'Latest videos are temporarily unavailable', videos: [] })
  }
}
