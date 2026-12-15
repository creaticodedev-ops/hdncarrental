import AgencySettings from '../models/AgencySettings.js';
import Car from '../models/Car.js';
import { getOrCreateAgencySettings } from './agencySettingsService.js';

/** Keep in sync with AgencySettings.appearance.activeTheme enum. */
export const APPEARANCE_THEMES = Object.freeze(['', 'new-year-2027']);

export const DEFAULT_APPEARANCE = Object.freeze({
  activeTheme: '',
});

export const normalizeAppearance = (raw = {}) => {
  const theme = String(raw?.activeTheme ?? '').trim();
  return {
    activeTheme: APPEARANCE_THEMES.includes(theme) ? theme : '',
  };
};

/** Resolve which agency owns the public catalog (single-tenant HDN CAR deployment). */
export const resolvePublicOwnerId = async () => {
  const car = await Car.findOne({ isAvaliable: true, owner: { $ne: null } })
    .select('owner')
    .sort({ updatedAt: -1 })
    .lean();
  if (car?.owner) return car.owner;

  const settings = await AgencySettings.findOne().select('owner').sort({ updatedAt: -1 }).lean();
  return settings?.owner || null;
};

export const getAppearanceForOwner = async (ownerId) => {
  if (!ownerId) return { ...DEFAULT_APPEARANCE };
  const doc = await AgencySettings.findOne({ owner: ownerId }).select('appearance').lean();
  return normalizeAppearance(doc?.appearance || {});
};

/** Public read — safe for anonymous visitors. Never throws to callers. */
export const getPublicAppearance = async () => {
  try {
    const ownerId = await resolvePublicOwnerId();
    return getAppearanceForOwner(ownerId);
  } catch (error) {
    console.error('[appearance] public read failed:', error.message);
    return { ...DEFAULT_APPEARANCE };
  }
};

export const updateAppearance = async (ownerId, patch = {}) => {
  if (!ownerId) throw new Error('Owner required');
  if (patch.activeTheme === undefined) {
    throw new Error('appearance.activeTheme is required');
  }

  const next = normalizeAppearance({ activeTheme: patch.activeTheme });
  if (!APPEARANCE_THEMES.includes(next.activeTheme)) {
    throw new Error('Unsupported seasonal theme');
  }

  const doc = await getOrCreateAgencySettings(ownerId);
  doc.appearance = next;
  await doc.save();

  const lean = await AgencySettings.findOne({ owner: ownerId }).select('appearance updatedAt').lean();
  return {
    appearance: normalizeAppearance(lean?.appearance || next),
    updatedAt: lean?.updatedAt || doc.updatedAt || null,
  };
};

export default {
  DEFAULT_APPEARANCE,
  normalizeAppearance,
  resolvePublicOwnerId,
  getAppearanceForOwner,
  getPublicAppearance,
  updateAppearance,
};
