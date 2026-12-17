import React from 'react'
import {
  getPromotionBadgeLabel,
  getPromotionOfferLabel,
  getDisplayDailyPrices,
} from '../utils/promotionDisplay'

/**
 * Elegant, non-flashy promotion badge for catalog cards & detail pages.
 */
export default function PromotionBadge({
  promotion,
  currency = 'MAD ',
  variant = 'card',
  className = '',
  showPrice = false,
  prices: pricesProp = null,
  perDayLabel = '/day',
}) {
  if (!promotion) return null

  const badge = getPromotionBadgeLabel(promotion)
  const offer = getPromotionOfferLabel(promotion)
  const prices = showPrice
    ? (pricesProp || getDisplayDailyPrices(promotion))
    : null
  const savings =
    prices?.showStrike && Number(prices.original) > Number(prices.final)
      ? Math.round((Number(prices.original) - Number(prices.final)) * 100) / 100
      : null

  if (variant === 'inline') {
    return (
      <span
        className={`inline-flex items-center gap-2 rounded-full border border-primary/20 bg-white/95 px-2.5 py-1 text-[11px] font-semibold tracking-[0.06em] text-primary shadow-sm ${className}`}
      >
        <span className="tabular-nums">{badge}</span>
        {offer && offer !== badge ? (
          <span className="hidden max-w-[9rem] truncate font-medium normal-case tracking-normal text-ink/70 sm:inline">
            {offer}
          </span>
        ) : null}
      </span>
    )
  }

  if (variant === 'detail') {
    return (
      <aside className={`cd-promo ${className}`.trim()} aria-label={offer || badge}>
        <span className="cd-promo-spark" aria-hidden="true" />
        <span className="cd-promo-spark" aria-hidden="true" />
        <span className="cd-promo-spark" aria-hidden="true" />
        <div className="cd-promo-top">
          <span className="cd-promo-badge">{badge}</span>
          {offer && offer !== badge ? <span className="cd-promo-name">{offer}</span> : null}
        </div>
        {prices ? (
          <div className="cd-promo-body">
            {prices.showStrike ? (
              <span className="cd-promo-was">
                {currency}
                {prices.original}
              </span>
            ) : null}
            <span className="cd-promo-now">
              {currency}
              {prices.final}
              <span className="ml-1 text-sm font-sans font-medium text-muted">{perDayLabel}</span>
            </span>
            {savings != null ? (
              <span className="cd-promo-save">
                −{currency}
                {savings}
              </span>
            ) : prices.caption ? (
              <span className="cd-promo-save">{prices.caption}</span>
            ) : null}
          </div>
        ) : null}
        {promotion.requirePromoCode && promotion.code ? (
          <p className="cd-promo-meta">
            Code <span className="cd-promo-code">{promotion.code}</span>
          </p>
        ) : null}
      </aside>
    )
  }

  // card variant — sits on media (presentation only; pointer-events-none)
  return (
    <div className={`pointer-events-none absolute left-3 top-3 z-[1] max-w-[calc(100%-1.5rem)] sm:left-3.5 sm:top-3.5 ${className}`}>
      <div className="inline-flex max-w-full flex-col gap-1">
        <span
          className="inline-flex max-w-full items-center truncate rounded-full border border-white/35 bg-ink/75 px-2.5 py-1 text-[11px] font-semibold tracking-[0.1em] text-white backdrop-blur-md"
          title={badge}
        >
          {badge}
        </span>
        {offer && offer !== badge ? (
          <span
            className="inline-flex w-fit max-w-full truncate rounded-full border border-white/25 bg-white/90 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-ink/80 backdrop-blur-sm"
            title={offer}
          >
            {offer}
          </span>
        ) : null}
      </div>
    </div>
  )
}

export function PromotionPriceTag({ promotion, currency = 'MAD ', perDayLabel = '/ day', className = '' }) {
  const prices = getDisplayDailyPrices(promotion)
  if (!prices) return null

  if (!prices.showStrike) {
    return (
      <div className={`shrink-0 rounded-xl bg-white/95 px-2.5 py-2 text-right shadow-sm backdrop-blur-sm ${className}`}>
        <p className="text-sm font-semibold leading-none tabular-nums text-ink">
          {currency}{prices.original}
        </p>
        <p className="mt-1 text-[10px] text-muted">{perDayLabel}</p>
      </div>
    )
  }

  return (
    <div className={`max-w-[48%] shrink-0 rounded-xl bg-white/95 px-2 py-1.5 text-right shadow-sm backdrop-blur-sm sm:max-w-none sm:px-2.5 sm:py-2 ${className}`}>
      <p className="text-[10px] leading-none text-muted line-through tabular-nums decoration-ink/30">
        {currency}{prices.original}
      </p>
      <p className="mt-0.5 text-sm font-semibold leading-none tabular-nums text-ink">
        {currency}{prices.final}
      </p>
      <p className="mt-1 flex flex-wrap items-center justify-end gap-x-1 gap-y-0.5 text-[10px] leading-tight text-muted">
        <span>{perDayLabel}</span>
        {prices.caption ? <span className="font-semibold text-primary">{prices.caption}</span> : null}
      </p>
    </div>
  )
}
