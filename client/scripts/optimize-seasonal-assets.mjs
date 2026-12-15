/**
 * Optimize New Year 2027 seasonal PNGs → WebP (alpha preserved / black keyed out).
 * Source: Cursor asset references. Output: public/images/seasonal/new-year-2027/
 *
 * Run: node scripts/optimize-seasonal-assets.mjs
 */
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import sharp from 'sharp'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const outDir = path.resolve(__dirname, '../public/images/seasonal/new-year-2027')
const sourceDir = path.resolve(
  process.env.USERPROFILE || process.env.HOME || '',
  '.cursor/projects/c-Users-user-Desktop-Nouveau-dossier-hdncarrental-git/assets',
)

fs.mkdirSync(outDir, { recursive: true })

/** Turn near-black studio backgrounds into transparency for overlay assets. */
const punchBlack = async (inputBuffer, threshold = 28) => {
  const { data, info } = await sharp(inputBuffer)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i]
    const g = data[i + 1]
    const b = data[i + 2]
    if (r <= threshold && g <= threshold && b <= threshold) {
      data[i + 3] = 0
    }
  }

  return sharp(data, {
    raw: { width: info.width, height: info.height, channels: 4 },
  })
}

const jobs = [
  {
    // Soft Moroccan festive scenery — hero atmosphere only (not the composite mock).
    src: 'Panorama_festif_marocain_illumin_-1594632d-72cc-4d7e-bad1-9b18ccfbc41f.png',
    out: 'morocco-panorama',
    widths: [960, 1600, 2200],
    quality: 66,
    keyBlack: false,
  },
  {
    src: 'D_coration_de_No_l_aux_baies_et_boules_dor_es-78e49d40-b098-4674-8eac-0392f6097113.png',
    out: 'corner-decor',
    widths: [420, 720],
    quality: 78,
    keyBlack: true,
  },
  {
    src: 'Cadeaux_de_No_l_rouges_et_dor_s-ea716c10-eb80-4505-86a3-896b18f12136.png',
    out: 'gift-boxes',
    widths: [360, 560],
    quality: 78,
    keyBlack: true,
  },
  {
    src: 'Rubans_dor_s_scintillants_en_mouvement-b4cd361b-decf-4bbb-89a8-91f3de0ca863.png',
    out: 'gold-ribbons',
    widths: [900, 1400],
    quality: 75,
    keyBlack: true,
  },
  {
    src: 'Typographie_dor_e_scintillante_2027-cfcf98de-4d08-4d8a-857d-c0a812f03f6e.png',
    out: 'greeting-2027',
    widths: [480, 760],
    quality: 82,
    keyBlack: true,
  },
]

const report = []

for (const job of jobs) {
  const input = path.join(sourceDir, job.src)
  if (!fs.existsSync(input)) {
    console.warn('skip missing', job.src)
    continue
  }

  const raw = await fs.promises.readFile(input)
  const base = job.keyBlack
    ? await punchBlack(raw, job.out === 'gold-ribbons' ? 22 : 30)
    : sharp(raw).ensureAlpha()

  for (const width of job.widths) {
    const webp = path.join(outDir, `${job.out}-${width}.webp`)
    await base
      .clone()
      .rotate()
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: job.quality, alphaQuality: 92, effort: 6 })
      .toFile(webp)

    report.push({
      file: path.basename(webp),
      kb: Math.round(fs.statSync(webp).size / 1024),
    })
  }
}

console.table(report)
console.log('Wrote seasonal assets to', outDir)
