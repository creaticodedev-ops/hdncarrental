/**
 * Meta Pixel integration for HDN Car (Pixel ID 1213593131339160).
 *
 * Design rules
 * - Consent first: fbevents.js is NOT downloaded and no cookie is written until the
 *   visitor grants marketing consent (see ./consent.js).
 * - SPA safe: Meta's automatic pushState PageView is disabled; PageView is sent once per
 *   React Router pathname change by <MetaPixelTracker />.
 * - Single initialisation: one script tag, one fbq('init'), guarded across re-renders,
 *   HMR and consent toggles.
 * - Privacy: automatic advanced matching and automatic button/microdata events are
 *   disabled (autoConfig=false) and no customer PII is ever sent. Event parameters go
 *   through a strict allow-list.
 * - Private areas (/owner, /superadmin, /admin, /complete-booking) never reach Meta.
 * - Purchase is intentionally NOT sent from the browser: the only online payment page
 *   (/complete-booking/:token) carries a secret token in its URL. Verified Stripe
 *   payments are reported server-side through the Conversions API instead.
 */

import {
  getConsentStatus,
  isMarketingConsentGranted,
  subscribeConsent,
} from './consent'

export const META_PIXEL_ID = String(
  import.meta.env?.VITE_META_PIXEL_ID || '1213593131339160',
).trim()
export const META_CURRENCY = 'MAD'

const SCRIPT_ID = 'hdn-meta-pixel'
const FBEVENTS_SRC = 'https://connect.facebook.net/en_US/fbevents.js'
const DEDUPE_WINDOW_MS = 1500

const PRIVATE_PATH_PREFIXES = ['/owner', '/superadmin', '/admin', '/complete-booking']

const ALLOWED_PARAMS = new Set([
  'content_ids',
  'content_name',
  'content_type',
  'content_category',
  'value',
  'currency',
  'num_items',
  'search_string',
  'contact_method',
  'placement',
  'channel',
  'result_count',
  'has_dates',
  'rental_days',
])

const isBrowser = () => typeof window !== 'undefined' && typeof document !== 'undefined'

const isLocalHost = () => {
  if (!isBrowser()) return false
  const host = window.location.hostname
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host.endsWith('.local')
}

/** Pixel is active in production; on localhost only when explicitly allowed (keeps dev traffic out). */
export const isMetaPixelEnabled = () => {
  if (!isBrowser() || !/^\d{10,20}$/.test(META_PIXEL_ID)) return false
  if (isLocalHost() && import.meta.env?.VITE_META_PIXEL_ALLOW_LOCALHOST !== 'true') return false
  return true
}

/** True for any pathname that may be tracked (public marketing + reservation pages). */
export const isTrackablePath = (pathname = '') => {
  const path = String(pathname || '/')
  return !PRIVATE_PATH_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))
}

/* ------------------------------------------------------------------ */
/* Module state                                                        */
/* ------------------------------------------------------------------ */

let pixelInitialised = false
let pixelRevoked = false
let currentPath = null // last tracked pathname (null = none / private)
let pageViewSent = false
let pendingViewContent = null // { path, params, eventId } waiting for consent
const pageScope = new Set() // once-per-page-view guards, cleared on pathname change
const recentEvents = new Map()

/* ------------------------------------------------------------------ */
/* Parameter hygiene                                                   */
/* ------------------------------------------------------------------ */

const looksSensitive = (text) =>
  text.includes('@')
  || text.startsWith('data:')
  || /^\+?[\d\s().-]{7,}$/.test(text) // phone-like

export const sanitizeMetaParams = (params = {}) => {
  const out = {}
  Object.entries(params || {}).forEach(([key, value]) => {
    if (!ALLOWED_PARAMS.has(key) || value === undefined || value === null) return

    if (key === 'content_ids') {
      const ids = (Array.isArray(value) ? value : [value])
        .map((id) => String(id || '').trim())
        .filter((id) => id && id.length <= 64 && !looksSensitive(id))
        .slice(0, 10)
      if (ids.length) out.content_ids = ids
      return
    }
    if (key === 'currency') {
      if (String(value).toUpperCase() === META_CURRENCY) out.currency = META_CURRENCY
      return
    }
    if (typeof value === 'number') {
      if (!Number.isFinite(value) || value < 0) return
      out[key] = key === 'value' ? Math.round(value * 100) / 100 : value
      return
    }
    if (typeof value === 'boolean') {
      out[key] = value
      return
    }
    if (typeof value === 'string') {
      const trimmed = value.trim()
      if (!trimmed || trimmed.length > 100 || looksSensitive(trimmed)) return
      out[key] = trimmed
    }
  })
  if (out.value !== undefined && !out.currency) out.currency = META_CURRENCY
  return out
}

