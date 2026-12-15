import { BRAND_NAME, INSTAGRAM_URL, TIKTOK_URL } from '../../constants/brand'
import { buildWaMeUrl } from '../../utils/whatsapp'
import { useI18n } from '../../i18n/I18nContext'
import { InstagramGlyph, TikTokGlyph, WhatsAppGlyph } from './SocialIcons'

const circleBase =
  'inline-flex items-center justify-center rounded-full text-white shadow-[0_10px_24px_-12px_rgba(22,18,16,0.45)] transition duration-300 ease-out will-change-transform hover:-translate-y-0.5 hover:scale-[1.06] hover:shadow-[0_16px_28px_-14px_rgba(22,18,16,0.5)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:scale-[0.98] motion-reduce:transition-none motion-reduce:hover:translate-y-0 motion-reduce:hover:scale-100'

/**
 * Premium circular social buttons — Instagram, TikTok, WhatsApp.
 * @param {'labeled'|'compact'} variant
 * @param {string} source analytics placement id
 */
const SocialFollow = ({
  variant = 'labeled',
  source = 'social',
  className = '',
  whatsappMessage,
}) => {
  const { t } = useI18n()
  const waHref = buildWaMeUrl(whatsappMessage || t('social.whatsappMessage', { brand: BRAND_NAME }))

  const sizeClass = variant === 'compact' ? 'h-10 w-10' : 'h-12 w-12'

  const items = [
    {
      id: 'instagram',
      href: INSTAGRAM_URL,
      label: t('social.instagram'),
      aria: t('social.instagramAria', { brand: BRAND_NAME }),
      className: `${circleBase} ${sizeClass} bg-[linear-gradient(45deg,#f58529_0%,#dd2a7b_45%,#8134af_75%,#515bd4_100%)] focus-visible:outline-[#dd2a7b]`,
      Icon: InstagramGlyph,
    },
    {
      id: 'tiktok',
      href: TIKTOK_URL,
      label: t('social.tiktok'),
      aria: t('social.tiktokAria', { brand: BRAND_NAME }),
      className: `${circleBase} ${sizeClass} bg-ink focus-visible:outline-ink`,
      Icon: TikTokGlyph,
    },
    {
      id: 'whatsapp',
      href: waHref,
      label: t('social.whatsapp'),
      aria: t('social.whatsappAria', { brand: BRAND_NAME }),
      className: `${circleBase} ${sizeClass} bg-[#25D366] focus-visible:outline-[#25D366]`,
      Icon: WhatsAppGlyph,
    },
  ]

  return (
    <div className={className}>
      {variant === 'labeled' ? (
        <div className="mb-5 flex flex-wrap items-end justify-between gap-2">
          <p className="text-base font-semibold text-ink">{t('social.followTitle')}</p>
          <p className="text-sm text-muted">{t('social.followHint')}</p>
        </div>
      ) : null}
      <ul
        className={`flex flex-wrap items-start justify-center gap-6 sm:gap-8 ${
          variant === 'compact' ? 'justify-start gap-3 sm:gap-3' : ''
        }`}
      >
        {items.map(({ id, href, label, aria, className: btnClass, Icon }) => (
          <li key={id} className={variant === 'labeled' ? 'flex w-[4.75rem] flex-col items-center gap-2' : ''}>
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={aria}
              data-analytics-source={`${source}_${id}`}
              data-social-network={id}
              className={btnClass}
            >
              <Icon className={variant === 'compact' ? 'h-[1.15rem] w-[1.15rem]' : 'h-5 w-5'} />
            </a>
            {variant === 'labeled' ? (
              <span className="text-center text-xs font-medium text-ink/80">{label}</span>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  )
}

export default SocialFollow
