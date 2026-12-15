import { useEffect, useMemo, useState } from 'react'
import { useI18n } from '../../i18n/I18nContext'
import { NY2027_ASSETS as A } from './assets'
import Snowfall from './Snowfall'
import './newYear2027.css'

/**
 * New Year 2027 decorative layer for the HDN CAR hero.
 * - pointer-events: none everywhere (never blocks booking / nav)
 * - Unmounts with the theme → CSS animations and snowfall stop, assets unload
 * - Does not alter the booking form DOM or its layout metrics
 */
export default function NewYear2027Layer() {
  const { t } = useI18n()
  const [entered, setEntered] = useState(false)

  const density = useMemo(() => {
    if (typeof window === 'undefined') return 'desktop'
    const w = window.innerWidth
    if (w < 640) return 'mobile'
    if (w < 1024) return 'tablet'
    return 'desktop'
  }, [])

  useEffect(() => {
    const id = window.requestAnimationFrame(() => setEntered(true))
    return () => window.cancelAnimationFrame(id)
  }, [])

  return (
    <div
      className={`ny27${entered ? ' is-in' : ''}`}
      aria-hidden="true"
      data-seasonal-theme="new-year-2027"
    >
      <div className="ny27-atmosphere">
        <img
          className="ny27-panorama"
          src={A.panorama.src}
          srcSet={A.panorama.srcSet}
          sizes={A.panorama.sizes}
          alt=""
          decoding="async"
          loading="lazy"
          draggable={false}
        />
        <span className="ny27-ivory-veil" />
        <span className="ny27-champagne-glow" />
      </div>

      <Snowfall density={density} />

      <img
        className="ny27-corner ny27-corner--tl"
        src={A.corner.src}
        srcSet={A.corner.srcSet}
        sizes={A.corner.sizes}
        alt=""
        decoding="async"
        loading="lazy"
        draggable={false}
      />
      <img
        className="ny27-corner ny27-corner--tr"
        src={A.corner.src}
        srcSet={A.corner.srcSet}
        sizes={A.corner.sizes}
        alt=""
        decoding="async"
        loading="lazy"
        draggable={false}
      />

      <span className="ny27-lights ny27-lights--tl" />
      <span className="ny27-lights ny27-lights--tr" />

      <div className="ny27-greeting">
        <img
          className="ny27-greeting-img"
          src={A.greeting.src}
          srcSet={A.greeting.srcSet}
          sizes={A.greeting.sizes}
          alt=""
          decoding="async"
          loading="lazy"
          draggable={false}
        />
        <span className="ny27-greeting-shimmer" />
        <span className="ny27-greeting-label">{t('seasonal.newYear2027.greeting')}</span>
      </div>

      <span className="ny27-car-sweep" />
      <span className="ny27-car-reflection" />

      <img
        className="ny27-ribbons"
        src={A.ribbons.src}
        srcSet={A.ribbons.srcSet}
        sizes={A.ribbons.sizes}
        alt=""
        decoding="async"
        loading="lazy"
        draggable={false}
      />

      <img
        className="ny27-gifts ny27-gifts--left"
        src={A.gifts.src}
        srcSet={A.gifts.srcSet}
        sizes={A.gifts.sizes}
        alt=""
        decoding="async"
        loading="lazy"
        draggable={false}
      />
      <img
        className="ny27-gifts ny27-gifts--right"
        src={A.gifts.src}
        srcSet={A.gifts.srcSet}
        sizes={A.gifts.sizes}
        alt=""
        decoding="async"
        loading="lazy"
        draggable={false}
      />

      <span className="ny27-bauble ny27-bauble--br" />
    </div>
  )
}