const passesDedupe = (key, windowMs = DEDUPE_WINDOW_MS) => {
  const now = Date.now()
  const prev = recentEvents.get(key)
  if (prev && now - prev < windowMs) return false
  recentEvents.set(key, now)
  if (recentEvents.size > 60) {
    ;[...recentEvents.entries()]
      .sort((a, b) => a[1] - b[1])
      .slice(0, 30)
      .forEach(([k]) => recentEvents.delete(k))
  }
  return true
}

/** Persistent once-guard (per browser session) for conversion events. */
const claimOnce = (key) => {
  const storageKey = `hdn_meta_once:${key}`
  try {
    if (window.sessionStorage.getItem(storageKey)) return false
    window.sessionStorage.setItem(storageKey, '1')
    return true
  } catch {
    // Storage blocked: fall back to the in-memory scope (still prevents same-page repeats).
    if (pageScope.has(storageKey)) return false
    pageScope.add(storageKey)
    return true
  }
}

/* ------------------------------------------------------------------ */
/* Pixel bootstrap                                                     */
/* ------------------------------------------------------------------ */

const installBaseCode = () => {
  if (window.fbq) return // already installed (never define twice)
  const fbq = function fbq(...args) {
    if (fbq.callMethod) fbq.callMethod(...args)
    else fbq.queue.push(args)
  }
  // Meta's loader expects these exact members.
  fbq.push = fbq
  fbq.loaded = true
  fbq.version = '2.0'
  fbq.queue = []
  window.fbq = fbq
  if (!window._fbq) window._fbq = fbq

  if (!document.getElementById(SCRIPT_ID)) {
    const script = document.createElement('script')
    script.id = SCRIPT_ID
    script.async = true
    script.src = FBEVENTS_SRC
    document.head.appendChild(script)
  }
}

/** Installs the pixel exactly once. Only call when consent is granted. */
const ensurePixel = () => {
  if (!isBrowser() || !isMetaPixelEnabled()) return false
  if (pixelInitialised) {
    // Consent was revoked earlier and has been granted again.
    if (pixelRevoked) {
      window.fbq('consent', 'grant')
      pixelRevoked = false
    }
    return true
  }

  installBaseCode()
  // SPA: we send PageView ourselves (and allow repeated PageViews across routes).
  window.fbq.disablePushState = true
  window.fbq.allowDuplicatePageViews = true
  // Must precede init: disables automatic advanced matching + automatic button/form events,
  // so hashed email/phone typed in the reservation form can never leak.
  window.fbq('set', 'autoConfig', false, META_PIXEL_ID)
  window.fbq('init', META_PIXEL_ID)
  pixelInitialised = true
  return true
}

