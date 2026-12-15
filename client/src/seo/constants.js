import { BRAND_NAME } from '../constants/brand.js'

export const SITE_ORIGIN = 'https://hdncar.com'
export const SITE_NAME = BRAND_NAME

/** Public NAP — must stay consistent with Footer (no invented addresses). */
export const NAP = {
  legalName: BRAND_NAME,
  streetAddress: 'AB IBN BATTOUTA QUARTIER AZIB DERAI',
  addressLocality: 'Safi',
  addressCountry: 'MA',
  addressRegion: 'Marrakesh-Safi',
  postalCode: '46000',
  telephone: '+212661865184',
  telephoneDisplay: '+212 6 61 86 51 84',
  email: 'haddanecar@gmail.com',
  url: SITE_ORIGIN,
}

/** Verified agency map targets (Safi HQ — Plus Code 7QVJ+759). Do not invent other branches. */
export const AGENCY_MAP = {
  postalCode: NAP.postalCode,
  query: '7QVJ+759, Safi 46000, Morocco',
  embedSrc:
    'https://maps.google.com/maps?q=7QVJ%2B759%2C+Safi+46000%2C+Morocco&z=16&hl=fr&output=embed',
  directionsUrl:
    'https://www.google.com/maps/dir/?api=1&destination=7QVJ%2B759%2C+Safi+46000%2C+Morocco',
  placeUrl: 'https://www.google.com/maps/search/?api=1&query=7QVJ%2B759%2C+Safi+46000%2C+Morocco',
}

export const DEFAULT_OG_IMAGE = `${SITE_ORIGIN}/images/main_car.webp`

export const absoluteUrl = (path = '/') => {
  if (!path) return SITE_ORIGIN
  if (path.startsWith('http')) return path
  return `${SITE_ORIGIN}${path.startsWith('/') ? path : `/${path}`}`
}
