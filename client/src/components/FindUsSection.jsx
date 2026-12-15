import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion as Motion } from 'framer-motion'
import { assets } from '../assets/assets'
import { useI18n } from '../i18n/I18nContext'
import { NAP, AGENCY_MAP } from '../seo/constants'
import { BRAND_NAME } from '../constants/brand'
import { buildWaMeUrl } from '../utils/whatsapp'
import { booking } from './ui/bookingUi'
import SocialFollow from './social/SocialFollow'

const fadeUp = {
  hidden: { opacity: 0, y: 18 },
  show: (i = 0) => ({
    opacity: 1,
    y: 0,
    transition: { duration: 0.5, delay: i * 0.06, ease: [0.22, 1, 0.36, 1] },
  }),
}

const PinIcon = ({ className = 'h-4 w-4' }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
    <path strokeLinecap="round" strokeLinejoin="round" d="M12 21s6-5.1 6-10a6 6 0 10-12 0c0 4.9 6 10 6 10z" />
    <circle cx="12" cy="11" r="2.1" />
  </svg>
)

const PhoneIcon = () => (
  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M2.5 5.5c0-1.2.9-2.2 2.1-2.3l2.6-.2c.9-.1 1.7.4 2.1 1.2l1.1 2.3c.3.7.2 1.5-.4 2l-1.2 1c1.2 2.3 3.1 4.2 5.4 5.4l1-1.2c.5-.6 1.3-.7 2-.4l2.3 1.1c.8.4 1.3 1.2 1.2 2.1l-.2 2.6c-.1 1.2-1.1 2.1-2.3 2.1C9.6 21.2 2.8 14.4 2.5 5.5z"
    />
  </svg>
)

const ClockIcon = () => (
  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
    <circle cx="12" cy="12" r="8.25" />
    <path strokeLinecap="round" strokeLinejoin="round" d="M12 7.5V12l3 2" />
  </svg>
)

const NavIcon = () => (
  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
    <path strokeLinecap="round" strokeLinejoin="round" d="M12 3.5l7.5 16.5-7.2-3.2L5 20z" />
  </svg>
)

const WhatsAppIcon = () => (
  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
    <path d="M12.04 2c-5.5 0-9.96 4.45-9.96 9.94 0 1.75.46 3.46 1.34 4.96L2 22l5.26-1.38a9.93 9.93 0 004.78 1.22h.01c5.49 0 9.95-4.46 9.95-9.95A9.92 9.92 0 0012.04 2zm5.8 14.2c-.24.68-1.4 1.25-1.94 1.33-.5.07-1.13.1-1.82-.11-.42-.13-.96-.31-1.65-.61-2.9-1.26-4.78-4.18-4.93-4.38-.14-.2-1.2-1.6-1.2-3.05 0-1.45.76-2.16 1.03-2.45.27-.29.59-.36.79-.36h.57c.18 0 .42-.07.66.5.24.58.82 2 .89 2.15.07.14.12.32.02.51-.1.2-.15.32-.3.5-.14.17-.3.38-.43.51-.14.14-.29.29-.12.57.16.29.73 1.2 1.56 1.94 1.08.96 1.98 1.26 2.26 1.4.29.14.45.12.62-.07.16-.2.7-.81.89-1.09.18-.29.37-.24.62-.14.25.1 1.58.75 1.85.88.27.14.45.2.52.31.07.12.07.68-.17 1.36z" />
  </svg>
)

const PlaneIcon = () => (
  <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
    <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5l1.5-6 7.5-4.5L4.5 6l1.5 9 4.5 4.5z" />
    <path strokeLinecap="round" strokeLinejoin="round" d="M12 13.5V21" />
  </svg>
)

/**
 * Homepage local SEO / contact block — verified Safi NAP only.
 * Airport CTAs point at live city pages (airport desk pages publish when locations exist).
 */
