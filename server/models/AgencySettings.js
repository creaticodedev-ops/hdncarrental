import mongoose from 'mongoose';
import { OFFICIAL_COMPANY_PROFILE } from '../services/companyBrandingService.js';

const { ObjectId } = mongoose.Schema.Types;

const localeTextSchema = new mongoose.Schema(
  {
    fr: { type: String, default: '', maxlength: 1000 },
    en: { type: String, default: '', maxlength: 1000 },
    es: { type: String, default: '', maxlength: 1000 },
  },
  { _id: false },
);

const optionalServiceSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, maxlength: 48 },
    icon: { type: String, default: 'plus', maxlength: 32 },
    name: { type: localeTextSchema, default: () => ({}) },
    description: { type: localeTextSchema, default: () => ({}) },
    conditions: { type: localeTextSchema, default: () => ({}) },
    pricingType: {
      type: String,
      enum: ['fixed', 'per_day', 'quote'],
      default: 'fixed',
    },
    /** null = not configured. Never invent a charge. */
    price: { type: Number, default: null },
    /** Refundable deposit. Not included in the rental total. */
    deposit: { type: Number, default: null },
    maxQuantity: { type: Number, default: 1, min: 1, max: 8 },
    active: { type: Boolean, default: true },
    available: { type: Boolean, default: true },
    requiresConfirmation: { type: Boolean, default: false },
  },
  { _id: false },
);

const bookingSettingsSchema = new mongoose.Schema(
  {
    minRentalDays: { type: Number, default: 1, min: 1, max: 365 },
    maxRentalDays: { type: Number, default: 90, min: 1, max: 730 },
    /** How far ahead customers may book (days from now). */
    advanceBookingDays: { type: Number, default: 365, min: 1, max: 1095 },
    cancellationPolicyText: { type: String, default: '', maxlength: 5000 },
    cancellationFeeType: {
      type: String,
      enum: ['none', 'fixed', 'percent'],
      default: 'none',
    },
    cancellationFeeValue: { type: Number, default: 0, min: 0 },
    /** Default security deposit hint (MAD). Per-car securityDeposit still wins on booking. */
    securityDepositDefault: { type: Number, default: 0, min: 0 },
    extraDriverAllowed: { type: Boolean, default: true },
    extraDriverFeePerDay: { type: Number, default: 0, min: 0 },
    mileageMode: {
      type: String,
      enum: ['unlimited', 'limited'],
      default: 'unlimited',
    },
    mileageLimitKmPerDay: { type: Number, default: 250, min: 0 },
    pickupHoursStart: { type: String, default: '08:00' },
    pickupHoursEnd: { type: String, default: '20:00' },
    returnHoursStart: { type: String, default: '08:00' },
    returnHoursEnd: { type: String, default: '20:00' },
    /** Auto-cancel pending reservations after N hours (0 = disabled). */
    pendingReservationExpiryHours: { type: Number, default: 48, min: 0, max: 720 },
  },
  { _id: false },
);

/** Official company identity used on invoices and legal documents. */
const companyProfileSchema = new mongoose.Schema(
  {
    name: { type: String, default: OFFICIAL_COMPANY_PROFILE.name, maxlength: 120 },
    addressLine1: { type: String, default: OFFICIAL_COMPANY_PROFILE.addressLine1, maxlength: 200 },
    addressLine2: { type: String, default: OFFICIAL_COMPANY_PROFILE.addressLine2, maxlength: 200 },
    address: { type: String, default: OFFICIAL_COMPANY_PROFILE.address, maxlength: 400 },
    phone: { type: String, default: OFFICIAL_COMPANY_PROFILE.phone, maxlength: 40 },
    email: { type: String, default: OFFICIAL_COMPANY_PROFILE.email, maxlength: 120 },
    ice: { type: String, default: OFFICIAL_COMPANY_PROFILE.ice, maxlength: 40 },
    if: { type: String, default: OFFICIAL_COMPANY_PROFILE.if, maxlength: 40 },
    rc: { type: String, default: OFFICIAL_COMPANY_PROFILE.rc, maxlength: 40 },
    accentColor: { type: String, default: OFFICIAL_COMPANY_PROFILE.accentColor, maxlength: 20 },
    paymentInstructions: { type: String, default: '', maxlength: 2000 },
    invoiceFooter: { type: String, default: '', maxlength: 1000 },
    logoUrl: { type: String, default: '' },
    stampUrl: { type: String, default: '' },
    signatureUrl: { type: String, default: '' },
    combinedStampSignatureUrl: { type: String, default: '' },
  },
  { _id: false },
);

/**
 * Public-site appearance. `activeTheme` is empty when the original design is shown.
 * Future seasonal editions are added to the enum without rebuilding the homepage.
 * Enum values live in appearanceService.APPEARANCE_THEMES (keep in sync).
 */
const appearanceSchema = new mongoose.Schema(
  {
    activeTheme: {
      type: String,
      enum: ['', 'new-year-2027'],
      default: '',
    },
  },
  { _id: false },
);

/**
 * Per-agency runtime settings (owner-scoped).
 */
const agencySettingsSchema = new mongoose.Schema(
  {
    owner: {
      type: ObjectId,
      ref: 'User',
      required: true,
      unique: true,
      index: true,
    },
    whatsappReservationNumber: { type: String, default: '' },
    whatsappConfirmationNumber: { type: String, default: '' },
    bookingSettings: { type: bookingSettingsSchema, default: () => ({}) },
    /** False until an admin saves the catalog. Readers then use the built-in Jawaz and baby-seat entries. */
    optionalServicesConfigured: { type: Boolean, default: false },
    optionalServices: { type: [optionalServiceSchema], default: undefined },
    companyProfile: { type: companyProfileSchema, default: () => ({ ...OFFICIAL_COMPANY_PROFILE }) },
    appearance: { type: appearanceSchema, default: () => ({ activeTheme: '' }) },
  },
  { timestamps: true },
);

const AgencySettings = mongoose.model('AgencySettings', agencySettingsSchema);
export default AgencySettings;
