import { useCallback, useEffect, useState } from 'react'
import axios from 'axios'
import { resolveApiBaseUrl } from '../utils/apiBase'
import { isKnownTheme, THEME_NONE } from './themes'

const POLL_MS = 45_000
const publicApi = axios.create({ baseURL: resolveApiBaseUrl() })

let cachedTheme = THEME_NONE
let cachedReady = false
const listeners = new Set()

const emit = () => {
  listeners.forEach((listener) => {
    try {
      listener({ activeTheme: cachedTheme, ready: cachedReady })
    } catch {
      /* ignore */
    }
  })
}

const applyTheme = (theme) => {
  const next = isKnownTheme(theme) ? theme : THEME_NONE
  const changed = next !== cachedTheme || !cachedReady
  cachedTheme = next
  cachedReady = true
  if (changed) emit()
}

export const fetchSeasonalAppearance = async () => {
  try {
    // Local-only preview override for visual QA (never shipped via production builds).
    if (import.meta.env.DEV && typeof window !== 'undefined') {
      const preview = new URLSearchParams(window.location.search).get('seasonalPreview')
      if (preview !== null) {
        applyTheme(isKnownTheme(preview) ? preview : THEME_NONE)
        return cachedTheme
      }
    }
    const { data } = await publicApi.get('/api/user/appearance')
    applyTheme(data?.success ? data.appearance?.activeTheme : THEME_NONE)
  } catch {
    // Fail closed: keep the original homepage if the API is unreachable.
    applyTheme(THEME_NONE)
  }
  return cachedTheme
}

/** Imperative refresh after an admin save (same tab). */
export const refreshSeasonalAppearance = () => fetchSeasonalAppearance()

/**
 * Public seasonal theme for the marketing site.
 * Source of truth is the database via `/api/user/appearance` — not localStorage.
 */
export default function useSeasonalTheme() {
  const [state, setState] = useState(() => ({
    activeTheme: cachedTheme,
    ready: cachedReady,
  }))

  const refresh = useCallback(() => fetchSeasonalAppearance(), [])

  useEffect(() => {
    const listener = (next) => setState(next)
    listeners.add(listener)
    if (!cachedReady) fetchSeasonalAppearance()
    else setState({ activeTheme: cachedTheme, ready: cachedReady })

    const onVisible = () => {
      if (document.visibilityState === 'visible') fetchSeasonalAppearance()
    }
    const interval = window.setInterval(fetchSeasonalAppearance, POLL_MS)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)

    return () => {
      listeners.delete(listener)
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
    }
  }, [])

  return {
    activeTheme: state.activeTheme,
    ready: state.ready,
    enabled: Boolean(state.activeTheme),
    refresh,
  }
}