const FindUsSection = () => {
  const { t } = useI18n()
  const mapRegionId = useId()
  const mapShellRef = useRef(null)
  const [mapActive, setMapActive] = useState(false)

  useEffect(() => {
    const node = mapShellRef.current
    if (!node || mapActive) return undefined

    if (typeof IntersectionObserver === 'undefined') {
      return undefined
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setMapActive(true)
          observer.disconnect()
        }
      },
      { rootMargin: '200px 0px', threshold: 0.05 },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [mapActive])

  const whatsappHref = buildWaMeUrl(t('findUs.whatsappMessage', { brand: BRAND_NAME }))
  const addressLine = `${NAP.streetAddress}, ${NAP.addressLocality} ${NAP.postalCode}, Maroc`

  return (
    <section
      className="relative overflow-hidden border-t border-borderColor/60 bg-gradient-to-b from-light via-sand/40 to-light"
      aria-labelledby="find-us-heading"
    >
      <div
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_20%_0%,_rgba(143,31,31,0.07),_transparent_55%),radial-gradient(ellipse_at_90%_80%,_rgba(143,31,31,0.05),_transparent_50%)]"
        aria-hidden
      />
      <div
        className="pointer-events-none absolute -left-16 bottom-0 h-40 w-40 rotate-12 bg-primary/[0.07] sm:h-56 sm:w-56"
        aria-hidden
        style={{ clipPath: 'polygon(0 35%, 100% 0, 100% 100%, 0 100%)' }}
      />

      <div className="page-shell page-pad relative py-14 sm:py-16 md:py-20">
        <Motion.div
          initial="hidden"
          whileInView="show"
          viewport={{ once: true, amount: 0.3 }}
          className="mx-auto max-w-3xl text-center"
        >
          <Motion.div variants={fadeUp} custom={0} className="inline-flex items-center gap-3">
            <span className="hidden h-px w-10 bg-primary/30 sm:block" aria-hidden />
            <span className={`${booking.eyebrow} inline-flex items-center gap-2`}>
              <PinIcon className="h-3.5 w-3.5" />
              {t('findUs.eyebrow')}
            </span>
            <span className="hidden h-px w-10 bg-primary/30 sm:block" aria-hidden />
          </Motion.div>

          <Motion.h2
            id="find-us-heading"
            variants={fadeUp}
            custom={1}
            className="mt-4 font-display text-[1.85rem] font-medium leading-[1.15] text-primary sm:text-4xl md:text-[2.65rem]"
          >
            {t('findUs.title')}
          </Motion.h2>
          <Motion.p
            variants={fadeUp}
            custom={2}
            className="mx-auto mt-3 max-w-2xl text-sm leading-relaxed text-muted sm:text-[15px]"
          >
            {t('findUs.subtitle')}
          </Motion.p>

          <Motion.div
            variants={fadeUp}
            custom={3}
            className="mt-7 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:flex-wrap sm:items-center"
          >
            <Link
              to="/location-voiture/casablanca"
              className={`${booking.btnPrimary} w-full sm:w-auto shadow-[0_14px_32px_-18px_rgba(143,31,31,0.65)]`}
            >
              <PlaneIcon />
              {t('findUs.linkCmn')}
              <span aria-hidden>→</span>
            </Link>
            <Link to="/location-voiture/marrakech" className={`${booking.btnSecondary} w-full border-primary/35 text-primary sm:w-auto`}>
              <PlaneIcon />
              {t('findUs.linkRak')}
              <span aria-hidden>→</span>
            </Link>
          </Motion.div>
        </Motion.div>

        <div className="mx-auto mt-10 grid max-w-6xl grid-cols-1 gap-5 lg:mt-12 lg:grid-cols-[1.15fr_0.85fr] lg:gap-6">
          <Motion.div
            ref={mapShellRef}
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.5 }}
            className="relative min-h-[18rem] overflow-hidden rounded-[1.5rem] border border-borderColor/70 bg-white shadow-[0_24px_60px_-42px_rgba(22,18,16,0.45)] sm:min-h-[22rem] lg:min-h-[26rem]"
          >
            <div className="absolute inset-0" role="region" aria-labelledby={mapRegionId}>
              <p id={mapRegionId} className="sr-only">
                {t('findUs.mapRegionLabel')}
              </p>
              {mapActive ? (
                <iframe
                  title={t('findUs.mapTitle')}
                  src={AGENCY_MAP.embedSrc}
                  className="absolute inset-0 h-full w-full border-0"
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                  allowFullScreen
                />
              ) : (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-gradient-to-br from-sand/80 via-white to-light px-6 text-center">
                  <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary ring-1 ring-primary/15">
                    <PinIcon className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="font-display text-xl text-ink">{BRAND_NAME}</p>
                    <p className="mt-1 text-sm text-muted">{addressLine}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMapActive(true)}
                    className={booking.btnPrimary}
                  >
                    {t('findUs.loadMap')}
                  </button>
                </div>
              )}
            </div>
          </Motion.div>

          <Motion.aside
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.5, delay: 0.06 }}
            className="flex min-w-0 flex-col overflow-hidden rounded-[1.5rem] border border-borderColor/70 bg-white shadow-[0_24px_60px_-42px_rgba(22,18,16,0.45)]"
          >
            <div className="bg-gradient-to-br from-primary via-primary to-primary-dull px-5 py-6 sm:px-6">
              <div className="inline-flex items-center rounded-xl bg-white/95 px-3 py-2 shadow-sm">
                <img
                  src={assets.logo}
                  alt={BRAND_NAME}
                  width={176}
                  height={44}
                  loading="lazy"
                  decoding="async"
                  className="h-8 w-auto max-w-[10rem] object-contain sm:h-9"
                />
              </div>
              <p className="mt-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-white/90">
                {t('findUs.cardTagline')}
              </p>
            </div>

            <div className="flex flex-1 flex-col gap-5 px-5 py-6 sm:px-6">
              <ul className="space-y-4 text-sm text-ink">
                <li className="flex gap-3">
                  <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/8 text-primary ring-1 ring-primary/10">
                    <PinIcon />
                  </span>
                  <div className="min-w-0">
                    <p className={booking.label}>{t('findUs.addressLabel')}</p>
                    <p className="mt-1 leading-relaxed text-ink/90">{addressLine}</p>
                  </div>
                </li>
                <li className="flex gap-3">
                  <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/8 text-primary ring-1 ring-primary/10">
                    <PhoneIcon />
                  </span>
                  <div className="min-w-0">
                    <p className={booking.label}>{t('findUs.phoneLabel')}</p>
                    <a
                      href={`tel:${NAP.telephone}`}
                      data-analytics-source="find_us"
                      className="mt-1 inline-flex text-[15px] font-semibold text-ink transition hover:text-primary"
                    >
                      {NAP.telephoneDisplay}
                    </a>
                  </div>
                </li>
                <li className="flex gap-3">
                  <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/8 text-primary ring-1 ring-primary/10">
                    <ClockIcon />
                  </span>
                  <div className="min-w-0">
                    <p className={booking.label}>{t('findUs.hoursLabel')}</p>
                    <p className="mt-1 leading-relaxed text-ink/90">{t('findUs.hours')}</p>
                  </div>
                </li>
              </ul>

              <div className="mt-auto flex flex-col gap-3 pt-2">
                <a
                  href={AGENCY_MAP.directionsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-analytics-source="find_us_directions"
                  className={booking.btnPrimary}
                >
                  <NavIcon />
                  {t('findUs.directions')}
                </a>
                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-analytics-source="find_us_whatsapp"
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-[0.9rem] border border-emerald-500/45 bg-white px-6 text-[15px] font-semibold text-emerald-700 transition duration-200 hover:border-emerald-600 hover:bg-emerald-50/80 active:scale-[0.99]"
                >
                  <WhatsAppIcon />
                  {t('findUs.whatsapp')}
                </a>
              </div>
            </div>
          </Motion.aside>
        </div>

        <Motion.div
          initial={{ opacity: 0, y: 14 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: 0.45, delay: 0.05 }}
          className="mx-auto mt-8 max-w-6xl rounded-[1.35rem] border border-borderColor/60 bg-white/90 px-5 py-6 shadow-[0_16px_40px_-36px_rgba(22,18,16,0.35)] backdrop-blur-sm sm:mt-10 sm:px-8 sm:py-7"
        >
          <SocialFollow source="find_us" variant="labeled" whatsappMessage={t('findUs.whatsappMessage', { brand: BRAND_NAME })} />
        </Motion.div>
      </div>
    </section>
  )
}

export default FindUsSection
