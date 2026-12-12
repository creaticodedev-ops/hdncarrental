// @ts-check
import { test, expect } from '@playwright/test'

const PIXEL_ID = '1213593131339160'
const CONSENT_KEY = 'hdn_marketing_consent_v1'

const iso = (offsetDays) => {
  const d = new Date()
  d.setDate(d.getDate() + offsetDays)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const PICKUP = iso(10)
const RETURN = iso(12)

const CAR = {
  _id: '66aa00000000000000000001',
  brand: 'Dacia',
  model: 'Logan',
  category: 'Economy',
  year: 2023,
  pricePerDay: 300,
  seating_capacity: 5,
  fuel_type: 'Diesel',
  transmission: 'Manual',
  location: 'Safi',
  locations: ['Safi'],
  isAvaliable: true,
  image: '',
  description: 'Test car',
}
const LOCATION = {
  _id: '66bb00000000000000000001',
  name: 'Safi Agency',
  address: 'Rue 1',
  city: 'Safi',
  isActive: true,
  deliveryFee: 0,
}
const RULES = {
  minRentalDays: 1,
  maxRentalDays: 30,
  advanceBookingDays: 365,
  pickupHoursStart: '00:00',
  pickupHoursEnd: '23:59',
  returnHoursStart: '00:00',
  returnHoursEnd: '23:59',
}

/** Mocks the API, blocks real Meta/Google traffic and records fbevents.js downloads. */
async function setup(page, { consent } = {}) {
  const state = { fbeventsRequests: 0, createBody: null, facebookTr: 0 }

  if (consent) {
    await page.addInitScript(
      ([key, status]) => {
        if (!localStorage.getItem(key)) {
          localStorage.setItem(key, JSON.stringify({ status, ts: Date.now(), v: 1 }))
        }
      },
      [CONSENT_KEY, consent],
    )
  }

  await page.route(/connect\.facebook\.net/, (route) => {
    state.fbeventsRequests += 1
    // Stub: never defines callMethod, so every fbq() call stays inspectable in fbq.queue.
    return route.fulfill({ contentType: 'application/javascript', body: 'window.__fbeventsLoaded=(window.__fbeventsLoaded||0)+1;' })
  })
  await page.route(/(facebook\.com\/tr|googletagmanager|google-analytics|fonts\.g)/, (route) => {
    if (/facebook\.com\/tr/.test(route.request().url())) state.facebookTr += 1
    return route.fulfill({ status: 204, body: '' })
  })
  await page.route(/https:\/\/(wa\.me|api\.whatsapp\.com)\//, (route) => route.fulfill({ status: 200, contentType: 'text/html', body: 'wa' }))

  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url())
    const path = url.pathname
    const method = route.request().method()
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })

    if (path === '/api/pickup-locations') return json({ success: true, locations: [LOCATION] })
    if (path === '/api/user/cars') return json({ success: true, cars: [CAR] })
    if (path === `/api/user/cars/${CAR._id}`) return json({ success: true, car: CAR })
    if (path === `/api/user/cars/${CAR._id}/booking-rules`) {
      return json({ success: true, bookingRules: RULES, unavailablePeriods: [], optionalServices: [] })
    }
    if (path === '/api/bookings/check-availability') return json({ success: true, availableCars: [CAR] })
    if (path === '/api/bookings/quote') return json({ success: false, message: 'local preview' }, 400)
    if (path === '/api/bookings/create' && method === 'POST') {
      state.createBody = route.request().postDataJSON()
      return json({
        success: true,
        reservationId: 'HDN-TEST-0001',
        price: 600,
        priceBreakdown: { days: 2, total: 600, rentalPrice: 600 },
        channel: 'whatsapp',
        paymentPreference: 'cash',
        whatsappUrl: 'https://wa.me/212600000000?text=test',
      })
    }
    return json({ success: false, message: 'not mocked' }, 404)
  })

  return state
}

/** Every fbq() call recorded so far, as plain arrays. */
const fbqCalls = (page) =>
  page.evaluate(() => (window.fbq?.queue || []).map((args) => JSON.parse(JSON.stringify(Array.from(args)))))
const tracked = async (page, name) => (await fbqCalls(page)).filter((c) => c[0] === 'track' && c[1] === name)
const trackedNames = async (page) => (await fbqCalls(page)).filter((c) => c[0] === 'track').map((c) => c[1])

async function acceptCookies(page) {
  await page.getByTestId('cookie-accept').click()
}

