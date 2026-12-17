import { useEffect, useState } from 'react'

type HomeHeroRecord = {
  id?: string
  heading?: string
  paragraph?: string
}

const CACHE_KEY = 'rmp:last-good-route-content:home-hero'

function isValidHomeRecord(record?: HomeHeroRecord | null): record is HomeHeroRecord {
  if (!record || record.id !== 'home-hero') return false
  const h = String(record.heading || '').trim().toLowerCase()
  const p = String(record.paragraph || '').trim().toLowerCase()
  if (h === 'index insights for traders' && p.startsWith('explore this index section')) return false
  return Boolean(String(record.heading || '').trim() || String(record.paragraph || '').trim())
}

function readInitialHomeContent(): HomeHeroRecord | null {
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null') as HomeHeroRecord | null
    if (isValidHomeRecord(cached) && String(cached.heading || '').trim()) return cached
  } catch {
    // ignore storage errors
  }
  const ssr = (window as Window & { __RMP_SSR_BOOTSTRAP?: HomeHeroRecord }).__RMP_SSR_BOOTSTRAP
  return isValidHomeRecord(ssr) ? ssr : null
}

function HomeHero() {
  const [homeContent, setHomeContent] = useState<HomeHeroRecord | null>(() => readInitialHomeContent())

  useEffect(() => {
    const applyIfChanged = (next?: HomeHeroRecord | null) => {
      if (!isValidHomeRecord(next)) return
      setHomeContent((prev) => {
        const nextHeading = String(next.heading || '').trim()
        const nextParagraph = String(next.paragraph || '').trim()
        if (
          prev
          && String(prev.heading || '').trim() === nextHeading
          && String(prev.paragraph || '').trim() === nextParagraph
        ) {
          return prev
        }
        return { id: 'home-hero', heading: nextHeading, paragraph: nextParagraph }
      })
    }

    const onRuntimeUpdate = (event: Event) => {
      const detail = (event as CustomEvent<{ id?: string; record?: HomeHeroRecord }>).detail
      if (detail?.id === 'home-hero' && detail.record) applyIfChanged(detail.record)
    }

    const onStorageSync = (event: StorageEvent) => {
      if (event.key !== CACHE_KEY) return
      try {
        const next = JSON.parse(event.newValue || 'null') as HomeHeroRecord | null
        applyIfChanged(next)
      } catch {
        // ignore parse errors
      }
    }

    window.addEventListener('rmp:route-content-updated', onRuntimeUpdate)
    window.addEventListener('storage', onStorageSync)

    if (!document.querySelector('script[data-home-hero]')) {
      const script = document.createElement('script')
      script.src = '/home-hero.js'
      script.dataset.homeHero = 'true'
      document.body.appendChild(script)
    }

    return () => {
      window.removeEventListener('rmp:route-content-updated', onRuntimeUpdate)
      window.removeEventListener('storage', onStorageSync)
    }
  }, [])

  const defaultHeading = 'Compare top ranked prop firms. Built for serious traders.'
  const customHeading = homeContent?.heading && homeContent.heading.trim() !== defaultHeading ? homeContent.heading.trim() : ''

  const renderHeading = () => {
    if (!customHeading) {
      return (
        <>
          Compare top <span className="word-wrap"><span id="rotateWord" className="gradient-text word-animate">ranked</span></span> prop firms.<br />
          Built for serious traders.
        </>
      )
    }
    const match = customHeading.match(/\b(ranked|verified|trusted|best|top)\b/i)
    if (match && match.index !== undefined) {
      const before = customHeading.slice(0, match.index)
      const word = match[0]
      const after = customHeading.slice(match.index + word.length)
      return (
        <>
          {before}
          <span className="gradient-text">{word}</span>
          {after}
        </>
      )
    }
    return customHeading
  }

  return (
    <main className="hero-stage">
      <section className="home-hero-bg" aria-labelledby="hero-title">
        <div className="hero-shell">
          <a className="hero-badge" href="#offer-wall">
            <span>Independent Prop Firm Research</span>
            <span>See Who Ranks #1 in 2026 →</span>
          </a>

          <h1 id="hero-title" className="hero-title" data-rmp-route-heading>
            {renderHeading()}
          </h1>

          <p className="hero-copy" data-rmp-route-hero>{homeContent?.paragraph || <>Find the best prop firms, exclusive discount codes, verified payout proofs, and<br className="desktop-break" /> trading tools — all in one place.</>}</p>

          <div className="hero-actions">
            <a href="/reviews" className="outline-btn"><span aria-hidden="true">▶</span> Explore Prop Firm Reviews</a>
            <a href="/bestprop" className="glow-btn">See Top Ranked Firms</a>
          </div>

          <div className="hero-offers" id="offer-wall">
            <section className="hero-offer-panel" aria-labelledby="heroOffersTitle">
              <div className="hero-offer-head">
                <div className="hero-offer-nav">
                  <button id="heroOffersPrev" type="button" aria-label="Previous offer page">❮</button>
                  <span className="hero-offer-dots" id="heroOffersDots" />
                  <button id="heroOffersNext" type="button" aria-label="Next offer page">❯</button>
                </div>
                <h2 className="hero-offer-title" id="heroOffersTitle">Current Forex Offers</h2>
              </div>
              <div className="hero-offer-grid-wrap">
                <div className="hero-offer-grid" id="heroOffersGrid" />
              </div>
            </section>

            <section className="hero-offer-panel" aria-labelledby="heroFuturesTitle">
              <div className="hero-offer-head">
                <h2 className="hero-offer-title" id="heroFuturesTitle">Most Popular Futures Prop Firms</h2>
              </div>
              <div className="hero-future-list" id="heroFuturesList" />
            </section>
          </div>
        </div>
      </section>
    </main>
  )
}

export default HomeHero
