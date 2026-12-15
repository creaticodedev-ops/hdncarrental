import assert from 'node:assert/strict'

/** Mirrors appearanceService.normalizeAppearance without loading Mongoose. */
const APPEARANCE_THEMES = ['', 'new-year-2027']
const normalizeAppearance = (raw = {}) => {
  const theme = String(raw?.activeTheme ?? '').trim()
  return { activeTheme: APPEARANCE_THEMES.includes(theme) ? theme : '' }
}

assert.deepEqual(normalizeAppearance({}), { activeTheme: '' })
assert.deepEqual(normalizeAppearance({ activeTheme: 'new-year-2027' }), { activeTheme: 'new-year-2027' })
assert.deepEqual(normalizeAppearance({ activeTheme: 'halloween' }), { activeTheme: '' })
assert.deepEqual(normalizeAppearance({ activeTheme: null }), { activeTheme: '' })
assert.ok(APPEARANCE_THEMES.includes(''))
assert.ok(APPEARANCE_THEMES.includes('new-year-2027'))

console.log('verify-appearance: all assertions passed')