test.describe('consent gating', () => {
  test('nothing from Meta loads or is stored before consent; Decline keeps it that way', async ({ page }) => {
    const state = await setup(page)
    await page.goto('/')
    await expect(page.getByTestId('cookie-consent')).toBeVisible()
    await page.goto('/cars')
    await page.goto('/')
    await expect(page.getByTestId('cookie-consent')).toBeVisible()

    expect(state.fbeventsRequests).toBe(0)
    expect(await page.evaluate(() => typeof window.fbq)).toBe('undefined')
    expect(await page.evaluate(() => document.cookie)).not.toMatch(/_fbp|_fbc/)

    await page.getByTestId('cookie-decline').click()
    await expect(page.getByTestId('cookie-consent')).toBeHidden()
    expect(await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).status, CONSENT_KEY)).toBe('denied')
    await page.evaluate(() => {
      window.history.pushState({}, '', '/faq')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    await page.waitForTimeout(400)
    expect(state.fbeventsRequests).toBe(0)
    expect(await page.evaluate(() => typeof window.fbq)).toBe('undefined')
  })

  test('Accept loads the pixel once with the HDN CAR ID, autoConfig off, single PageView', async ({ page }) => {
    const state = await setup(page)
    await page.goto('/')
    await acceptCookies(page)
    await expect.poll(() => state.fbeventsRequests).toBe(1)

    const calls = await fbqCalls(page)
    const inits = calls.filter((c) => c[0] === 'init')
    expect(inits).toEqual([['init', PIXEL_ID]])
    expect(calls.some((c) => c[0] === 'set' && c[1] === 'autoConfig' && c[2] === false && c[3] === PIXEL_ID)).toBe(true)
    expect(await tracked(page, 'PageView')).toHaveLength(1)
    expect(await page.evaluate(() => document.querySelectorAll('#hdn-meta-pixel').length)).toBe(1)
    expect(await page.evaluate(() => window.fbq.disablePushState)).toBe(true)
  })

  test('returning visitor with stored consent: no banner, pixel loads once, one PageView', async ({ page }) => {
    const state = await setup(page, { consent: 'granted' })
    await page.goto('/')
    await expect(page.getByTestId('cookie-consent')).toBeHidden()
    await expect.poll(async () => (await tracked(page, 'PageView')).length).toBe(1)
    expect(state.fbeventsRequests).toBe(1)
    expect((await fbqCalls(page)).filter((c) => c[0] === 'init')).toHaveLength(1)
  })

  test('Global Privacy Control is respected (no banner, nothing loads)', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true })
    })
    const state = await setup(page)
    await page.goto('/')
    await expect(page.getByTestId('cookie-consent')).toBeHidden()
    expect(state.fbeventsRequests).toBe(0)
  })

  test('revoking consent from the footer stops events and removes Meta cookies', async ({ page }) => {
    const state = await setup(page, { consent: 'granted' })
    await page.goto('/')
    await expect.poll(async () => (await tracked(page, 'PageView')).length).toBe(1)
    await page.evaluate(() => { document.cookie = '_fbp=fb.1.1765540000000.123; path=/' })

    await page.getByRole('button', { name: 'Cookies', exact: true }).click()
    await expect(page.getByTestId('cookie-consent')).toBeVisible()
    await page.getByTestId('cookie-decline').click()

    expect((await fbqCalls(page)).some((c) => c[0] === 'consent' && c[1] === 'revoke')).toBe(true)
    expect(await page.evaluate(() => document.cookie)).not.toMatch(/_fbp/)

    const before = (await fbqCalls(page)).length
    await page.evaluate(() => {
      const a = document.createElement('a')
      a.href = 'tel:+212600000000'
      a.textContent = 'call'
      a.addEventListener('click', (e) => e.preventDefault())
      document.body.appendChild(a)
      a.click()
    })
    expect((await fbqCalls(page)).length).toBe(before)
    expect(state.fbeventsRequests).toBe(1)
  })
})

