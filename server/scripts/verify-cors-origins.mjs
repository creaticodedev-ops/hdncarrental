import assert from 'node:assert/strict'
import {
  buildAllowedOrigins,
  isOriginAllowed,
  withWwwSibling,
} from '../utils/corsOrigins.js'

assert.deepEqual(
  withWwwSibling('https://hdncar.com').sort(),
  ['https://hdncar.com', 'https://www.hdncar.com'].sort(),
)
assert.deepEqual(
  withWwwSibling('https://www.hdncar.com/').sort(),
  ['https://hdncar.com', 'https://www.hdncar.com'].sort(),
)
assert.deepEqual(withWwwSibling('http://localhost:5173'), ['http://localhost:5173'])

// Env only lists apex → www must still be authorized
const fromApex = buildAllowedOrigins('https://hdncar.com', 'production')
assert.ok(fromApex.includes('https://hdncar.com'))
assert.ok(fromApex.includes('https://www.hdncar.com'))
assert.equal(isOriginAllowed('https://www.hdncar.com', fromApex), true)
assert.equal(isOriginAllowed('https://evil.example', fromApex), false)
assert.equal(isOriginAllowed(undefined, fromApex), true)

// Env only lists www → apex must still be authorized
const fromWww = buildAllowedOrigins('https://www.hdncar.com', 'production')
assert.ok(fromWww.includes('https://hdncar.com'))
assert.ok(fromWww.includes('https://www.hdncar.com'))

// Misconfigured CLIENT_URL still keeps production hosts
const safety = buildAllowedOrigins('https://preview.example.com', 'production')
assert.ok(safety.includes('https://hdncar.com'))
assert.ok(safety.includes('https://www.hdncar.com'))
assert.ok(safety.includes('https://preview.example.com'))
assert.ok(safety.includes('https://www.preview.example.com'))
assert.ok(!safety.includes('*'))

console.log('verify-cors-origins: all assertions passed')
console.log('sample production allow-list:', buildAllowedOrigins(
  'https://hdncar.com,https://www.hdncar.com',
  'production',
))
