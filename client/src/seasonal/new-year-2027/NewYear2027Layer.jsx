import { useEffect, useMemo, useState } from 'react'
import { useI18n } from '../../i18n/I18nContext'
import { NY2027_ASSETS } from './assets'
import GoldDust from './GoldDust'
import Snowfall from './Snowfall'
import './newYear2027.css'

/**
 * New Year 2027 overlay — rendered twice from Hero:
 * placement="back"  → scenic atmosphere behind the vehicle
 * placement="front" → décor, snow, greeting above the vehicle (under booking/copy)
 */
export default function NewYear2027Layer({ placement = 'front' }) {
  const { t } = useI18n()
  const [density, setDensity] = useState('desktop')
  const [entered, setEntered] = useState(false)
  const [reducedMotion, setReducedMotion] = useState(false)

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const syncMotion = () => setReducedMotion(mq.matches)
    syncMotion()
    mq.addEventListener?.('change', syncMotion)

    const updateDensity = () => {
      const w = window.innerWidth
      if (w < 640) setDensity('mobile')
      else if (w < 1024) setDensity('tablet')
      else setDensity('desktop')
    }
    updateDensity()
    window.addEventListener('resize', updateDensity)

    const enterTimer = window.setTimeout(() => setEntered(true), 30)

    return () => {
      mq.removeEventListener?.('change', syncMotion)
      window.removeEventListener('resize', updateDensity)
      window.clearTimeout(enterTimer)
    }
  }, [])

  /* Mobile: pin greeting under copy so it never sits on the car or booking card. */
  useEffect(() => {
    if (placement !== 'front') return undefined

    const syncGreetTop = () => {
      const hero = document.querySelector('.hx--theme-new-year-2027')
      const copy = document.querySelector('.hx--theme-new-year-2027 .hx-copy')
      const front = document.querySelector('.ny27--front')
      if (!hero || !copy || !front) return
      if (window.innerWidth > 1023) {
        front.style.removeProperty('--ny27-greet-top')
        hero.style.removeProperty('--ny27-greet-slot')
        return
      }
      const heroTop = hero.getBoundingClientRect().top
      const copyBottom = copy.getBoundingClientRect().bottom
      const top = Math.max(0, copyBottom - heroTop + 6)
      front.style.setProperty('--ny27-greet-top', `${Math.round(top)}px`)
      const wrap = front.querySelector('.ny27-greeting-wrap')
      if (wrap) {
        const slot = Math.ceil(wrap.getBoundingClientRect().height + 12)
        hero.style.setProperty('--ny27-greet-slot', `${slot}px`)
      }
    }

    syncGreetTop()
    const raf = window.requestAnimationFrame(() => {
      syncGreetTop()
      window.requestAnimationFrame(syncGreetTop)
    })
    const imgTimer = window.setTimeout(syncGreetTop, 250)
    window.addEventListener('resize', syncGreetTop)
    window.addEventListener('orientationchange', syncGreetTop)
    const ro = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(syncGreetTop)
      : null
    const copy = document.querySelector('.hx--theme-new-year-2027 .hx-copy')
    const wrap = document.querySelector('.ny27--front .ny27-greeting-wrap')
    if (copy && ro) ro.observe(copy)
    if (wrap && ro) ro.observe(wrap)

    return () => {
      window.cancelAnimationFrame(raf)
      window.clearTimeout(imgTimer)
      window.removeEventListener('resize', syncGreetTop)
      window.removeEventListener('orientationchange', syncGreetTop)
      ro?.disconnect()
    }
  }, [placement, entered, density])

  const lights = useMemo(
    () => [
      { top: '10%', left: '6%', delay: '0s', size: 8 },
      { top: '16%', left: '13%', delay: '0.45s', size: 5 },
      { top: '8%', left: '21%', delay: '1.05s', size: 6 },
      { top: '13%', right: '7%', delay: '0.25s', size: 8 },
      { top: '19%', right: '15%', delay: '0.85s', size: 5 },
      { top: '9%', right: '23%', delay: '1.35s', size: 6 },
      { top: '26%', left: '4%', delay: '0.65s', size: 4 },
      { top: '24%', right: '5%', delay: '1.65s', size: 4 },
      { bottom: '24%', left: '11%', delay: '0.35s', size: 5 },
      { bottom: '20%', right: '13%', delay: '1.15s', size: 5 },
      { bottom: '30%', left: '26%', delay: '0.75s', size: 4 },
      { bottom: '28%', right: '28%', delay: '1.45s', size: 4 },
    ],
    []
  )

  const baubles = useMemo(
    () => [
      { top: '14%', left: '9%', delay: '0s', hue: 'red' },
      { top: '22%', left: '16%', delay: '0.6s', hue: 'gold' },
      { top: '12%', right: '10%', delay: '0.3s', hue: 'gold' },
      { top: '20%', right: '17%', delay: '0.9s', hue: 'red' },
    ],
    []
  )

  const rootClass = [
    'ny27',
    placement === 'back' ? 'ny27--back' : 'ny27--front',
    entered ? 'ny27--entered' : '',
    reducedMotion ? 'ny27--reduced' : '',
  ]
    .filter(Boolean)
    .join(' ')

  const { panorama, corner, gifts, ribbons, greeting } = NY2027_ASSETS

  if (placement === 'back') {
    return (
      <div className={rootClass} data-seasonal-theme="new-year-2027" data-ny27-placement="back" aria-hidden="true">
        <img
          className="ny27-scene-img"
          src={panorama.src}
          srcSet={panorama.srcSet}
          sizes={panorama.sizes}
          alt=""
          decoding="async"
          fetchPriority="low"
          draggable={false}
        />
        <div className="ny27-scene-tint" />
        <div className="ny27-scene-vignette" />
        <img
          className="ny27-ribbons"
          src={ribbons.src}
          srcSet={ribbons.srcSet}
          sizes={ribbons.sizes}
          alt=""
          decoding="async"
          draggable={false}
        />
        <div className="ny27-snowbank" />
        <img
          className="ny27-gifts ny27-gifts--left"
          src={gifts.src}
          srcSet={gifts.srcSet}
          sizes={gifts.sizes}
          alt=""
          decoding="async"
          draggable={false}
        />
        <img
          className="ny27-gifts ny27-gifts--right"
          src={gifts.src}
          srcSet={gifts.srcSet}
          sizes={gifts.sizes}
          alt=""
          decoding="async"
          draggable={false}
        />
        {!reducedMotion && <Snowfall density={density} layer="far" />}
      </div>
    )
  }

  return (
    <div className={rootClass} data-seasonal-theme="new-year-2027" data-ny27-placement="front" aria-hidden="true">
      {!reducedMotion && <Snowfall density={density} layer="near" />}
      {!reducedMotion && density !== 'mobile' && <GoldDust density={density} />}

      <img
        className="ny27-corner ny27-corner--tl"
        src={corner.src}
        srcSet={corner.srcSet}
        sizes={corner.sizes}
        alt=""
        decoding="async"
        draggable={false}
      />
      <img
        className="ny27-corner ny27-corner--tr"
        src={corner.src}
        srcSet={corner.srcSet}
        sizes={corner.sizes}
        alt=""
        decoding="async"
        draggable={false}
      />

      <div className="ny27-lights">
        {lights.map((light, index) => (
          <span
            key={`light-${index}`}
            className="ny27-light"
            style={{
              top: light.top,
              left: light.left,
              right: light.right,
              bottom: light.bottom,
              width: `${light.size}px`,
              height: `${light.size}px`,
              animationDelay: light.delay,
            }}
          />
        ))}
      </div>

      {baubles.map((b, index) => (
        <span
          key={`bauble-${index}`}
          className={`ny27-bauble ny27-bauble--${b.hue}`}
          style={{
            top: b.top,
            left: b.left,
            right: b.right,
            animationDelay: b.delay,
          }}
        />
      ))}

      <div className="ny27-greeting-wrap">
        <span className="ny27-tree" aria-hidden="true" />
        <div className="ny27-greeting-stage">
          <img
            className="ny27-greeting"
            src={greeting.src}
            srcSet={greeting.srcSet}
            sizes={greeting.sizes}
            alt={t('seasonal.newYear2027.greeting')}
            decoding="async"
            draggable={false}
          />
          <span className="ny27-shimmer" />
          <span className="ny27-spark ny27-spark--a" />
          <span className="ny27-spark ny27-spark--b" />
        </div>
      </div>

      <div className="ny27-car-glow" />
    </div>
  )
}