test.describe('private areas are excluded', () => {
  for (const path of ['/superadmin/login', '/complete-booking/secret-token-123']) {
    test(`no pixel on ${path} even with consent`, async ({ page }) => {
      const state = await setup(page, { consent: 'granted' })
      await page.goto(path)
      await page.waitForLoadState('networkidle')
      expect(new URL(page.url()).pathname).toBe(path)
      expect(state.fbeventsRequests).toBe(0)
      expect(await page.evaluate(() => typeof window.fbq)).toBe('undefined')
      await expect(page.getByTestId('cookie-consent')).toBeHidden()
    })
  }

  // Unauthenticated /owner and /admin bounce to "/" (public page + staff login dialog):
  // the only thing that may be tracked is that public landing page, never the private URL.
  for (const path of ['/owner', '/admin', '/owner/manage-bookings']) {
    test(`${path} never reports a private URL`, async ({ page }) => {
      const state = await setup(page, { consent: 'granted' })
      await page.goto(path)
      await page.waitForLoadState('networkidle')
      const finalPath = new URL(page.url()).pathname
      if (/^\/(owner|admin|superadmin|complete-booking)/.test(finalPath)) {
        expect(state.fbeventsRequests).toBe(0)
        expect(await page.evaluate(() => typeof window.fbq)).toBe('undefined')
      } else {
        expect(finalPath).toBe('/')
        expect(await tracked(page, 'PageView')).toHaveLength(1)
      }
    })
  }

  test('navigating from a public page into a private one sends nothing further', async ({ page }) => {
    await setup(page, { consent: 'granted' })
    await page.goto('/')
    await expect.poll(async () => (await tracked(page, 'PageView')).length).toBe(1)
    await page.evaluate(() => {
      window.history.pushState({}, '', '/superadmin/login')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    await expect(page).toHaveURL(/\/superadmin\/login/)
    const before = (await fbqCalls(page)).length
    await page.evaluate(() => {
      const a = document.createElement('a')
      a.href = 'tel:+212600000000'
      a.addEventListener('click', (e) => e.preventDefault())
      document.body.appendChild(a)
      a.click()
    })
    await page.waitForTimeout(400)
    expect((await fbqCalls(page)).length).toBe(before)
    expect(await tracked(page, 'PageView')).toHaveLength(1)
    expect(await tracked(page, 'Contact')).toHaveLength(0)
  })
})

test.describe('events', () => {
  test('client-side navigation: exactly one PageView per route', async ({ page }) => {
    await setup(page, { consent: 'granted' })
    await page.goto('/')
    await expect.poll(async () => (await tracked(page, 'PageView')).length).toBe(1)

    await page.evaluate(() => {
      window.history.pushState({}, '', '/faq')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    await expect.poll(async () => (await tracked(page, 'PageView')).length).toBe(2)
    // query-string-only change must NOT add a PageView
    await page.evaluate(() => {
      window.history.pushState({}, '', '/faq?x=1')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    await page.waitForTimeout(400)
    expect(await tracked(page, 'PageView')).toHaveLength(2)
  })

  test('Contact: tel, mailto and WhatsApp links fire once each with the right method', async ({ page }) => {
    await setup(page, { consent: 'granted' })
    await page.goto('/')
    await expect.poll(async () => (await tracked(page, 'PageView')).length).toBe(1)

    await page.evaluate(() => {
      const mk = (id, href) => {
        const a = document.createElement('a')
        a.id = id
        a.href = href
        a.textContent = id
        a.addEventListener('click', (e) => e.preventDefault())
        document.body.appendChild(a)
      }
      mk('t-phone', 'tel:+212665330116')
      mk('t-mail', 'mailto:hello@example.com')
      mk('t-wa', 'https://wa.me/212665330116?text=hi')
      mk('t-other', 'https://example.com/')
    })
    await page.locator('#t-phone').dispatchEvent('click')
    await page.locator('#t-mail').dispatchEvent('click')
    await page.locator('#t-wa').dispatchEvent('click')
    await page.locator('#t-other').dispatchEvent('click')
    // rapid double click on the same link is one Contact
    await page.locator('#t-wa').dispatchEvent('click')

    const contacts = await tracked(page, 'Contact')
    expect(contacts.map((c) => c[2].contact_method)).toEqual(['phone', 'email', 'whatsapp'])
    const serialised = JSON.stringify(contacts)
    expect(serialised).not.toContain('665330116')
    expect(serialised).not.toContain('example.com')
  })

  test('late consent on a vehicle page flushes PageView + ViewContent exactly once', async ({ page }) => {
    const state = await setup(page)
    await page.goto(`/car-details/${CAR._id}`)
    await expect(page.getByRole('heading', { name: /Dacia Logan/ }).first()).toBeVisible()
    expect(state.fbeventsRequests).toBe(0)
    await acceptCookies(page)
    await expect.poll(async () => (await trackedNames(page)).sort().join(',')).toBe('PageView,ViewContent')
    await page.waitForTimeout(500)
    expect((await trackedNames(page)).sort()).toEqual(['PageView', 'ViewContent'])
  })

  test('full journey: Search → ViewContent → InitiateCheckout → Lead (no PII, no Purchase, no duplicates)', async ({ page }) => {
    const state = await setup(page, { consent: 'granted' })
    await page.goto(`/cars?pickupLocation=Safi&pickupDate=${PICKUP}&returnDate=${RETURN}`)
    await expect.poll(async () => (await tracked(page, 'Search')).length).toBe(1)

    // open the vehicle (client-side navigation keeps selected dates)
    await page.getByRole('link', { name: /Dacia Logan/ }).first().click()
    await expect(page).toHaveURL(new RegExp(`/car-details/${CAR._id}`))
    await expect.poll(async () => (await tracked(page, 'ViewContent')).length).toBe(1)

    // reservation panel — step 1 (trip) → 2 (payment) → 3 (contact) → 4 (review)
    const next = page.getByRole('button', { name: /^Continue/ })
    await next.click()
    await page.getByRole('radio', { name: /Cash/ }).click()
    await next.click()
    await page.locator('#fullName').fill('Jean Dupont')
    await page.locator('#phone').fill('+212612345678')
    await page.locator('#email').fill('jean.dupont@example.com')
    await next.click()

    expect(await tracked(page, 'InitiateCheckout')).toHaveLength(0)
    expect(await tracked(page, 'Lead')).toHaveLength(0)

    await page.getByRole('button', { name: /Submit reservation request/ }).click()
    await expect(page).toHaveURL(/\/booking-confirmation/)

    await expect.poll(async () => (await tracked(page, 'Lead')).length).toBe(1)
    await page.waitForTimeout(600)

    const names = await trackedNames(page)
    expect(names.filter((n) => n === 'Search')).toHaveLength(1)
    expect(names.filter((n) => n === 'ViewContent')).toHaveLength(1)
    expect(names.filter((n) => n === 'InitiateCheckout')).toHaveLength(1)
    expect(names.filter((n) => n === 'Lead')).toHaveLength(1)
    expect(names).not.toContain('Purchase')
    expect(names).not.toContain('Contact')
    // PageViews: /cars, /car-details/:id, /booking-confirmation
    expect(names.filter((n) => n === 'PageView')).toHaveLength(3)

    const [search] = await tracked(page, 'Search')
    expect(search[2]).toMatchObject({ search_string: 'Safi', has_dates: true, result_count: 1 })

    const [view] = await tracked(page, 'ViewContent')
    expect(view[2]).toEqual({
      content_type: 'product',
      content_ids: [CAR._id],
      content_name: 'Dacia Logan',
      content_category: 'Economy',
      value: 300,
      currency: 'MAD',
    })

    const [checkout] = await tracked(page, 'InitiateCheckout')
    expect(checkout[2]).toMatchObject({ content_ids: [CAR._id], content_name: 'Dacia Logan', currency: 'MAD', num_items: 1 })
    expect(checkout[2].value).toBeGreaterThan(0)

    const [lead] = await tracked(page, 'Lead')
    expect(lead[2]).toMatchObject({
      content_ids: [CAR._id],
      content_name: 'Dacia Logan',
      value: 600,
      currency: 'MAD',
      channel: 'whatsapp',
    })
    // deduplication id shared with the Conversions API
    expect(lead[3]).toEqual({ eventID: 'lead_HDN-TEST-0001' })

    // privacy: nothing the customer typed may reach the pixel
    const everything = JSON.stringify(await fbqCalls(page))
    for (const secret of ['Jean', 'Dupont', 'jean.dupont', 'example.com', '612345678', '+212']) {
      expect(everything).not.toContain(secret)
    }

    // server payload carries consent-gated Meta ids only
    expect(state.createBody.marketing).toMatchObject({ metaConsent: true })
    expect(state.createBody.marketing.sourceUrl).toContain(`/car-details/${CAR._id}`)
    expect(state.createBody.marketing.sourceUrl).not.toContain('?')
  })

  test('without consent the same journey sends no pixel events and no marketing ids', async ({ page }) => {
    const state = await setup(page, { consent: 'denied' })
    await page.goto(`/cars?pickupLocation=Safi&pickupDate=${PICKUP}&returnDate=${RETURN}`)
    await expect(page.getByRole('link', { name: /Dacia Logan/ }).first()).toBeVisible()
    await page.getByRole('link', { name: /Dacia Logan/ }).first().click()
    await expect(page).toHaveURL(new RegExp(`/car-details/${CAR._id}`))

    const next = page.getByRole('button', { name: /^Continue/ })
    await next.click()
    await page.getByRole('radio', { name: /Cash/ }).click()
    await next.click()
    await page.locator('#fullName').fill('Jean Dupont')
    await page.locator('#phone').fill('+212612345678')
    await page.locator('#email').fill('jean.dupont@example.com')
    await next.click()
    await page.getByRole('button', { name: /Submit reservation request/ }).click()
    await expect(page).toHaveURL(/\/booking-confirmation/)

    expect(state.fbeventsRequests).toBe(0)
    expect(state.facebookTr).toBe(0)
    expect(await page.evaluate(() => typeof window.fbq)).toBe('undefined')
    expect(state.createBody).not.toBeNull()
    expect(state.createBody.marketing).toBeUndefined()
  })
})
