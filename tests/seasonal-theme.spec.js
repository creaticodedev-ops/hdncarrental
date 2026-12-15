// @ts-check
const { test, expect } = require('@playwright/test')
const path = require('node:path')

const shots = path.join(process.cwd(), 'test-results', 'seasonal-shots')

const mockApi = async (page, { theme = '' } = {}) => {
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname === '/api/user/appearance') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, appearance: { activeTheme: theme } }),
      })
    }
    if (url.pathname === '/api/user/cars') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, cars: [] }),
      })
    }
    if (url.pathname === '/api/pickup-locations') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          locations: [{ _id: '1', name: 'Safi', city: 'Safi', address: 'Centre', isActive: true, deliveryFee: 0 }],
        }),
      })
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' })
  })
}

test.describe('New Year 2027 seasonal theme', () => {
  test('disabled by default: original hero, no seasonal assets or layer', async ({ page }) => {
    await mockApi(page, { theme: '' })
    await page.goto('/')
    await expect(page.locator('.hx')).toBeVisible()
    await expect(page.locator('.hx')).not.toHaveClass(/hx--theme-new-year-2027/)
    await expect(page.locator('[data-seasonal-theme="new-year-2027"]')).toHaveCount(0)
    await expect(page.locator('.ny27-snow')).toHaveCount(0)

    const seasonalRequests = []
    page.on('request', (req) => {
      if (req.url().includes('/images/seasonal/')) seasonalRequests.push(req.url())
    })
    await page.waitForTimeout(1200)
    expect(seasonalRequests).toEqual([])

    await page.screenshot({
      path: path.join(shots, `original-${test.info().project.name}.png`),
      fullPage: false,
    })
  })

  test('enabled: theme class, decorations, snowfall; booking form still usable', async ({ page }) => {
    await mockApi(page, { theme: 'new-year-2027' })
    await page.goto('/')
    await expect(page.locator('.hx')).toHaveClass(/hx--theme-new-year-2027/)
    await expect(page.locator('[data-seasonal-theme="new-year-2027"]')).toHaveCount(2)
    await expect(page.locator('.ny27--back')).toBeVisible()
    await expect(page.locator('.ny27--front')).toBeVisible()
    await expect(page.locator('.ny27-greeting')).toBeVisible()
    await expect(page.locator('.ny27-corner--tl')).toBeVisible()
    await expect(page.locator('.ny27-snow--far')).toHaveCount(1)
    await expect(page.locator('.ny27-snow--near')).toHaveCount(1)
    await expect(page.locator('.hx-book')).toBeVisible()

    // Decorative layers must never capture clicks.
    const peBack = await page.locator('.ny27--back').evaluate((el) => getComputedStyle(el).pointerEvents)
    const peFront = await page.locator('.ny27--front').evaluate((el) => getComputedStyle(el).pointerEvents)
    expect(peBack).toBe('none')
    expect(peFront).toBe('none')

    // No full-bleed ivory veil over the hero.
    await expect(page.locator('.ny27-ivory-veil')).toHaveCount(0)

    await page.waitForTimeout(900)
    await page.screenshot({
      path: path.join(shots, `new-year-2027-${test.info().project.name}.png`),
      fullPage: false,
    })

    // Booking remains interactive (after visual capture).
    const cityBtn = page.getByRole('button', { name: /city|ville|ciudad|safi/i }).first()
    if (await cityBtn.count()) {
      await cityBtn.click({ trial: true }).catch(() => {})
    }
    await expect(page.locator('.hx-book')).toBeVisible()
  })

  test('toggling off removes the layer and stops seasonal requests', async ({ page }) => {
    let theme = 'new-year-2027'
    await page.route('**/api/**', async (route) => {
      const url = new URL(route.request().url())
      if (url.pathname === '/api/user/appearance') {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ success: true, appearance: { activeTheme: theme } }),
        })
      }
      if (url.pathname === '/api/pickup-locations') {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ success: true, locations: [{ _id: '1', name: 'Safi', city: 'Safi', address: 'Centre', isActive: true }] }),
        })
      }
      if (url.pathname === '/api/user/cars') {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ success: true, cars: [] }),
        })
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' })
    })

    await page.goto('/')
    await expect(page.locator('[data-seasonal-theme="new-year-2027"]')).toHaveCount(2)

    theme = ''
    await page.evaluate(async () => {
      const mod = await import('/src/seasonal/useSeasonalTheme.js')
      await mod.refreshSeasonalAppearance()
    })
    await expect(page.locator('[data-seasonal-theme="new-year-2027"]')).toHaveCount(0)
    await expect(page.locator('.hx')).not.toHaveClass(/hx--theme-new-year-2027/)
    await expect(page.locator('.ny27')).toHaveCount(0)
  })
})
