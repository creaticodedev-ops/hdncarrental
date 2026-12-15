import React, { useEffect, useMemo, useState } from 'react'
import Title from '../../components/owner/Title'
import { useAppContext } from '../../context/AppContext'
import { useI18n } from '../../i18n/I18nContext'
import toast from 'react-hot-toast'
import { getErrorMessage } from '../../utils/apiError'
import BookingSettingsPanel from './settings/BookingSettingsPanel'
import OptionalServicesPanel from './settings/OptionalServicesPanel'
import PromotionsPanel from './settings/PromotionsPanel'
import WhatsAppSettingsPanel from './settings/WhatsAppSettingsPanel'
import GeneralSettingsPanel from './settings/GeneralSettingsPanel'
import CompanyBrandingPanel from './settings/CompanyBrandingPanel'
import AppearanceSettingsPanel from './settings/AppearanceSettingsPanel'
import ComingSoonPanel from './settings/ComingSoonPanel'
import { LoadingBlock, settingsUi } from './settings/settingsUi'

const emptyWhatsApp = {
  whatsappReservationNumber: '',
  whatsappConfirmationNumber: '',
}

const Settings = () => {
  const { axios, currency } = useAppContext()
  const { t } = useI18n()
  const [tab, setTab] = useState('booking')
  const [form, setForm] = useState(emptyWhatsApp)
  const [effective, setEffective] = useState({ reservationDial: '', confirmationDial: '' })
  const [bookingSettings, setBookingSettings] = useState(null)
  const [optionalServices, setOptionalServices] = useState([])
  const [companyProfile, setCompanyProfile] = useState(null)
  const [appearance, setAppearance] = useState({ activeTheme: '' })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const tabs = useMemo(() => ([
    { id: 'booking', label: t('admin.settings.tabBooking'), blurb: t('admin.settings.navBookingBlurb') },
    { id: 'promotions', label: t('admin.settings.tabPromotions'), blurb: t('admin.settings.navPromotionsBlurb') },
    { id: 'whatsapp', label: t('admin.settings.tabWhatsApp'), blurb: t('admin.settings.navWhatsAppBlurb') },
    { id: 'branding', label: t('admin.settings.tabBranding'), blurb: t('admin.settings.navBrandingBlurb') },
    { id: 'appearance', label: t('admin.settings.tabAppearance'), blurb: t('admin.settings.navAppearanceBlurb') },
    { id: 'general', label: t('admin.settings.tabGeneral'), blurb: t('admin.settings.navGeneralBlurb') },
    { id: 'future', label: t('admin.settings.tabFuture'), blurb: t('admin.settings.navFutureBlurb') },
  ]), [t])

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      const { data } = await axios.get('/api/owner/settings')
      if (!data.success) {
        const msg = data.message || t('admin.settings.loadError')
        setError(msg)
        toast.error(msg)
        return
      }
      const s = data.settings || {}
      setForm({
        whatsappReservationNumber: s.whatsappReservationNumber || '',
        whatsappConfirmationNumber: s.whatsappConfirmationNumber || '',
      })
      setEffective({
        reservationDial: s.effective?.reservationDial || '',
        confirmationDial: s.effective?.confirmationDial || '',
      })
      setBookingSettings(s.bookingSettings || null)
      setOptionalServices(Array.isArray(s.optionalServices) ? s.optionalServices : [])
      setCompanyProfile(s.companyProfile || null)
      setAppearance(s.appearance || { activeTheme: '' })
    } catch (err) {
      const msg = getErrorMessage(err)
      setError(msg)
      toast.error(msg)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [axios])

  return (
    <div className="admin-page-pad flex-1 pb-16 min-w-0 overflow-x-clip">
      <div className="admin-card px-5 py-5 sm:px-6 sm:py-6">
        <Title title={t('admin.settings.title')} subTitle={t('admin.settings.subtitle')} />
        <p className="mt-1 max-w-2xl text-sm text-[var(--admin-muted)] leading-relaxed">
          {t('admin.settings.heroHint')}
        </p>
      </div>

      <div className="mt-6 lg:grid lg:grid-cols-[15.5rem_minmax(0,1fr)] lg:gap-6 xl:grid-cols-[16.5rem_minmax(0,1fr)]">
        {/* Mobile tab rail */}
        <div className="lg:hidden overflow-x-auto pb-2 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div className="flex w-max max-w-none gap-2">
            {tabs.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex min-h-11 shrink-0 items-center rounded-full border px-4 text-sm font-semibold transition ${
                  tab === item.id
                    ? 'border-primary bg-primary text-white'
                    : 'border-borderColor bg-white text-ink/70'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* Desktop side nav */}
        <aside className={`hidden lg:block ${settingsUi.shell} p-3 h-fit sticky top-20`}>
          <p className={`${settingsUi.sectionLabel} px-3 pt-2 pb-3`}>{t('admin.settings.navLabel')}</p>
          <nav className="space-y-1">
            {tabs.map((item) => {
              const active = tab === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`w-full rounded-2xl px-3.5 py-3 text-left transition ${
                    active
                      ? 'bg-primary text-white shadow-[0_12px_28px_-18px_rgba(143,31,31,0.7)]'
                      : 'text-ink/75 hover:bg-sand/70'
                  }`}
                >
                  <span className="block text-sm font-semibold">{item.label}</span>
                  <span className={`mt-0.5 block text-[11px] leading-snug ${active ? 'text-white/80' : 'text-muted'}`}>
                    {item.blurb}
                  </span>
                </button>
              )
            })}
          </nav>
        </aside>

        <div className="mt-4 lg:mt-0 min-w-0">
          {loading ? (
            <LoadingBlock label={t('admin.settings.loading')} />
          ) : error && !bookingSettings ? (
            <div className={`${settingsUi.card} p-6 text-center`}>
              <p className="font-display text-xl text-ink">{t('admin.settings.loadError')}</p>
              <p className="mt-2 text-sm text-muted">{error}</p>
              <button type="button" onClick={load} className={`${settingsUi.btnPrimary} mt-5`}>
                {t('admin.settings.reload')}
              </button>
            </div>
          ) : (
            <>
              {tab === 'booking' && (
                <>
                  <BookingSettingsPanel
                    axios={axios}
                    initial={bookingSettings}
                    t={t}
                    onSaved={(saved) => setBookingSettings(saved)}
                  />
                  <OptionalServicesPanel
                    axios={axios}
                    initial={optionalServices}
                    t={t}
                    onSaved={setOptionalServices}
                  />
                </>
              )}
              {tab === 'promotions' && (
                <PromotionsPanel axios={axios} t={t} currency={currency || 'MAD '} />
              )}
              {tab === 'whatsapp' && (
                <WhatsAppSettingsPanel
                  axios={axios}
                  form={form}
                  setForm={setForm}
                  effective={effective}
                  onReload={load}
                  t={t}
                />
              )}
              {tab === 'branding' && (
                <CompanyBrandingPanel
                  axios={axios}
                  initial={companyProfile}
                  t={t}
                  onSaved={(saved) => setCompanyProfile(saved)}
                />
              )}
              {tab === 'appearance' && (
                <AppearanceSettingsPanel
                  axios={axios}
                  initial={appearance}
                  t={t}
                  onSaved={(saved) => setAppearance(saved)}
                />
              )}
              {tab === 'general' && (
                <GeneralSettingsPanel
                  bookingSettings={bookingSettings}
                  effective={effective}
                  t={t}
                  onNavigate={setTab}
                />
              )}
              {tab === 'future' && <ComingSoonPanel t={t} />}
            </>
          )}
        </div>
      </div>
    </div>
  )
}

export default Settings