const expireCookie = (name, domain) => {
  const base = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`
  document.cookie = domain ? `${base}; domain=${domain}` : base
}

const clearMetaCookies = () => {
  if (!isBrowser()) return
  const host = window.location.hostname
  const parts = host.split('.')
  const domains = new Set([undefined, host])
  for (let i = 1; i < parts.length - 1; i += 1) domains.add(`.${parts.slice(i).join('.')}`)
  domains.add(`.${host}`)
  ;['_fbp', '_fbc'].forEach((name) => domains.forEach((domain) => expireCookie(name, domain)))
}

const fbqTrack = (name, params, eventId) => {
  if (eventId) window.fbq('track', name, params, { eventID: eventId })
  else window.fbq('track', name, params)
}

/** Pixel is allowed to emit for the page the visitor is on right now. */
const canSend = () =>
  isBrowser()
  && isMetaPixelEnabled()
  && isMarketingConsentGranted()
  && isTrackablePath(window.location.pathname)

/* ------------------------------------------------------------------ */
/* Public tracking API                                                 */
/* ------------------------------------------------------------------ */

const sendPageView = () => {
  if (pageViewSent || currentPath === null || !canSend() || !ensurePixel()) return
  pageViewSent = true
  fbqTrack('PageView', {})
}

const flushPending = () => {
  sendPageView()
  if (pendingViewContent && pendingViewContent.path === currentPath && canSend() && ensurePixel()) {
    const { params, eventId } = pendingViewContent
    pendingViewContent = null
    if (!pageScope.has(eventId)) {
      pageScope.add(eventId)
      fbqTrack('ViewContent', params)
    }
  }
}

/** Call on every React Router pathname change (not on query-string-only changes). */
export const trackPageView = (pathname) => {
  if (!isBrowser()) return
  const path = String(pathname || '/')
  if (path === currentPath && pageViewSent) return // duplicate effect run (e.g. StrictMode)

  if (!isTrackablePath(path)) {
    currentPath = null
    pageViewSent = false
    pendingViewContent = null
    pageScope.clear()
    return
  }

  if (path !== currentPath) {
    currentPath = path
    pageViewSent = false
    pageScope.clear()
    if (pendingViewContent && pendingViewContent.path !== path) pendingViewContent = null
  }
  sendPageView()
}

const sendStandardEvent = (name, rawParams, { eventId, dedupeKey, once } = {}) => {
  if (!canSend()) return false
  const params = sanitizeMetaParams(rawParams)
  if (!passesDedupe(dedupeKey || `${name}:${JSON.stringify(params)}:${eventId || ''}`)) return false
  if (once && !claimOnce(once)) return false
  if (!ensurePixel()) return false
  fbqTrack(name, params, eventId)
  return true
}

export const carContentParams = (car, extra = {}) => {
  if (!car) return { ...extra }
  const name = [car.brand, car.model].filter(Boolean).join(' ').trim()
  return {
    content_type: 'product',
    content_ids: car._id ? [String(car._id)] : undefined,
    content_name: name || undefined,
    content_category: car.category || undefined,
    ...extra,
  }
}

/** ViewContent — vehicle detail page. `value` = public daily price (MAD). */
export const trackViewContent = (car) => {
  if (!isBrowser() || !car?._id) return
  const path = window.location.pathname
  if (!isTrackablePath(path)) return
  const eventId = `vc:${path}:${car._id}`
  if (pageScope.has(eventId)) return

  const daily = Number(car.pricePerDay)
  const params = sanitizeMetaParams(
    carContentParams(car, Number.isFinite(daily) && daily > 0 ? { value: daily } : {}),
  )

  if (!canSend()) {
    // Consent not decided yet (banner showing): remember the page view, flush on grant.
    if (getConsentStatus() === 'unknown') pendingViewContent = { path, params, eventId }
    return
  }
  if (!ensurePixel()) return
  pageScope.add(eventId)
  fbqTrack('ViewContent', params)
}

/** Search — real availability search (not the hero click that navigates to it). */
export const trackSearch = ({ location, category, resultCount, hasDates, pickupDate, returnDate } = {}) => {
  if (!isBrowser()) return
  const key = `search:${location || ''}|${category || ''}|${pickupDate || ''}|${returnDate || ''}`
  if (pageScope.has(key)) return
  const sent = sendStandardEvent('Search', {
    search_string: location,
    content_category: category,
    content_type: 'product',
    result_count: typeof resultCount === 'number' ? resultCount : undefined,
    has_dates: typeof hasDates === 'boolean' ? hasDates : undefined,
  })
  if (sent) pageScope.add(key)
}

/** InitiateCheckout — validated reservation submission starts. Once per vehicle + dates. */
export const trackInitiateCheckout = ({ car, value, pickupDate, returnDate, channel } = {}) => {
  if (!car?._id) return
  sendStandardEvent(
    'InitiateCheckout',
    carContentParams(car, {
      value: Number.isFinite(Number(value)) ? Number(value) : undefined,
      num_items: 1,
      channel,
    }),
    { once: `ic:${car._id}:${pickupDate || ''}:${returnDate || ''}` },
  )
}

/** Deterministic id shared with the server (Conversions API) for deduplication. */
export const leadEventId = (reservationId) => `lead_${reservationId}`

/** Lead — reservation request accepted by the server. Call only after a success response. */
export const trackLead = ({ car, value, reservationId, channel } = {}) => {
  if (!reservationId) return
  const eventId = leadEventId(reservationId)
  sendStandardEvent(
    'Lead',
    carContentParams(car, {
      value: Number.isFinite(Number(value)) ? Number(value) : undefined,
      num_items: 1,
      channel,
    }),
    { eventId, dedupeKey: eventId, once: eventId },
  )
}

/** Contact — click on a phone, e-mail or WhatsApp link. */
export const trackContact = ({ method, placement } = {}) => {
  if (!method) return
  sendStandardEvent('Contact', { contact_method: method, placement: placement || 'page' })
}

/**
 * First-party browser identifiers for the Conversions API (only when consent is granted).
 * `_fbp` / `_fbc` are Meta's own pseudonymous cookie values, not customer PII.
 */
export const getMetaBrowserIds = () => {
  if (!isBrowser() || !canSend()) return null
  const read = (name) => {
    const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`))
    return match ? decodeURIComponent(match[1]) : ''
  }
  const fbp = read('_fbp')
  const fbc = read('_fbc')
  return { fbp: fbp || undefined, fbc: fbc || undefined }
}

