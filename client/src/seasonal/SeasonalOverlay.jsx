import { Suspense, useEffect, useMemo, useState } from 'react'
import { isKnownTheme, SEASONAL_THEMES } from './themes'

/**
 * Lazy-loads only the active seasonal edition.
 * `placement`: "back" (atmosphere behind hero) | "front" (décor above media).
 * When the theme is cleared, the chunk unmounts and its CSS/animations stop with it.
 */
export default function SeasonalOverlay({ themeId, placement = 'front' }) {
  const [Layer, setLayer] = useState(null)

  const entry = useMemo(
    () => (isKnownTheme(themeId) ? SEASONAL_THEMES[themeId] : null),
    [themeId],
  )

  useEffect(() => {
    let cancelled = false
    setLayer(null)
    if (!entry) return undefined

    entry.load().then((mod) => {
      if (!cancelled) setLayer(() => mod.default)
    }).catch(() => {
      if (!cancelled) setLayer(null)
    })

    return () => {
      cancelled = true
    }
  }, [entry])

  if (!entry || !Layer) return null

  return (
    <Suspense fallback={null}>
      <Layer placement={placement} />
    </Suspense>
  )
}
