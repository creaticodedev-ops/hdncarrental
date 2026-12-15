/** Public paths for New Year 2027 edition assets (lazy-loaded only when theme is on). */

const BASE = '/images/seasonal/new-year-2027'

export const NY2027_ASSETS = {
  panorama: {
    src: `${BASE}/morocco-panorama-1600.webp`,
    srcSet: `${BASE}/morocco-panorama-960.webp 960w, ${BASE}/morocco-panorama-1600.webp 1600w, ${BASE}/morocco-panorama-2200.webp 2200w`,
    sizes: '100vw',
  },
  corner: {
    src: `${BASE}/corner-decor-420.webp`,
    srcSet: `${BASE}/corner-decor-420.webp 420w, ${BASE}/corner-decor-720.webp 720w`,
    sizes: '(max-width: 767px) 38vw, 22vw',
  },
  gifts: {
    src: `${BASE}/gift-boxes-360.webp`,
    srcSet: `${BASE}/gift-boxes-360.webp 360w, ${BASE}/gift-boxes-560.webp 560w`,
    sizes: '(max-width: 767px) 42vw, 18vw',
  },
  ribbons: {
    src: `${BASE}/gold-ribbons-900.webp`,
    srcSet: `${BASE}/gold-ribbons-900.webp 900w, ${BASE}/gold-ribbons-1400.webp 1400w`,
    sizes: '100vw',
  },
  greeting: {
    src: `${BASE}/greeting-2027-480.webp`,
    srcSet: `${BASE}/greeting-2027-480.webp 480w, ${BASE}/greeting-2027-760.webp 760w`,
    sizes: '(max-width: 767px) 70vw, 28vw',
  },
}
