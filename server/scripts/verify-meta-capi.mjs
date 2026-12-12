import assert from 'node:assert/strict'
import {
  buildMetaEvent,
  getMetaCapiConfig,
  parseMarketingPayload,
  postMetaEvents,
  sanitizeFbc,
  sanitizeFbp,
  sanitizeSourceUrl,
  sendMetaLeadEvent,
} from '../services/metaConversionsApi.js'

const FBP = 'fb.1.1765540000000.1234567890'
const FBC = 'fb.1.1765540000000.IwAR0abc_DEF-123'

// --- identifier hygiene
assert.equal(sanitizeFbp(FBP), FBP)
assert.equal(sanitizeFbp('<script>'), '')
assert.equal(sanitizeFbc(FBC), FBC)
assert.equal(sanitizeFbc('john@example.com'), '')
assert.equal(sanitizeSourceUrl('https://hdncar.com/car-details/abc?token=SECRET#x', ['https://hdncar.com']), 'https://hdncar.com/car-details/abc')
assert.equal(sanitizeSourceUrl('https://evil.example/x', ['https://hdncar.com']), '')

// --- consent gate: no consent flag → nothing is stored / sent
assert.equal(parseMarketingPayload(undefined), null)
assert.equal(parseMarketingPayload({ fbp: FBP }), null)
assert.equal(parseMarketingPayload({ metaConsent: 'true', fbp: FBP }), null)
const parsed = parseMarketingPayload(
  { metaConsent: true, fbp: FBP, fbc: 'bad value', sourceUrl: 'https://hdncar.com/x?y=1' },
  { CLIENT_URL: 'https://hdncar.com,https://www.hdncar.com' },
)
assert.deepEqual(parsed, {
  metaConsent: true,
  metaFbp: FBP,
  metaFbc: '',
  metaSourceUrl: 'https://hdncar.com/x',
})

// --- config: disabled without token, pixel id defaults to HDN CAR
assert.equal(getMetaCapiConfig({}).enabled, false)
assert.equal(getMetaCapiConfig({}).pixelId, '1213593131339160')
assert.equal(getMetaCapiConfig({ META_CAPI_ACCESS_TOKEN: 'tok' }).enabled, true)

// --- event payload: standard fields, deduplication id, MAD, NO PII
const event = buildMetaEvent({
  eventName: 'Lead',
  eventId: 'lead_RES-1',
  sourceUrl: 'https://hdncar.com/car-details/abc',
  fbp: FBP,
  fbc: FBC,
  clientIp: '203.0.113.7',
  userAgent: 'UA/1.0',
  car: { _id: 'car1', brand: 'Dacia', model: 'Logan', category: 'Economy' },
  value: 1234.5,
  extra: { channel: 'whatsapp' },
})
assert.equal(event.event_name, 'Lead')
assert.equal(event.event_id, 'lead_RES-1')
assert.equal(event.action_source, 'website')
assert.equal(event.custom_data.currency, 'MAD')
assert.equal(event.custom_data.value, 1234.5)
assert.deepEqual(event.custom_data.content_ids, ['car1'])
assert.equal(event.custom_data.content_name, 'Dacia Logan')
assert.deepEqual(Object.keys(event.user_data).sort(), ['client_ip_address', 'client_user_agent', 'fbc', 'fbp'])
const serialised = JSON.stringify(event)
for (const forbidden of ['"em"', '"ph"', '"fn"', '"ln"', 'email', 'phone', 'customerName']) {
  assert.ok(!serialised.includes(forbidden), `payload must not contain ${forbidden}`)
}

// --- transport
let captured = null
const okFetch = async (url, init) => {
  captured = { url, body: JSON.parse(init.body) }
  return { ok: true }
}
const config = getMetaCapiConfig({ META_CAPI_ACCESS_TOKEN: 'tok', META_CAPI_TEST_EVENT_CODE: 'TEST1' })
await postMetaEvents([event], config, okFetch)
assert.match(captured.url, /graph\.facebook\.com\/v\d+\.\d+\/1213593131339160\/events$/)
assert.equal(captured.body.access_token, 'tok')
assert.equal(captured.body.test_event_code, 'TEST1')
assert.equal(captured.body.data.length, 1)
assert.deepEqual(await postMetaEvents([event], getMetaCapiConfig({}), okFetch), { skipped: true })
await assert.rejects(
  () => postMetaEvents([event], config, async () => ({ ok: false, status: 400, text: async () => 'bad' })),
  /Meta CAPI 400/,
)

// --- Lead helper never throws and never sends without consent / token
const prevFetch = globalThis.fetch
let calls = 0
globalThis.fetch = async () => {
  calls += 1
  return { ok: true }
}
delete process.env.META_CAPI_ACCESS_TOKEN
const booking = { reservationId: 'RES-1', price: 500, channel: 'online' }
await sendMetaLeadEvent({ req: { headers: {} }, booking, car: {}, marketing: { metaConsent: true } })
assert.equal(calls, 0, 'no token → no request')
process.env.META_CAPI_ACCESS_TOKEN = 'tok'
await sendMetaLeadEvent({ req: { headers: {} }, booking, car: {}, marketing: null })
assert.equal(calls, 0, 'no consent → no request')
await sendMetaLeadEvent({ req: { headers: { 'x-forwarded-for': '203.0.113.9, 10.0.0.1' } }, booking, car: {}, marketing: { metaConsent: true } })
assert.equal(calls, 1, 'consent + token → one request')
globalThis.fetch = async () => {
  throw new Error('network down')
}
await sendMetaLeadEvent({ req: { headers: {} }, booking, car: {}, marketing: { metaConsent: true } })
globalThis.fetch = prevFetch

console.log('verify-meta-capi: all assertions passed')
