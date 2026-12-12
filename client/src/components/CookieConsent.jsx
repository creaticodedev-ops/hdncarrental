import { useEffect, useState, useSyncExternalStore } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useI18n } from '../i18n/I18nContext'
import {
  CONSENT_OPEN_EVENT,
  getConsentStatus,
  setMarketingConsent,
  subscribeConsent,
} from '../analytics/consent'
import { isMetaPixelEnabled, isTrackablePath } from '../analytics/metaPixel'
import { booking } from './ui/bookingUi'

/**
 * Marketing-cookie consent banner (Meta Pixel).
 * Accept and Decline have equal weight; nothing marketing-related loads before "Accept".
 * Re-openable from the footer "Cookies" link.
 */
const CookieConsent = () => {
  const { t } = useI18n()
  const { pathname } = useLocation()
  const status = useSyncExternalStore(subscribeConsent, getConsentStatus, () => 'unknown')
  const [reopened, setReopened] = useState(false)

  useEffect(() => {
    const open = () => setReopened(true)
    window.addEventListener(CONSENT_OPEN_EVENT, open)
    return () => window.removeEventListener(CONSENT_OPEN_EVENT, open)
  }, [])

  if (!isMetaPixelEnabled() || !isTrackablePath(pathname)) return null
  if (status !== 'unknown' && !reopened) return null

  const choose = (granted) => {
    setMarketingConsent(granted)
    setReopened(false)
  }

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-label={t('cookieConsent.ariaLabel')}
      data-testid="cookie-consent"
      className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-[95] sm:left-6 sm:right-auto sm:max-w-md"
    >
      <div className={`${booking.card} p-4 sm:p-5`}>
        <p className="text-sm font-semibold text-ink">{t('cookieConsent.title')}</p>
        <p className="mt-1.5 text-xs leading-relaxed text-muted sm:text-[13px]">
          {t('cookieConsent.body')}{' '}
          <Link to="/confidentialite" className="font-medium text-primary underline underline-offset-2">
            {t('cookieConsent.privacy')}
          </Link>
        </p>
        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => choose(false)}
            data-testid="cookie-decline"
            className={`${booking.btnSecondary} !h-11 !px-4 !text-sm`}
          >
            {t('cookieConsent.decline')}
          </button>
          <button
            type="button"
            onClick={() => choose(true)}
            data-testid="cookie-accept"
            className={`${booking.btnPrimary} !h-11 !px-4 !text-sm`}
          >
            {t('cookieConsent.accept')}
          </button>
        </div>
      </div>
    </div>
  )
}

export default CookieConsent