/* ------------------------------------------------------------------ */
/* Contact-click binding + consent wiring                              */
/* ------------------------------------------------------------------ */

const WHATSAPP_HOSTS = new Set(['wa.me', 'api.whatsapp.com', 'web.whatsapp.com', 'whatsapp.com', 'www.whatsapp.com'])

export const classifyContactHref = (href = '', networkHint = '') => {
  const hint = String(networkHint || '').toLowerCase()
  if (hint === 'whatsapp' || hint === 'instagram' || hint === 'tiktok' || hint === 'phone' || hint === 'email') {
    return hint
  }
  const value = String(href || '').trim()
  if (!value) return null
  const lower = value.toLowerCase()
  if (lower.startsWith('tel:')) return 'phone'
  if (lower.startsWith('mailto:')) return 'email'
  try {
    const url = new URL(value, 'https://placeholder.invalid')
    const host = url.hostname.toLowerCase()
    if (url.protocol.startsWith('http') && WHATSAPP_HOSTS.has(host)) return 'whatsapp'
    if (host.includes('instagram.com')) return 'instagram'
    if (host.includes('tiktok.com')) return 'tiktok'
  } catch {
    /* not a URL */
  }
  return null
}

const placementFor = (anchor) => {
  if (anchor.dataset?.analyticsSource) return anchor.dataset.analyticsSource
  if (anchor.closest('footer')) return 'footer'
  if (anchor.closest('nav, header')) return 'header'
  if (anchor.closest('.hdn-wa-float')) return 'floating_whatsapp'
  return 'page'
}

const onDocumentClick = (event) => {
  const anchor = event.target?.closest?.('a[href]')
  if (!anchor) return
  const method = classifyContactHref(anchor.getAttribute('href'), anchor.dataset?.socialNetwork)
  if (!method) return
  trackContact({ method, placement: placementFor(anchor) })
}

const applyConsent = (status) => {
  if (status === 'granted') {
    // Never even download fbevents.js on private pages; it loads on the first public page view.
    if (!isMetaPixelEnabled() || !isTrackablePath(window.location.pathname)) return
    if (ensurePixel()) flushPending()
    return
  }
  // denied / unknown: stop everything and forget what was waiting.
  pendingViewContent = null
  if (pixelInitialised && !pixelRevoked) {
    window.fbq('consent', 'revoke')
    pixelRevoked = true
  }
  if (status === 'denied') clearMetaCookies()
}

/**
 * Wire consent + click listeners. Returns a cleanup function.
 * Safe to call more than once (each call returns its own teardown).
 */
export const initMetaPixel = () => {
  if (!isBrowser() || !isMetaPixelEnabled()) return () => {}
  document.addEventListener('click', onDocumentClick, true)
  const unsubscribe = subscribeConsent(applyConsent)
  if (isMarketingConsentGranted()) applyConsent('granted')
  return () => {
    document.removeEventListener('click', onDocumentClick, true)
    unsubscribe()
  }
}

export default {
  initMetaPixel,
  trackPageView,
  trackViewContent,
  trackSearch,
  trackInitiateCheckout,
  trackLead,
  trackContact,
  getMetaBrowserIds,
}
