import React, { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { AdminSwitch } from '../../../admin/ui'
import { getErrorMessage } from '../../../utils/apiError'
import { refreshSeasonalAppearance } from '../../../seasonal/useSeasonalTheme'
import { THEME_NEW_YEAR_2027, THEME_NONE } from '../../../seasonal/themes'
import { SettingsCard, StatusPill, settingsUi } from './settingsUi'

/**
 * Admin → Appearance & Seasonal Themes.
 * Persists via PUT /api/owner/settings { appearance: { activeTheme } }.
 * Default is the original homepage (activeTheme = '').
 */
export default function AppearanceSettingsPanel({
  axios,
  initial,
  t,
  onSaved,
}) {
  const [activeTheme, setActiveTheme] = useState(initial?.activeTheme || THEME_NONE)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    setActiveTheme(initial?.activeTheme || THEME_NONE)
  }, [initial?.activeTheme])

  const enabled = activeTheme === THEME_NEW_YEAR_2027

  const persist = async (nextTheme) => {
    const previous = activeTheme
    setActiveTheme(nextTheme)
    setSaving(true)
    setError('')
    try {
      const { data } = await axios.put('/api/owner/settings', {
        appearance: { activeTheme: nextTheme },
      })
      if (!data.success) {
        setActiveTheme(previous)
        const msg = data.message || t('admin.settings.appearanceSaveError')
        setError(msg)
        toast.error(msg)
        return
      }
      const saved = data.settings?.appearance || { activeTheme: nextTheme }
      setActiveTheme(saved.activeTheme || THEME_NONE)
      onSaved?.(saved)
      await refreshSeasonalAppearance()
      toast.success(
        saved.activeTheme === THEME_NEW_YEAR_2027
          ? t('admin.settings.appearanceEnabled')
          : t('admin.settings.appearanceDisabled'),
      )
    } catch (err) {
      setActiveTheme(previous)
      const msg = getErrorMessage(err) || t('admin.settings.appearanceSaveError')
      setError(msg)
      toast.error(msg)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-5">
      <SettingsCard
        soft
        eyebrow={t('admin.settings.tabAppearance')}
        title={t('admin.settings.appearanceTitle')}
        description={t('admin.settings.appearanceHint')}
        action={
          <StatusPill tone={enabled ? 'success' : 'neutral'}>
            {enabled
              ? t('admin.settings.appearanceStatusOn')
              : t('admin.settings.appearanceStatusOff')}
          </StatusPill>
        }
      >
        <div className="rounded-2xl border border-borderColor/70 bg-white/90 px-4 py-4 sm:px-5">
          <AdminSwitch
            id="seasonal-new-year-2027"
            checked={enabled}
            label={t('admin.settings.appearanceToggle')}
            description={t('admin.settings.appearanceToggleHint')}
            onChange={(next) => {
              if (saving) return
              void persist(next ? THEME_NEW_YEAR_2027 : THEME_NONE)
            }}
          />
          {saving ? (
            <p className="mt-3 text-xs text-muted">{t('admin.settings.saving')}</p>
          ) : null}
          {error ? (
            <p className="mt-3 text-xs text-[var(--admin-danger)]" role="alert">{error}</p>
          ) : null}
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-borderColor/60 bg-light/50 px-4 py-3.5">
            <p className={settingsUi.sectionLabel}>{t('admin.settings.appearanceActiveLabel')}</p>
            <p className="mt-1.5 text-sm font-semibold text-ink">
              {enabled
                ? t('admin.settings.appearanceThemeNewYear')
                : t('admin.settings.appearanceThemeDefault')}
            </p>
            <p className="mt-1 text-[12px] text-muted leading-snug">
              {t('admin.settings.appearanceScopeHint')}
            </p>
          </div>
          <div className="rounded-2xl border border-borderColor/60 bg-light/50 px-4 py-3.5">
            <p className={settingsUi.sectionLabel}>{t('admin.settings.appearanceSafetyLabel')}</p>
            <p className="mt-1.5 text-sm text-ink leading-relaxed">
              {t('admin.settings.appearanceSafetyBody')}
            </p>
          </div>
        </div>
      </SettingsCard>
    </div>
  )
}
