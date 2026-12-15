/**
 * Registry of seasonal editions. Add a new theme here — never rebuild the homepage.
 * `activeTheme` values must match server APPEARANCE_THEMES.
 */

export const THEME_NONE = ''
export const THEME_NEW_YEAR_2027 = 'new-year-2027'

export const SEASONAL_THEMES = Object.freeze({
  [THEME_NEW_YEAR_2027]: {
    id: THEME_NEW_YEAR_2027,
    cssClass: 'hx--theme-new-year-2027',
    load: () => import('./new-year-2027/NewYear2027Layer.jsx'),
  },
})

export const isKnownTheme = (id) => Boolean(id && SEASONAL_THEMES[id])
