import { useMemo, useSyncExternalStore } from 'react'
import { useLocation } from 'react-router-dom'
import { BRAND_NAME } from '../constants/brand'
import { useI18n } from '../i18n/I18nContext'
import { getConsentStatus, subscribeConsent } from '../analytics/consent'
import { isMetaPixelEnabled, isTrackablePath } from '../analytics/metaPixel'
import { buildWaMeUrl } from '../utils/whatsapp'
import { WhatsAppGlyph } from './social/SocialIcons'
import './FloatingWhatsApp.css'

/**
 * Persistent public WhatsApp CTA — hidden on owner/superadmin via App chrome gate.
 */
const FloatingWhatsApp = () => {
  const { t } = useI18n()
  const { pathname } = useLocation()
  const consent = useSyncExternalStore(subscribeConsent, getConsentStatus, () => 'unknown')

  const href = useMemo(
    () => buildWaMeUrl(t('floatingWhatsApp.message', { brand: BRAND_NAME })),
    [t],
  )

  const lift = useMemo(() => {
    const cookieUp =
      consent === 'unknown'
      && isMetaPixelEnabled()
      && isTrackablePath(pathname)
    // Car-details mobile dock leaves a right gutter for this float — keep default height.
    if (cookieUp) return 'cookie'
    return 'default'
  }, [consent, pathname])

  return (
    <div className="hdn-wa-float" data-lift={lift}>
      <span className="hdn-wa-float__tip" role="note">
        {t('floatingWhatsApp.tooltip')}
      </span>
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="hdn-wa-float__link"
        aria-label={t('floatingWhatsApp.aria', { brand: BRAND_NAME })}
        data-analytics-source="floating_whatsapp"
        data-social-network="whatsapp"
        title={t('floatingWhatsApp.tooltip')}
      >
        <WhatsAppGlyph className="h-[1.55rem] w-[1.55rem]" />
      </a>
    </div>
  )
}

export default FloatingWhatsApp
