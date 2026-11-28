// PineTrader Pro service worker — cache-first for static, network-first for pages.
// Scope-aware: works both at a domain root and under a sub-path (GitHub Pages).
const CACHE = 'pinetrader-v5'
const SCOPE = new URL(self.registration.scope).pathname // e.g. '/' or '/PineTrader-Pro/'

const STATIC_ASSETS = [
  SCOPE,
  SCOPE + 'manifest.json',
  SCOPE + 'icons/icon-192.png',
  SCOPE + 'icons/icon-512.png',
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(STATIC_ASSETS).catch(() => {}))
  )
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)

  // never cache API or cross-origin requests
  if (url.pathname.startsWith(SCOPE + 'api/') || url.pathname.startsWith('/api/') || url.origin !== self.location.origin) return

  // static assets (Next hashed chunks, fonts, icons): cache-first
  // never cache the service worker itself, the manifest or robots — they must always be fresh
  const p = url.pathname
  if (
    p !== SCOPE + 'sw.js' &&
    p !== '/sw.js' &&
    p !== SCOPE + 'manifest.json' &&
    p !== '/manifest.json' &&
    (p.startsWith(SCOPE + '_next/static/') ||
      p.startsWith('/_next/static/') ||
      p.startsWith(SCOPE + 'icons/') ||
      p.endsWith('.woff2') ||
      p.endsWith('.css') ||
      p.endsWith('.js'))
  ) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            const copy = res.clone()
            caches.open(CACHE).then((c) => c.put(req, copy))
            return res
          })
      )
    )
    return
  }

  // navigation: network-first with cache fallback
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone()
          caches.open(CACHE).then((c) => c.put(SCOPE, copy))
          return res
        })
        .catch(() => caches.match(SCOPE))
    )
  }
})
