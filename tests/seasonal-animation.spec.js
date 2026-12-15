// @ts-check
const { test, expect } = require('@playwright/test')
const path = require('node:path')
const fs = require('node:fs')

const outDir = path.join(process.cwd(), 'docs', 'seasonal-preview')

test.use({
  viewport: { width: 1440, height: 900 },
  video: { mode: 'on', size: { width: 1440, height: 900 } },
})

const mockApi = async (page, theme = 'new-year-2027') => {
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
        body: JSON.stringify({
          success: true,
          locations: [{ _id: '1', name: 'Safi', city: 'Safi', address: 'Centre', isActive: true, deliveryFee: 0 }],
        }),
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
}

test('NY2027 record desktop motion + multi-frame proof', async ({ page }, testInfo) => {
  fs.mkdirSync(outDir, { recursive: true })
  await mockApi(page)
  await page.goto('/')
  await expect(page.locator('.ny27--entered').first()).toBeVisible({ timeout: 10_000 })
  await expect(page.locator('.ny27-snow--near')).toHaveCount(1)

  const moved = await page.evaluate(async () => {
    const canvas = document.querySelector('.ny27-snow--near')
    if (!(canvas instanceof HTMLCanvasElement)) return false
    const a = canvas.toDataURL()
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    await new Promise((r) => setTimeout(r, 450))
    const b = canvas.toDataURL()
    return a !== b
  })
  expect(moved).toBe(true)

  await expect(page.locator('.ny27-shimmer')).toBeVisible()
  await expect(page.locator('.ny27-light').first()).toBeVisible()

  for (let i = 0; i < 4; i += 1) {
    await page.waitForTimeout(350)
    await page.screenshot({
      path: path.join(outDir, `ny2027-desktop-frame-${i + 1}.png`),
      fullPage: false,
    })
  }

  await page.screenshot({
    path: path.join(outDir, 'new-year-2027-desktop-chromium.png'),
    fullPage: false,
  })

  // Copy video after test finishes via fixture path.
  await page.waitForTimeout(200)
  const videoPath = await page.video()?.path()
  if (videoPath) {
    const dest = path.join(outDir, 'new-year-2027-desktop-animation.webm')
    // Video file is finalized after context close; stash path for afterAll via attachment.
    testInfo.attachments.push({
      name: 'ny2027-animation-source',
      path: videoPath,
      contentType: 'video/webm',
    })
    // Best-effort copy (may still be open on some runners).
    try {
      fs.copyFileSync(videoPath, dest)
    } catch {
      /* copied in global teardown if needed */
    }
  }
})
