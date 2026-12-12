/**
 * Marketing-cookie consent store for HDN Car.
 *
 * - Opt-in only: nothing marketing-related loads until status === 'granted'.
 * - Persisted in localStorage (12 months), synced across tabs.
 * - Honours the browser "Global Privacy Control" signal (treated as a refusal).
 * - Only governs marketing trackers (Meta Pixel). Strictly necessary storage
 *   (language, admin session) is not affected.
 */

export const CONSENT_STORAGE_KEY = 'hdn_marketing_consent_v1'
export const CONSENT_OPEN_EVENT = 'hdn:open-consent-preferences'
const CONSENT_TTL_MS = 365 * 24 * 60 * 60 * 1000

const listeners = new Set()
let cachedStatus = null

const isBrowser = () => typeof window !== 'undefined'

const hasGlobalPrivacyControl = () => {
  try {
    return isBrowser() && window.navigator?.globalPrivacyControl === true
  } catch {
    return false
  }
}

const readStored = () => {
  if (!isBrowser()) return 'unknown'
  try {
    const raw = window.localStorage.getItem(CONSENT_STORAGE_KEY)
    if (!raw) return 'unknown'
    const parsed = JSON.parse(raw)
    if (parsed?.status !== 'granted' && parsed?.status !== 'denied') return 'unknown'
    if (!parsed.ts || Date.now() - Number(parsed.ts) > CONSENT_TTL_MS) return 'unknown'
    return parsed.status
  } catch {
    return 'unknown'
  }
}

const resolveStatus = () => {
  const stored = readStored()
  if (stored !== 'unknown') return stored
  // No explicit choice yet: GPC means "do not sell/share" → never opt the visitor in.
  return hasGlobalPrivacyControl() ? 'denied' : 'unknown'
}

/** 'granted' | 'denied' | 'unknown' */
export const getConsentStatus = () => {
  if (cachedStatus === null) cachedStatus = resolveStatus()
  return cachedStatus
}

export const isMarketingConsentGranted = () => getConsentStatus() === 'granted'

const emit = () => {
  const status = getConsentStatus()
  listeners.forEach((listener) => {
    try {
      listener(status)
    } catch {
      /* a failing subscriber must never break the others */
    }
  })
}

export const setMarketingConsent = (granted) => {
  const status = granted ? 'granted' : 'denied'
  if (isBrowser()) {
    try {
      window.localStorage.setItem(
        CONSENT_STORAGE_KEY,
        JSON.stringify({ status, ts: Date.now(), v: 1 }),
      )
    } catch {
      /* storage blocked: keep the in-memory choice for this page load */
    }
  }
  cachedStatus = status
  emit()
}

export const subscribeConsent = (listener) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Re-open the banner (footer "Cookies" link). */
export const openConsentPreferences = () => {
  if (!isBrowser()) return
  window.dispatchEvent(new Event(CONSENT_OPEN_EVENT))
}

if (isBrowser()) {
  // Keep every open tab in sync when the choice changes elsewhere.
  window.addEventListener('storage', (event) => {
    if (event.key !== CONSENT_STORAGE_KEY) return
    const next = resolveStatus()
    if (next === cachedStatus) return
    cachedStatus = next
    emit()
  })
}
