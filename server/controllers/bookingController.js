import mongoose from "mongoose";
import Booking from "../models/Booking.js";
import Car from "../models/Car.js";
import Payment from "../models/Payment.js";
import {
  escapeRegex,
  isValidEmail,
  parseDateRange,
  calcRentalDays,
} from "../utils/helpers.js";
import { upsertGuestFromBooking, refreshGuestStats } from "../services/guestCrm.js";
import { createNotification, logAudit } from "../utils/adminOps.js";
import GuestCustomer from "../models/GuestCustomer.js";
import PickupLocation from "../models/PickupLocation.js";
import { buildGuestToAgencyWhatsAppUrl } from "../services/whatsappNotify.js";
import { normalizePaymentPreference, repriceStoredExtras } from "../../shared/optionalServices.js";
import { resolveWhatsAppDials } from "../services/agencySettingsService.js";
import {
  calculateBookingPrice,
  formatLocationLabel,
  resolveLocationDeliveryFees,
} from "../services/pricingEngine.js";
import {
  buildAuthoritativeQuote,
  attachRedemptions,
  pendingExpiresAtFromSettings,
  resolveFranchiseAmount,
} from "../services/bookingPricingFlow.js";
import {
  reservePromotionUsage,
  releasePromotionUsage,
  buildPricingSnapshot,
} from "../services/promotionService.js";
import {
  assertBookingRules,
  getBookingSettings,
  computeCancellationFee,
} from "../services/bookingSettingsService.js";
import { initiateBookingCompletion, generateCompletionLink } from "../services/bookingCompletionService.js";
import { addBookingPayment, setCollectedAmount } from "../services/bookingPaymentLedger.js";
import { presentAndPersistBookings, presentBookings } from "../services/bookingRentalPresenter.js";
import {
  carServesCity,
  locationAvailabilityFilter,
} from "../utils/carLocations.js";
import { normalizeToE164 } from "../utils/phoneValidation.js";
import { parseMarketingPayload, sendMetaLeadEvent } from "../services/metaConversionsApi.js";
import { groupCarsForCatalog, resolveAvailableCarUnit, withCatalogDisplayOrders } from "../utils/carCatalog.js";
import { channelQuery } from "../utils/bookingChannel.js";
import { applyCompletionDetailsToBooking } from "../utils/applyCompletionDetails.js";
import { sendReservationsExport } from "./xlsxExportController.js";
import { bookingCrmKey, deskCrmKey, isPlaceholderEmail } from "../utils/customerIdentity.js";
import {
  isModelAvailableForDates,
  listFleetAvailabilityForPeriod,
  publicUnavailablePayload,
} from "../services/availabilityService.js";
import {
  changeBookingVehicle,
  listAvailableVehiclesForBooking,
} from "../services/bookingVehicleChangeService.js";

const BOOKING_STATUSES = ['pending', 'confirmed', 'ready_for_pickup', 'active', 'completed', 'cancelled'];
const PAYMENT_STATUSES = ['pending', 'paid', 'failed', 'refunded'];

const generateReservationId = async () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 10; attempt++) {
    let code = '';
    for (let i = 0; i < 8; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    const reservationId = `RES-${code}`;
    const exists = await Booking.exists({ reservationId });
    if (!exists) return reservationId;
  }
  return `RES-${Date.now().toString(36).toUpperCase()}`;
};

const buildBookingQuery = (ownerId, filters = {}) => {
  const query = { owner: ownerId };

  if (filters.status) query.status = filters.status;
  if (filters.paymentStatus) query.paymentStatus = filters.paymentStatus;
  if (filters.channel) {
    const channelMatch = channelQuery(filters.channel);
    if (channelMatch) query.channel = channelMatch;
  }

  if (filters.pickupDateFrom || filters.pickupDateTo) {
    query.pickupDate = {};
    if (filters.pickupDateFrom) query.pickupDate.$gte = new Date(filters.pickupDateFrom);
    if (filters.pickupDateTo) {
      const end = new Date(filters.pickupDateTo);
      end.setHours(23, 59, 59, 999);
      query.pickupDate.$lte = end;
    }
  }

  if (filters.returnDateFrom || filters.returnDateTo) {
    query.returnDate = {};
    if (filters.returnDateFrom) query.returnDate.$gte = new Date(filters.returnDateFrom);
    if (filters.returnDateTo) {
      const end = new Date(filters.returnDateTo);
      end.setHours(23, 59, 59, 999);
      query.returnDate.$lte = end;
    }
  }

  if (filters.createdFrom || filters.createdTo) {
    query.createdAt = {};
    if (filters.createdFrom) query.createdAt.$gte = new Date(filters.createdFrom);
    if (filters.createdTo) {
      const end = new Date(filters.createdTo);
      end.setHours(23, 59, 59, 999);
      query.createdAt.$lte = end;
    }
  }

  const regexFields = [
    ['pickupLocation', 'pickupLocation'],
    ['dropoffLocation', 'returnLocation'],
    ['customerName', 'customerName'],
    ['phone', 'customerPhone'],
    ['email', 'customerEmail'],
    ['reservationId', 'reservationId'],
  ];

  for (const [filterKey, dbKey] of regexFields) {
    if (filters[filterKey]) {
      query[dbKey] = { $regex: escapeRegex(filters[filterKey]), $options: 'i' };
    }
  }

  if (filters.search) {
    const term = escapeRegex(filters.search);
    query.$or = [
      { customerName: { $regex: term, $options: 'i' } },
      { customerEmail: { $regex: term, $options: 'i' } },
      { customerPhone: { $regex: term, $options: 'i' } },
      { reservationId: { $regex: term, $options: 'i' } },
    ];
  }

  return query;
};

const getSortField = (sortBy) => {
  const sortMap = {
    reservationId: 'reservationId',
    customerName: 'customerName',
    customerPhone: 'customerPhone',
    customerEmail: 'customerEmail',
    pickupLocation: 'pickupLocation',
    dropoffLocation: 'returnLocation',
    pickupDate: 'pickupDate',
    returnDate: 'returnDate',
    totalAmount: 'price',
    paymentStatus: 'paymentStatus',
    status: 'status',
    createdAt: 'createdAt',
  };
  return sortMap[sortBy] || 'createdAt';
};

const filterByVehicleAndCategory = (bookings, filters) => {
  let result = bookings;

  if (filters.vehicle) {
    const search = filters.vehicle.toLowerCase();
    result = result.filter((b) => {
      const car = b.car;
      if (!car) return false;
      return `${car.brand} ${car.model}`.toLowerCase().includes(search);
    });
  }

  if (filters.category) {
    result = result.filter((b) => b.car?.category?.toLowerCase() === filters.category.toLowerCase());
  }

  if (filters.licensePlate) {
    const plate = filters.licensePlate.toLowerCase().trim();
    result = result.filter((b) => (b.car?.licensePlate || '').toLowerCase().includes(plate));
  }

  return result;
};

const checkAvailability = async (carId, pickupDate, returnDate, excludeBookingId = null) => {
  const query = {
    car: carId,
    status: { $in: ['pending', 'confirmed', 'ready_for_pickup', 'active'] },
    pickupDate: { $lte: returnDate },
    returnDate: { $gte: pickupDate },
  };
  if (excludeBookingId) query._id = { $ne: excludeBookingId };

  const overlap = await Booking.findOne(query);
  return !overlap;
};

const parseFilters = (query) => ({
  search: query.search,
  reservationId: query.reservationId,
  customerName: query.customerName,
  phone: query.phone,
  email: query.email,
  vehicle: query.vehicle,
  pickupLocation: query.pickupLocation,
  dropoffLocation: query.dropoffLocation,
  status: query.status,
  paymentStatus: query.paymentStatus,
  channel: query.channel,
  pickupDateFrom: query.pickupDateFrom,
  pickupDateTo: query.pickupDateTo,
  returnDateFrom: query.returnDateFrom,
  returnDateTo: query.returnDateTo,
  createdFrom: query.createdFrom,
  createdTo: query.createdTo,
  category: query.category,
  licensePlate: query.licensePlate,
});

export const checkAvailabilityOfCar = async (req, res) => {
  try {
    const { location, pickupDate, returnDate } = req.body;

    if (!pickupDate || !returnDate) {
      return res.status(400).json({ success: false, message: 'Pickup and return dates are required' });
    }

    const dates = parseDateRange(pickupDate, returnDate);
    if (!dates.valid) {
      return res.status(400).json({ success: false, message: dates.message });
    }

    const carQuery = { isAvaliable: true, owner: { $ne: null } };
    if (location) {
      Object.assign(carQuery, locationAvailabilityFilter(location));
    }

    const cars = await Car.find(carQuery).lean();
    const availableCars = [];

    for (const car of cars) {
      if (car.status === 'maintenance') continue;
      const isAvailable = await checkAvailability(car._id, dates.picked, dates.returned);
      if (isAvailable) availableCars.push(car);
    }

    res.json({
      success: true,
      availableCars: await withCatalogDisplayOrders(groupCarsForCatalog(availableCars)),
    });
  } catch (error) {
    console.error(error.message);
    res.status(500).json({ success: false, message: 'Failed to check availability' });
  }
};

export const quoteBooking = async (req, res) => {
  try {
    const {
      car: carId,
      pickupDate,
      returnDate,
      pickupLocationId,
      returnLocationId,
      promoCode = '',
      email = '',
      selectedExtras = [],
    } = req.body || {};

    if (!carId || !pickupDate || !returnDate) {
      return res.status(400).json({ success: false, message: 'Car and dates are required' });
    }
    if (!mongoose.isValidObjectId(carId)) {
      return res.status(400).json({ success: false, message: 'Invalid car selected' });
    }

    const dates = parseDateRange(pickupDate, returnDate);
    if (!dates.valid) {
      return res.status(400).json({ success: false, message: dates.message });
    }

    const carData = await Car.findById(carId);
    if (!carData || !carData.owner) {
      return res.status(404).json({ success: false, message: 'Car not found' });
    }

    let pickupLoc = null;
    let returnLoc = null;
    if (mongoose.isValidObjectId(pickupLocationId) && mongoose.isValidObjectId(returnLocationId)) {
      [pickupLoc, returnLoc] = await Promise.all([
        PickupLocation.findOne({ _id: pickupLocationId, isActive: true }),
        PickupLocation.findOne({ _id: returnLocationId, isActive: true }),
      ]);
    }

    const quote = await buildAuthoritativeQuote({
      ownerId: carData.owner,
      car: carData,
      pickupDate: dates.picked,
      returnDate: dates.returned,
      pickupLoc,
      returnLoc,
      promoCode,
      customerEmail: String(email || '').trim().toLowerCase(),
      secondDriverEnabled: Boolean(req.body?.secondDriverEnabled || req.body?.secondDriver?.enabled),
      requireValidPromoCode: Boolean(String(promoCode || '').trim()),
      selectedExtras,
    });

    if (!quote.ok) {
      return res.status(400).json({
        success: false,
        message: quote.message,
        code: quote.code || undefined,
        minRentalDays: quote.minRentalDays,
        maxRentalDays: quote.maxRentalDays,
        advanceBookingDays: quote.settings?.advanceBookingDays,
        days: quote.days,
        bookingSettings: quote.settings
          ? {
              minRentalDays: quote.settings.minRentalDays,
              maxRentalDays: quote.settings.maxRentalDays,
              advanceBookingDays: quote.settings.advanceBookingDays,
              pickupHoursStart: quote.settings.pickupHoursStart,
              pickupHoursEnd: quote.settings.pickupHoursEnd,
              returnHoursStart: quote.settings.returnHoursStart,
              returnHoursEnd: quote.settings.returnHoursEnd,
            }
          : undefined,
      });
    }

    const availability = await isModelAvailableForDates({
      ownerId: carData.owner,
      brand: carData.brand,
      model: carData.model,
      pickupDate: dates.picked,
      returnDate: dates.returned,
      preferredCarId: carId,
    });
    if (!availability.available) {
      const periods = publicUnavailablePayload(availability.unavailablePeriods);
      return res.status(409).json({
        success: false,
        code: 'DATES_UNAVAILABLE',
        message: 'This vehicle is not available for the selected dates',
        unavailablePeriods: periods,
      });
    }

    res.json({
      success: true,
      price: quote.price,
      priceBreakdown: quote.priceBreakdown,
      pricingSnapshot: quote.pricingSnapshot,
      bookingSettings: {
        minRentalDays: quote.settings.minRentalDays,
        maxRentalDays: quote.settings.maxRentalDays,
        advanceBookingDays: quote.settings.advanceBookingDays,
        pickupHoursStart: quote.settings.pickupHoursStart,
        pickupHoursEnd: quote.settings.pickupHoursEnd,
        returnHoursStart: quote.settings.returnHoursStart,
        returnHoursEnd: quote.settings.returnHoursEnd,
        cancellationPolicyText: quote.settings.cancellationPolicyText,
        mileageMode: quote.settings.mileageMode,
        mileageLimitKmPerDay: quote.settings.mileageLimitKmPerDay,
        securityDepositDefault: quote.settings.securityDepositDefault,
        extraDriverAllowed: quote.settings.extraDriverAllowed,
        extraDriverFeePerDay: quote.settings.extraDriverFeePerDay,
      },
      promoMessage: quote.promoMessage,
      ...(Array.isArray(quote.optionalServices) ? { optionalServices: quote.optionalServices } : {}),
    });
  } catch (error) {
    console.error('[quoteBooking]', error.message);
    res.status(500).json({ success: false, message: 'Failed to quote booking' });
  }
};

export const createBooking = async (req, res) => {
  try {
    const {
      car: carId,
      pickupDate,
      returnDate,
      fullName,
      email,
      phone,
      pickupLocation,
      returnLocation,
      pickupLocationId,
      returnLocationId,
      notes,
      channel: requestChannel,
      promoCode = '',
      paymentPreference: requestedPreference,
      selectedExtras = [],
    } = req.body;

    const isWhatsApp = requestChannel === 'whatsapp' || req.body.viaWhatsApp === true;
    // Present only when the visitor accepted marketing cookies (Meta Conversions API).
    const marketing = parseMarketingPayload(req.body?.marketing);

    const hasLocationIds =
      mongoose.isValidObjectId(pickupLocationId) && mongoose.isValidObjectId(returnLocationId);
    const hasLocationLabels = Boolean(pickupLocation && returnLocation);

    if (!carId || !pickupDate || !returnDate || !fullName || !email || !phone || (!hasLocationIds && !hasLocationLabels)) {
      return res.status(400).json({ success: false, message: 'Please complete all required booking details' });
    }

    if (!mongoose.isValidObjectId(carId)) {
      return res.status(400).json({ success: false, message: 'Invalid car selected' });
    }

    if (!isValidEmail(email)) {
      return res.status(400).json({ success: false, message: 'Please provide a valid email address' });
    }

    const phoneCheck = normalizeToE164(phone);
    if (!phoneCheck.valid) {
      return res.status(400).json({ success: false, message: phoneCheck.message });
    }

    const paymentPreference = normalizePaymentPreference(requestedPreference);
    if (!paymentPreference) {
      return res.status(400).json({
        success: false,
        code: 'PAYMENT_PREFERENCE',
        message: 'Please choose how you would like to pay',
      });
    }

    const dates = parseDateRange(pickupDate, returnDate);
    if (!dates.valid) {
      return res.status(400).json({ success: false, message: dates.message });
    }

    const carData = await Car.findById(carId);
    if (!carData || !carData.isAvaliable || !carData.owner || carData.status === 'maintenance') {
      return res.status(404).json({ success: false, message: 'Car is not available for booking' });
    }

    const assignedCar = await resolveAvailableCarUnit({
      ownerId: carData.owner,
      brand: carData.brand,
      model: carData.model,
      pickupDate: dates.picked,
      returnDate: dates.returned,
      preferredCarId: carId,
    });

    if (!assignedCar) {
      const availability = await isModelAvailableForDates({
        ownerId: carData.owner,
        brand: carData.brand,
        model: carData.model,
        pickupDate: dates.picked,
        returnDate: dates.returned,
        preferredCarId: carId,
      });
      return res.status(409).json({
        success: false,
        code: 'DATES_UNAVAILABLE',
        message: 'This vehicle is not available for the selected dates',
        unavailablePeriods: publicUnavailablePayload(availability.unavailablePeriods),
      });
    }

    const carForBooking = assignedCar;

    const blacklisted = await GuestCustomer.findOne({
      owner: carForBooking.owner,
      email: email.trim().toLowerCase(),
      status: 'blacklisted',
    });
    if (blacklisted) {
      return res.status(403).json({
        success: false,
        message: 'Unable to complete this reservation. Please contact the agency directly.',
      });
    }

    let pickupLoc = null;
    let returnLoc = null;
    if (hasLocationIds) {
      [pickupLoc, returnLoc] = await Promise.all([
        PickupLocation.findOne({ _id: pickupLocationId, isActive: true }),
        PickupLocation.findOne({ _id: returnLocationId, isActive: true }),
      ]);
      if (!pickupLoc || !returnLoc) {
        return res.status(400).json({ success: false, message: 'Please select valid pickup and drop-off locations' });
      }
      if (!carServesCity(carForBooking, pickupLoc.city)) {
        return res.status(400).json({
          success: false,
          message: 'This vehicle is not available at the selected pickup location',
        });
      }
      if (!carServesCity(carForBooking, returnLoc.city)) {
        return res.status(400).json({
          success: false,
          message: 'This vehicle is not available at the selected drop-off location',
        });
      }
    }

    const quote = await buildAuthoritativeQuote({
      ownerId: carForBooking.owner,
      car: carForBooking,
      pickupDate: dates.picked,
      returnDate: dates.returned,
      pickupLoc,
      returnLoc,
      promoCode,
      customerEmail: email.trim().toLowerCase(),
      requireValidPromoCode: true,
      selectedExtras,
    });
    if (!quote.ok) {
      return res.status(400).json({
        success: false,
        message: quote.message,
        code: quote.code || undefined,
        minRentalDays: quote.minRentalDays,
        maxRentalDays: quote.maxRentalDays,
        advanceBookingDays: quote.settings?.advanceBookingDays,
        days: quote.days,
        bookingSettings: quote.settings
          ? {
              minRentalDays: quote.settings.minRentalDays,
              maxRentalDays: quote.settings.maxRentalDays,
              advanceBookingDays: quote.settings.advanceBookingDays,
              pickupHoursStart: quote.settings.pickupHoursStart,
              pickupHoursEnd: quote.settings.pickupHoursEnd,
              returnHoursStart: quote.settings.returnHoursStart,
              returnHoursEnd: quote.settings.returnHoursEnd,
            }
          : undefined,
      });
    }

    const customerEmail = email.trim().toLowerCase();
    const reserved = await reservePromotionUsage(quote.applied, {
      customerEmail,
      ownerId: carForBooking.owner,
    });
    if (!reserved.ok) {
      return res.status(409).json({ success: false, message: reserved.message });
    }

    const priceBreakdown = quote.priceBreakdown;
    const price = quote.price;
    const pricingSnapshot = quote.pricingSnapshot;
    const reservationId = await generateReservationId();

    const pickupLabel = pickupLoc ? formatLocationLabel(pickupLoc) : String(pickupLocation).trim();
    const returnLabel = returnLoc ? formatLocationLabel(returnLoc) : String(returnLocation).trim();

    const stillAvailable = await checkAvailability(carForBooking._id, dates.picked, dates.returned);
    if (!stillAvailable) {
      await releasePromotionUsage(reserved.reserved, { customerEmail });
      const availability = await isModelAvailableForDates({
        ownerId: carForBooking.owner,
        brand: carForBooking.brand,
        model: carForBooking.model,
        pickupDate: dates.picked,
        returnDate: dates.returned,
        preferredCarId: carForBooking._id,
      });
      return res.status(409).json({
        success: false,
        code: 'DATES_UNAVAILABLE',
        message: 'This vehicle was just booked for these dates. Please select different dates.',
        unavailablePeriods: publicUnavailablePayload(availability.unavailablePeriods),
      });
    }

    let booking;
    try {
      booking = await Booking.create({
        reservationId,
        car: carForBooking._id,
        owner: carForBooking.owner,
        user: null,
        pickupDate: dates.picked,
        returnDate: dates.returned,
        price,
        priceBreakdown,
        pricingSnapshot,
        pendingExpiresAt: pendingExpiresAtFromSettings(quote.settings),
        customerName: fullName.trim(),
        customerEmail,
        customerPhone: phoneCheck.e164,
        pickupLocation: pickupLabel,
        returnLocation: returnLabel,
        pickupLocationId: pickupLoc?._id || null,
        returnLocationId: returnLoc?._id || null,
        notes: notes || '',
        paymentPreference,
        selectedExtras: quote.selectedExtras || [],
        paymentStatus: 'pending',
        status: 'pending',
        channel: isWhatsApp ? 'whatsapp' : 'online',
        createdBy: null,
        franchiseAmount: resolveFranchiseAmount(carForBooking, quote.settings),
        kmDepart: carForBooking.mileage != null ? String(carForBooking.mileage) : '',
        ...(marketing ? { marketing } : {}),
      });
    } catch (createError) {
      await releasePromotionUsage(reserved.reserved, { customerEmail });
      throw createError;
    }

    await attachRedemptions({
      ownerId: carForBooking.owner,
      bookingId: booking._id,
      customerEmail: booking.customerEmail,
      customerPhone: booking.customerPhone,
      applied: quote.applied,
    });

    try {
      await Payment.create({
        booking: booking._id,
        user: null,
        amount: price,
        status: 'pending',
        gateway: 'offline',
        reference: reservationId,
      });
    } catch (paymentError) {
      console.error('Payment record create failed:', paymentError.message);
    }

    try {
      await upsertGuestFromBooking(booking);
      await createNotification({
        owner: carForBooking.owner,
        type: 'new_reservation',
        title: isWhatsApp ? 'WhatsApp reservation' : 'New reservation',
        message: `${booking.customerName} booked ${carForBooking.brand} ${carForBooking.model} (${reservationId})${isWhatsApp ? ' via WhatsApp' : ''}`,
        link: '/owner/manage-bookings',
        meta: { bookingId: booking._id.toString(), reservationId, channel: booking.channel },
      });
      await logAudit({
        owner: carForBooking.owner,
        action: isWhatsApp ? 'booking.create_whatsapp' : 'booking.create',
        entityType: 'Booking',
        entityId: booking._id,
        details: `${isWhatsApp ? 'WhatsApp' : 'Guest'} reservation ${reservationId} created — total ${price}`,
      });
    } catch (sideEffectError) {
      console.error('Post-booking side effects failed:', sideEffectError.message);
    }

    let whatsappUrl = null;
    let whatsappDial = null;
    if (isWhatsApp) {
      const dials = await resolveWhatsAppDials(carForBooking.owner);
      whatsappDial = dials.reservationDial;
      whatsappUrl = buildGuestToAgencyWhatsAppUrl(
        {
          reservationId,
          customerName: booking.customerName,
          customerPhone: booking.customerPhone,
          customerEmail: booking.customerEmail,
          vehicle: `${carForBooking.brand} ${carForBooking.model}${carForBooking.licensePlate ? ` (${carForBooking.licensePlate})` : ''}`,
          pickupLocation: booking.pickupLocation,
          returnLocation: booking.returnLocation,
          pickupDate: booking.pickupDate,
          returnDate: booking.returnDate,
          price: booking.price,
          priceBreakdown: booking.priceBreakdown,
          paymentPreference: booking.paymentPreference,
          selectedExtras: booking.selectedExtras,
          notes: booking.notes,
        },
        whatsappDial,
      );
    }

    res.status(201).json({
      success: true,
      message: isWhatsApp
        ? 'WhatsApp reservation created — opening WhatsApp'
        : 'Reservation submitted successfully',
      reservationId: booking.reservationId,
      bookingId: booking._id,
      status: booking.status,
      channel: booking.channel,
      price,
      priceBreakdown,
      pricingSnapshot,
      paymentPreference,
      selectedExtras: quote.selectedExtras || [],
      ...(whatsappUrl ? { whatsappUrl } : {}),
      ...(whatsappDial ? { whatsappDial } : {}),
    });

    // Meta Conversions API Lead (consent-gated, fire-and-forget; never affects the response).
    if (marketing) {
      void sendMetaLeadEvent({ req, booking, car: carForBooking, marketing });
    }
  } catch (error) {
    console.error(error.message);
    if (error.code === 11000) {
      return res.status(409).json({ success: false, message: 'Reservation conflict, please try again' });
    }
    res.status(500).json({ success: false, message: 'Failed to create reservation' });
  }
};

/**
 * Staff desk reservation — walk-in / offline.
 * Same Booking pipeline (CRM, calendar, payments, completion, reports).
 */
export const createWalkInBooking = async (req, res) => {
  try {
    const ownerId = req.user._id;
    const {
      car: carId,
      pickupDate,
      returnDate,
      fullName,
      email,
      phone,
      pickupLocationId,
      returnLocationId,
      pickupLocation,
      returnLocation,
      notes,
      status: requestedStatus,
      paymentStatus: requestedPayment,
      sendCompletionLink = false,
      markPaid = false,
      nationality,
      driverLicenseNumber,
      driverLicenseExpiry,
      driverLicenseIssuedOn,
      passportNumber,
      dateOfBirth,
      customerAddress,
      placeOfBirth,
      identityDocumentNumber,
      identityIssuedOn,
      identityExpiresOn,
      secondDriver,
      deliveredBy,
      receivedBy,
      fuelLevelStart,
      kmDepart,
      kmRetour,
      franchiseAmount,
      promoCode = '',
    } = req.body;

    const hasLocationIds =
      mongoose.isValidObjectId(pickupLocationId) && mongoose.isValidObjectId(returnLocationId);
    const hasLocationLabels = Boolean(pickupLocation && returnLocation);

    if (!carId || !pickupDate || !returnDate || !fullName || !phone || (!hasLocationIds && !hasLocationLabels)) {
      return res.status(400).json({
        success: false,
        message: 'Vehicle, dates, customer name, phone, and locations are required',
      });
    }

    if (!mongoose.isValidObjectId(carId)) {
      return res.status(400).json({ success: false, message: 'Invalid car selected' });
    }

    const normalizedEmail = email?.trim() ? email.trim().toLowerCase() : '';
    if (normalizedEmail && !isValidEmail(normalizedEmail)) {
      return res.status(400).json({ success: false, message: 'Please provide a valid email address' });
    }

    const phoneCheck = normalizeToE164(phone);
    if (!phoneCheck.valid) {
      return res.status(400).json({ success: false, message: phoneCheck.message });
    }

    const dates = parseDateRange(pickupDate, returnDate);
    if (!dates.valid) {
      return res.status(400).json({ success: false, message: dates.message });
    }

    const carData = await Car.findById(carId);
    if (!carData || carData.owner?.toString() !== ownerId.toString()) {
      return res.status(404).json({ success: false, message: 'Car not found' });
    }
    if (carData.status === 'maintenance' || !carData.isAvaliable) {
      return res.status(409).json({
        success: false,
        message: 'This vehicle is unavailable (maintenance or marked offline)',
      });
    }

    if (normalizedEmail) {
      const blacklisted = await GuestCustomer.findOne({
        owner: ownerId,
        email: normalizedEmail,
        status: 'blacklisted',
      });
      if (blacklisted) {
        return res.status(403).json({
          success: false,
          message: 'This customer is blacklisted and cannot be booked',
        });
      }
    }

    const available = await checkAvailability(carId, dates.picked, dates.returned);
    if (!available) {
      return res.status(409).json({ success: false, message: 'Car is not available for the selected dates' });
    }

    let pickupLoc = null;
    let returnLoc = null;
    if (hasLocationIds) {
      [pickupLoc, returnLoc] = await Promise.all([
        PickupLocation.findOne({ _id: pickupLocationId, isActive: true }),
        PickupLocation.findOne({ _id: returnLocationId, isActive: true }),
      ]);
      if (!pickupLoc || !returnLoc) {
        return res.status(400).json({ success: false, message: 'Please select valid pickup and drop-off locations' });
      }
      if (!carServesCity(carData, pickupLoc.city)) {
        return res.status(400).json({
          success: false,
          message: 'This vehicle is not available at the selected pickup location',
        });
      }
      if (!carServesCity(carData, returnLoc.city)) {
        return res.status(400).json({
          success: false,
          message: 'This vehicle is not available at the selected drop-off location',
        });
      }
    }

    // The email field stays exactly as the desk typed it (possibly empty). CRM and
    // promotion limits use the internal identity instead.
    const guestEmail = normalizedEmail || deskCrmKey(phoneCheck.e164);

    const quote = await buildAuthoritativeQuote({
      ownerId,
      car: carData,
      pickupDate: dates.picked,
      returnDate: dates.returned,
      pickupLoc,
      returnLoc,
      promoCode,
      customerEmail: guestEmail,
      secondDriverEnabled: Boolean(secondDriver?.enabled),
      requireValidPromoCode: true,
      selectedExtras: req.body?.selectedExtras || [],
    });
    if (!quote.ok) {
      return res.status(400).json({
        success: false,
        message: quote.message,
        code: quote.code || undefined,
        minRentalDays: quote.minRentalDays,
        maxRentalDays: quote.maxRentalDays,
        days: quote.days,
        bookingSettings: quote.settings
          ? {
              minRentalDays: quote.settings.minRentalDays,
              maxRentalDays: quote.settings.maxRentalDays,
            }
          : undefined,
      });
    }

    const reserved = await reservePromotionUsage(quote.applied, {
      customerEmail: guestEmail,
      ownerId,
    });
    if (!reserved.ok) {
      return res.status(409).json({ success: false, message: reserved.message });
    }

    const priceBreakdown = quote.priceBreakdown;
    const price = quote.price;
    const pricingSnapshot = quote.pricingSnapshot;
    const reservationId = await generateReservationId();
    const pickupLabel = pickupLoc ? formatLocationLabel(pickupLoc) : String(pickupLocation).trim();
    const returnLabel = returnLoc ? formatLocationLabel(returnLoc) : String(returnLocation).trim();

    const stillAvailable = await checkAvailability(carId, dates.picked, dates.returned);
    if (!stillAvailable) {
      await releasePromotionUsage(reserved.reserved, { customerEmail: guestEmail });
      return res.status(409).json({ success: false, message: 'Car is not available for the selected dates' });
    }

    let status = BOOKING_STATUSES.includes(requestedStatus) ? requestedStatus : 'confirmed';
    if (status === 'cancelled') status = 'confirmed';

    const paymentStatus =
      markPaid || requestedPayment === 'paid'
        ? 'paid'
        : PAYMENT_STATUSES.includes(requestedPayment)
          ? requestedPayment
          : 'pending';

    const franchiseResolved = resolveFranchiseAmount(carData, quote.settings, franchiseAmount);
    const kmDepartResolved =
      kmDepart !== undefined && kmDepart !== null && String(kmDepart).trim() !== ''
        ? String(kmDepart).trim()
        : (carData.mileage != null ? String(carData.mileage) : '');

    let booking;
    try {
      booking = await Booking.create({
      reservationId,
      car: carId,
      owner: ownerId,
      user: null,
      createdBy: ownerId,
      channel: 'walk_in',
      pickupDate: dates.picked,
      returnDate: dates.returned,
      price,
      priceBreakdown,
      pricingSnapshot,
      pendingExpiresAt: status === 'pending' ? pendingExpiresAtFromSettings(quote.settings) : null,
      customerName: fullName.trim(),
      customerEmail: normalizedEmail,
      crmKey: guestEmail,
      customerPhone: phoneCheck.e164,
      pickupLocation: pickupLabel,
      returnLocation: returnLabel,
      pickupLocationId: pickupLoc?._id || null,
      returnLocationId: returnLoc?._id || null,
      notes: notes || '',
      paymentPreference: normalizePaymentPreference(req.body?.paymentPreference),
      selectedExtras: quote.selectedExtras || [],
      nationality: nationality || '',
      dateOfBirth: dateOfBirth || '',
      customerAddress: customerAddress || '',
      placeOfBirth: placeOfBirth || '',
      identityDocumentNumber: identityDocumentNumber || '',
      identityIssuedOn: identityIssuedOn || '',
      identityExpiresOn: identityExpiresOn || '',
      driverLicenseNumber: driverLicenseNumber || '',
      driverLicenseExpiry: driverLicenseExpiry || '',
      driverLicenseIssuedOn: driverLicenseIssuedOn || '',
      passportNumber: passportNumber || '',
      deliveredBy: deliveredBy || '',
      receivedBy: receivedBy || '',
      fuelLevelStart: fuelLevelStart || '',
      kmDepart: kmDepartResolved,
      kmRetour: kmRetour || '',
      franchiseAmount: franchiseResolved,
      secondDriver: {
        enabled: Boolean(secondDriver?.enabled),
        fullName: secondDriver?.fullName?.trim() || '',
        dateOfBirth: secondDriver?.dateOfBirth?.trim() || '',
        nationality: secondDriver?.nationality?.trim() || '',
        driverLicenseNumber: secondDriver?.driverLicenseNumber?.trim() || '',
        driverLicenseExpiry: secondDriver?.driverLicenseExpiry?.trim() || '',
        passportNumber: secondDriver?.passportNumber?.trim() || '',
        phone: secondDriver?.phone?.trim() || '',
      },
      status,
      paymentStatus,
      paymentLedger: paymentStatus === 'paid'
        ? [{
            amount: price,
            method: 'cash',
            paidAt: new Date(),
            note: '',
            recordedBy: ownerId,
            source: 'walk_in',
          }]
        : [],
      completion: {
        paymentComplete: paymentStatus === 'paid',
        amountDue: price,
        amountPaid: paymentStatus === 'paid' ? price : 0,
        paymentType: paymentStatus === 'paid' ? 'full' : '',
        paymentCompletedAt: paymentStatus === 'paid' ? new Date() : null,
      },
    });
    } catch (createError) {
      await releasePromotionUsage(reserved.reserved, { customerEmail: guestEmail });
      throw createError;
    }

    await attachRedemptions({
      ownerId,
      bookingId: booking._id,
      customerEmail: guestEmail,
      customerPhone: booking.customerPhone,
      applied: quote.applied,
    });

    try {
      await Payment.create({
        booking: booking._id,
        user: null,
        amount: price,
        status: paymentStatus === 'paid' ? 'paid' : 'pending',
        gateway: 'offline',
        method: 'walk_in',
        reference: reservationId,
      });
    } catch (paymentError) {
      console.error('Payment record create failed:', paymentError.message);
    }

    let completionMeta = null;
    if (sendCompletionLink && normalizedEmail && ['confirmed', 'pending'].includes(status)) {
      try {
        if (status === 'pending') {
          booking.status = 'confirmed';
          await booking.save();
        }
        completionMeta = await initiateBookingCompletion(booking);
      } catch (err) {
        console.error('Walk-in completion link failed:', err.message);
      }
    }

    try {
      await upsertGuestFromBooking(booking);
      await createNotification({
        owner: ownerId,
        type: 'new_reservation',
        title: 'Walk-in reservation',
        message: `${booking.customerName} — ${carData.brand} ${carData.model} (${reservationId})`,
        link: '/owner/manage-bookings',
        meta: { bookingId: booking._id.toString(), reservationId, channel: 'walk_in' },
      });
      await logAudit({
        owner: ownerId,
        actor: ownerId,
        action: 'booking.walk_in.create',
        entityType: 'Booking',
        entityId: booking._id,
        details: `Walk-in reservation ${reservationId} — ${status}/${paymentStatus} — total ${price}`,
      });
    } catch (sideEffectError) {
      console.error('Walk-in side effects failed:', sideEffectError.message);
    }

    const populated = await Booking.findById(booking._id).populate('car');

    res.status(201).json({
      success: true,
      message: 'Walk-in reservation created',
      reservationId: booking.reservationId,
      booking: populated,
      completion: completionMeta
        ? {
            emailSent: completionMeta.email?.success,
            completionUrl: completionMeta.completionUrl,
          }
        : null,
    });
  } catch (error) {
    console.error(error.message);
    if (error.code === 11000) {
      return res.status(409).json({ success: false, message: 'Reservation conflict, please try again' });
    }
    res.status(500).json({ success: false, message: 'Failed to create walk-in reservation' });
  }
};

export const getOwnerBookings = async (req, res) => {
  try {
    const filters = parseFilters(req.query);
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 10));
    const sortBy = getSortField(req.query.sortBy);
    const sortOrder = req.query.sortOrder === 'asc' ? 1 : -1;
    const skip = (page - 1) * limit;

    const query = buildBookingQuery(req.user._id, filters);

    let bookings = await Booking.find(query)
      .populate('car')
      .sort({ [sortBy]: sortOrder })
      .lean();

    bookings = filterByVehicleAndCategory(bookings, filters);
    const total = bookings.length;
    const paginatedBookings = await presentAndPersistBookings(bookings.slice(skip, skip + limit));

    res.json({
      success: true,
      bookings: paginatedBookings,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      },
    });
  } catch (error) {
    console.error(error.message);
    res.status(500).json({ success: false, message: 'Failed to fetch reservations' });
  }
};

export const getOwnerBookingById = async (req, res) => {
  try {
    const { bookingId } = req.params;
    if (!mongoose.isValidObjectId(bookingId)) {
      return res.status(400).json({ success: false, message: 'Invalid reservation ID' });
    }
    const booking = await Booking.findOne({ _id: bookingId, owner: req.user._id })
      .populate('car')
      .lean();
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Reservation not found' });
    }
    const presented = (await presentAndPersistBookings([booking]))[0];
    res.json({ success: true, booking: presented });
  } catch (error) {
    console.error(error.message);
    res.status(500).json({ success: false, message: 'Failed to load reservation' });
  }
};

export const changeBookingStatus = async (req, res) => {
  try {
    const { _id } = req.user;
    const { bookingId, status, force } = req.body;

    if (!mongoose.isValidObjectId(bookingId)) {
      return res.status(400).json({ success: false, message: 'Invalid booking ID' });
    }
    if (!BOOKING_STATUSES.includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid status' });
    }

    const booking = await Booking.findById(bookingId);
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking not found' });
    }
    if (booking.owner?.toString() !== _id.toString()) {
      return res.status(403).json({ success: false, message: 'Unauthorized' });
    }

    // Ready for pickup requires documents + payment + signature
    // Force override only when explicitly enabled (ops break-glass)
    const allowForce =
      force === true &&
      String(process.env.ALLOW_FORCE_BOOKING_STATUS || '').toLowerCase() === 'true';

    if (status === 'ready_for_pickup' && !allowForce) {
      const c = booking.completion || {};
      const ready =
        c.documentsComplete && c.paymentComplete && c.signatureComplete;
      if (!ready) {
        return res.status(400).json({
          success: false,
          message:
            'Customer must complete documents, payment, and signature first. Confirm the booking to send them a secure link.',
        });
      }
    }

    if (status === 'cancelled' && booking.status !== 'cancelled') {
      const snap = booking.pricingSnapshot?.cancellation || {};
      const estimated = Number(snap.estimatedFee);
      if (Number.isFinite(estimated) && estimated >= 0) {
        booking.cancellationFeeCharged = estimated;
      } else {
        booking.cancellationFeeCharged = computeCancellationFee(
          {
            cancellationFeeType: snap.feeType || 'none',
            cancellationFeeValue: snap.feeValue || 0,
          },
          booking.pricingSnapshot?.finalPrice ?? booking.price,
        );
      }
    }

    booking.status = status;
    await booking.save();

    let completionMeta = null;
    if (status === 'confirmed') {
      try {
        const crmKey = bookingCrmKey(booking);
        if (crmKey) {
          await refreshGuestStats(booking.owner, crmKey);
        }
        await logAudit({
          owner: _id,
          actor: _id,
          action: 'booking.status',
          entityType: 'Booking',
          entityId: booking._id,
          details: `Reservation ${booking.reservationId || booking._id} → ${status}`,
        });
      } catch (e) {
        console.error(e.message);
      }

      try {
        const result = await initiateBookingCompletion(bookingId);
        const emailOk = Boolean(result.emailResult?.success);
        const emailSkipped = Boolean(result.emailResult?.skipped);
        completionMeta = {
          completionUrl: result.completionUrl,
          shareableCompletionUrl: result.completionUrl,
          emailSent: emailOk,
          emailSkipped,
          emailTo: result.emailResult?.to || booking.customerEmail,
          emailReason: result.emailResult?.reason || '',
          messageId: result.emailResult?.messageId || '',
        };
        return res.json({
          success: true,
          message: emailOk
            ? `Reservation confirmed — completion email accepted by SMTP for ${completionMeta.emailTo}`
            : emailSkipped
              ? `Reservation confirmed, but email was NOT sent: ${completionMeta.emailReason}. Configure SMTP in server/.env. Completion link is still available to copy.`
              : `Reservation confirmed, but email FAILED: ${completionMeta.emailReason}. Check server logs ([email]). You can still copy/resend the link.`,
          completion: completionMeta,
          email: result.emailResult,
        });
      } catch (completionError) {
        console.error('Completion invite failed:', completionError.message);
        try {
          const fallback = await generateCompletionLink(bookingId, { resend: true });
          completionMeta = {
            completionUrl: fallback.completionUrl,
            shareableCompletionUrl: fallback.completionUrl,
            emailSent: false,
            emailSkipped: true,
            emailTo: booking.customerEmail,
            emailReason: completionError.message,
            messageId: '',
          };
          return res.json({
            success: true,
            message: `Reservation confirmed. Completion link ready (email step failed: ${completionError.message}).`,
            completion: completionMeta,
          });
        } catch (fallbackErr) {
          console.error('Completion link fallback failed:', fallbackErr.message);
          return res.json({
            success: true,
            message: `Reservation confirmed, but completion link failed: ${fallbackErr.message}`,
            completion: null,
          });
        }
      }
    }

    try {
      const crmKey = bookingCrmKey(booking);
      if (crmKey) {
        await refreshGuestStats(booking.owner, crmKey);
      }
      await logAudit({
        owner: _id,
        actor: _id,
        action: 'booking.status',
        entityType: 'Booking',
        entityId: booking._id,
        details: `Reservation ${booking.reservationId || booking._id} → ${status}`,
      });
    } catch (e) {
      console.error(e.message);
    }

    res.json({
      success: true,
      message: `Reservation marked as ${status}`,
      completion: completionMeta,
    });
  } catch (error) {
    console.error(error.message);
    res.status(500).json({ success: false, message: 'Failed to update status' });
  }
};

export const addOwnerBookingPayment = async (req, res) => {
  try {
    const { bookingId } = req.params;
    const { amount, method, paidAt, note } = req.body;

    if (!mongoose.isValidObjectId(bookingId)) {
      return res.status(400).json({ success: false, message: 'Invalid reservation ID' });
    }

    const booking = await Booking.findOne({ _id: bookingId, owner: req.user._id });
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Reservation not found' });
    }
    if (booking.status === 'cancelled') {
      return res.status(400).json({ success: false, message: 'Cannot record a payment on a cancelled reservation' });
    }

    const figures = await addBookingPayment(booking, {
      amount,
      method: method || 'cash',
      paidAt,
      note,
      recordedBy: req.user._id,
    });

    try {
      await logAudit({
        owner: req.user._id,
        actor: req.user._id,
        action: 'booking.payment_recorded',
        entityType: 'Booking',
        entityId: booking._id,
        details: `Recorded ${Number(amount)} on ${booking.reservationId || bookingId} (${method || 'cash'})`,
      });
    } catch {
      /* ignore */
    }

    const live = await Booking.findById(booking._id).populate('car').lean();
    res.json({ success: true, booking: live, figures });
  } catch (error) {
    const status = error.status || 500;
    console.error(error.message);
    res.status(status).json({
      success: false,
      message: error.status ? error.message : 'Failed to record payment',
    });
  }
};

export const setOwnerBookingPaid = async (req, res) => {
  try {
    const { bookingId } = req.params;
    const { amountPaid, method } = req.body;

    if (!mongoose.isValidObjectId(bookingId)) {
      return res.status(400).json({ success: false, message: 'Invalid reservation ID' });
    }

    const booking = await Booking.findOne({ _id: bookingId, owner: req.user._id });
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Reservation not found' });
    }
    if (booking.status === 'cancelled') {
      return res.status(400).json({ success: false, message: 'Cannot record a payment on a cancelled reservation' });
    }

    const figures = await setCollectedAmount(booking, {
      amountPaid,
      method: method || 'cash',
      recordedBy: req.user._id,
    });

    try {
      await logAudit({
        owner: req.user._id,
        actor: req.user._id,
        action: 'booking.amount_paid_set',
        entityType: 'Booking',
        entityId: booking._id,
        details: `Amount paid set to ${Number(amountPaid)} on ${booking.reservationId || bookingId}`,
      });
    } catch {
      /* ignore */
    }

    const live = await Booking.findById(booking._id).populate('car').lean();
    res.json({ success: true, booking: live, figures });
  } catch (error) {
    const status = error.status || 500;
    console.error(error.message);
    res.status(status).json({
      success: false,
      message: error.status ? error.message : 'Failed to save amount paid',
    });
  }
};

export const changePaymentStatus = async (req, res) => {
  try {
    const { _id } = req.user;
    const { bookingId, paymentStatus } = req.body;

    if (!mongoose.isValidObjectId(bookingId)) {
      return res.status(400).json({ success: false, message: 'Invalid booking ID' });
    }
    if (!PAYMENT_STATUSES.includes(paymentStatus)) {
      return res.status(400).json({ success: false, message: 'Invalid payment status' });
    }

    const booking = await Booking.findById(bookingId);
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking not found' });
    }
    if (booking.owner?.toString() !== _id.toString()) {
      return res.status(403).json({ success: false, message: 'Unauthorized' });
    }

    booking.paymentStatus = paymentStatus;
    await booking.save();

    await Payment.findOneAndUpdate(
      { booking: bookingId },
      { status: paymentStatus },
    );

    res.json({ success: true, message: `Payment status updated to ${paymentStatus}` });
  } catch (error) {
    console.error(error.message);
    res.status(500).json({ success: false, message: 'Failed to update payment status' });
  }
};

export const updateBooking = async (req, res) => {
  try {
    const { _id } = req.user;
    const {
      bookingId,
      customerName,
      customerEmail,
      customerPhone,
      pickupDate,
      returnDate,
      pickupLocation,
      returnLocation,
      notes,
      status,
      paymentStatus,
      carId,
      dateOfBirth,
      nationality,
      customerAddress,
      placeOfBirth,
      identityDocumentNumber,
      identityIssuedOn,
      identityExpiresOn,
      driverLicenseNumber,
      driverLicenseExpiry,
      driverLicenseIssuedOn,
      passportNumber,
      secondDriver,
      deliveredBy,
      receivedBy,
      fuelLevelStart,
      kmDepart,
      kmRetour,
      franchiseAmount,
    } = req.body;

    if (!mongoose.isValidObjectId(bookingId)) {
      return res.status(400).json({ success: false, message: 'Invalid booking ID' });
    }

    let booking = await Booking.findById(bookingId).populate('car');
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking not found' });
    }
    if (booking.owner?.toString() !== _id.toString()) {
      return res.status(403).json({ success: false, message: 'Unauthorized' });
    }
    if (!booking.car) {
      return res.status(400).json({ success: false, message: 'Associated vehicle no longer exists' });
    }

    if (status && !BOOKING_STATUSES.includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid status' });
    }
    if (paymentStatus && !PAYMENT_STATUSES.includes(paymentStatus)) {
      return res.status(400).json({ success: false, message: 'Invalid payment status' });
    }

    const preservedDailyRate = booking.car?.pricePerDay;
    let vehicleChanged = false;
    let datesChanged = false;

    if (carId && mongoose.isValidObjectId(carId) && String(carId) !== String(booking.car._id)) {
      try {
        await changeBookingVehicle(_id, bookingId, carId, { actor: req.user });
        vehicleChanged = true;
      } catch (error) {
        const statusCode = error.status || 500;
        return res.status(statusCode).json({
          success: false,
          message: error.message || 'Failed to change vehicle',
          code: error.code,
        });
      }
      booking = await Booking.findById(bookingId).populate('car');
      if (!booking?.car) {
        return res.status(404).json({ success: false, message: 'Booking not found' });
      }
    }

    if (pickupDate && returnDate) {
      const dates = parseDateRange(pickupDate, returnDate);
      if (!dates.valid) {
        return res.status(400).json({ success: false, message: dates.message });
      }

      const settings = await getBookingSettings(booking.owner);
      const rules = assertBookingRules(settings, dates.picked, dates.returned, {
        existingRental: true,
      });
      if (!rules.ok) {
        return res.status(400).json({
          success: false,
          message: rules.message,
          code: rules.code || undefined,
          minRentalDays: rules.minRentalDays,
          maxRentalDays: rules.maxRentalDays,
          days: rules.days,
        });
      }

      const available = await checkAvailability(
        booking.car._id,
        dates.picked,
        dates.returned,
        bookingId,
      );
      if (!available) {
        return res.status(409).json({ success: false, message: 'Car is not available for the selected dates' });
      }

      const prevPick = new Date(booking.pickupDate).getTime();
      const prevRet = new Date(booking.returnDate).getTime();
      datesChanged = dates.picked.getTime() !== prevPick || dates.returned.getTime() !== prevRet;
      booking.pickupDate = dates.picked;
      booking.returnDate = dates.returned;
    }

    if (pickupLocation) booking.pickupLocation = pickupLocation;
    if (returnLocation) booking.returnLocation = returnLocation;

    if (secondDriver?.enabled) {
      const settings = await getBookingSettings(booking.owner);
      if (!settings.extraDriverAllowed) {
        return res.status(400).json({
          success: false,
          message: 'Extra drivers are not allowed by current booking settings',
        });
      }
    }

    // Pricing:
    // - pending: re-resolve promotions against current dates/vehicle (server-side)
    // - confirmed+: keep frozen discount amounts so expired/disabled promos don't alter history
    // Vehicle changes never reprice; they keep the reservation's existing daily rate and totals.
    if (!(vehicleChanged && !datesChanged)) {
      let pickupLoc = null;
      let returnLoc = null;
      let pickupFee = booking.priceBreakdown?.pickupDeliveryFee ?? 0;
      let dropoffFee = booking.priceBreakdown?.dropoffDeliveryFee ?? 0;

      if (booking.pickupLocationId || booking.returnLocationId) {
        [pickupLoc, returnLoc] = await Promise.all([
          booking.pickupLocationId
            ? PickupLocation.findById(booking.pickupLocationId)
            : null,
          booking.returnLocationId
            ? PickupLocation.findById(booking.returnLocationId)
            : null,
        ]);
        if (pickupLoc && returnLoc) {
          const resolved = resolveLocationDeliveryFees(pickupLoc, returnLoc);
          pickupFee = resolved.pickupDeliveryFee;
          dropoffFee = resolved.dropoffDeliveryFee;
        } else {
          if (pickupLoc) pickupFee = resolveLocationDeliveryFees(pickupLoc, null).pickupDeliveryFee;
          if (returnLoc) dropoffFee = resolveLocationDeliveryFees(null, returnLoc).dropoffDeliveryFee;
        }
      }

      const liveCar = booking.car?.pricePerDay != null
        ? booking.car
        : await Car.findById(booking.car);
      const livePlain = liveCar?.toObject ? liveCar.toObject() : { ...(liveCar || {}) };
      const carDoc = {
        ...livePlain,
        pricePerDay: preservedDailyRate != null ? preservedDailyRate : livePlain.pricePerDay,
      };

      if (booking.status === 'pending') {
        const quote = await buildAuthoritativeQuote({
          ownerId: booking.owner,
          car: carDoc,
          pickupDate: booking.pickupDate,
          returnDate: booking.returnDate,
          pickupLoc,
          returnLoc,
          promoCode: booking.pricingSnapshot?.promoCode || booking.priceBreakdown?.discounts?.[0]?.code || '',
          customerEmail: booking.customerEmail,
          secondDriverEnabled: Boolean(
            secondDriver?.enabled ?? booking.secondDriver?.enabled,
          ),
          requireValidPromoCode: false,
          frozenExtras: Array.isArray(booking.selectedExtras) ? booking.selectedExtras : [],
        });
        if (!quote.ok) {
          return res.status(400).json({ success: false, message: quote.message });
        }
        booking.priceBreakdown = quote.priceBreakdown;
        booking.price = quote.price;
        booking.pricingSnapshot = quote.pricingSnapshot;
        booking.selectedExtras = quote.selectedExtras || [];
        booking.pendingExpiresAt = pendingExpiresAtFromSettings(quote.settings, booking.createdAt || new Date());
      } else {
        const frozenDiscounts = (booking.priceBreakdown?.discounts || []).map((d) => ({
          code: d.code || '',
          label: d.label || '',
          amount: Number(d.amount) || 0,
          promotionId: d.promotionId || null,
          discountType: d.discountType || '',
          discountValue: d.discountValue ?? null,
        }));
        const frozenExtraDriverFee = Number(
          booking.priceBreakdown?.extraDriverFee
            ?? booking.pricingSnapshot?.extraDriverFee
            ?? 0,
        ) || 0;
        const serviceLines = repriceStoredExtras(
          booking.selectedExtras || [],
          calcRentalDays(booking.pickupDate, booking.returnDate),
        );

        const priceBreakdown = calculateBookingPrice({
          pricePerDay: carDoc.pricePerDay,
          pickupDate: booking.pickupDate,
          returnDate: booking.returnDate,
          pickupDeliveryFee: pickupFee,
          dropoffDeliveryFee: dropoffFee,
          extraDriverFee: frozenExtraDriverFee,
          discounts: frozenDiscounts,
          serviceCharges: serviceLines,
        });
        priceBreakdown.discounts = frozenDiscounts.map((d, i) => ({
          ...priceBreakdown.discounts[i],
          promotionId: d.promotionId,
          discountType: d.discountType,
          discountValue: d.discountValue,
        }));
        booking.priceBreakdown = priceBreakdown;
        booking.price = priceBreakdown.total;
        if (serviceLines.length) booking.selectedExtras = serviceLines;
        booking.pricingSnapshot = buildPricingSnapshot({
          priceBreakdown,
          discounts: frozenDiscounts,
          extras: {
            ...(booking.pricingSnapshot?.extras || {
              extraDriverEnabled: frozenExtraDriverFee > 0,
              extraDriverFee: frozenExtraDriverFee,
            }),
            extraDriverEnabled: Boolean(
              booking.pricingSnapshot?.extras?.extraDriverEnabled || frozenExtraDriverFee > 0,
            ),
            extraDriverFee: frozenExtraDriverFee,
            services: serviceLines,
          },
          cancellation: booking.pricingSnapshot?.cancellation || {},
          mileage: booking.pricingSnapshot?.mileage || {},
          timezone: booking.pricingSnapshot?.timezone || 'Africa/Casablanca',
        });
      }
    }

    if (customerName) booking.customerName = customerName.trim();
    if (customerEmail !== undefined) {
      // An emptied field clears the email — desk reservations may legitimately have none.
      const nextEmail = String(customerEmail).trim().toLowerCase();
      if (nextEmail && !isValidEmail(nextEmail)) {
        return res.status(400).json({ success: false, message: 'Invalid email address' });
      }
      booking.customerEmail = nextEmail;
    }
    if (customerPhone) {
      const phoneCheck = normalizeToE164(customerPhone);
      if (!phoneCheck.valid) {
        return res.status(400).json({ success: false, message: phoneCheck.message });
      }
      booking.customerPhone = phoneCheck.e164;
    }
    if (!booking.crmKey) {
      // Backfill the CRM identity for documents created before it existed.
      booking.crmKey = booking.customerEmail || deskCrmKey(booking.customerPhone);
    }
    if (isPlaceholderEmail(booking.customerEmail)) {
      // Drop legacy placeholder addresses now that crmKey carries the identity.
      booking.customerEmail = '';
    }
    applyCompletionDetailsToBooking(booking, {
      dateOfBirth,
      nationality,
      customerAddress,
      placeOfBirth,
      identityDocumentNumber,
      identityIssuedOn,
      identityExpiresOn,
      driverLicenseNumber,
      driverLicenseExpiry,
      driverLicenseIssuedOn,
      passportNumber,
      secondDriver,
      deliveredBy,
      receivedBy,
      fuelLevelStart,
      kmDepart,
      kmRetour,
      franchiseAmount,
    });
    if (notes !== undefined) booking.notes = notes;
    if (status) booking.status = status;
    if (paymentStatus) booking.paymentStatus = paymentStatus;

    await booking.save();

    if (paymentStatus) {
      await Payment.findOneAndUpdate({ booking: bookingId }, { status: paymentStatus });
    }
    if (booking.price != null) {
      await Payment.findOneAndUpdate({ booking: bookingId }, { amount: booking.price });
    }

    res.json({ success: true, message: 'Reservation updated', booking });
  } catch (error) {
    console.error(error.message);
    res.status(500).json({ success: false, message: 'Failed to update reservation' });
  }
};

export const listFleetAvailability = async (req, res) => {
  try {
    const result = await listFleetAvailabilityForPeriod(
      req.user._id,
      req.query.pickupDate,
      req.query.returnDate,
    );
    res.json({ success: true, ...result });
  } catch (error) {
    const status = error.status || 500;
    res.status(status).json({
      success: false,
      message: error.message || 'Failed to load fleet availability',
    });
  }
};

export const listBookingAvailableVehicles = async (req, res) => {
  try {
    const { bookingId } = req.params;
    const result = await listAvailableVehiclesForBooking(req.user._id, bookingId);
    res.json({ success: true, ...result });
  } catch (error) {
    const status = error.status || 500;
    res.status(status).json({
      success: false,
      message: error.message || 'Failed to list available vehicles',
    });
  }
};

export const assignBookingVehicle = async (req, res) => {
  try {
    const { bookingId, carId } = req.body;
    const result = await changeBookingVehicle(req.user._id, bookingId, carId, { actor: req.user });
    res.json({
      success: true,
      message: 'Vehicle updated',
      booking: result.booking,
      contract: result.contract,
      invoice: result.invoice,
    });
  } catch (error) {
    const status = error.status || 500;
    res.status(status).json({
      success: false,
      message: error.message || 'Failed to change vehicle',
      code: error.code,
    });
  }
};

export const deleteBooking = async (req, res) => {
  try {
    const { _id } = req.user;
    const { bookingId } = req.body;

    if (!mongoose.isValidObjectId(bookingId)) {
      return res.status(400).json({ success: false, message: 'Invalid booking ID' });
    }

    const booking = await Booking.findById(bookingId);
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking not found' });
    }
    if (booking.owner?.toString() !== _id.toString()) {
      return res.status(403).json({ success: false, message: 'Unauthorized' });
    }

    await Payment.deleteMany({ booking: bookingId });
    await Booking.findByIdAndDelete(bookingId);

    res.json({ success: true, message: 'Reservation deleted' });
  } catch (error) {
    console.error(error.message);
    res.status(500).json({ success: false, message: 'Failed to delete reservation' });
  }
};

export const exportOwnerBookings = async (req, res) => {
  try {
    const filters = parseFilters(req.query);
    const query = buildBookingQuery(req.user._id, filters);

    let bookings = await Booking.find(query)
      .populate('car')
      .sort({ createdAt: -1 })
      .lean();

    bookings = filterByVehicleAndCategory(bookings, filters);
    const presented = await presentAndPersistBookings(bookings);
    await sendReservationsExport(req, res, presented, filters);
  } catch (error) {
    console.error(error.message);
    if (!res.headersSent) {
      res.status(500).json({ success: false, message: 'Failed to export reservations' });
    }
  }
};

export const getCalendarBookings = async (req, res) => {
  try {
    const { month, year } = req.query;
    const y = parseInt(year) || new Date().getFullYear();
    const m = parseInt(month) || new Date().getMonth() + 1;

    const start = new Date(y, m - 1, 1);
    const end = new Date(y, m, 0, 23, 59, 59, 999);

    const bookings = await Booking.find({
      owner: req.user._id,
      status: { $nin: ['cancelled'] },
      pickupDate: { $lte: end },
      returnDate: { $gte: start },
    })
      .populate('car', 'brand model')
      .select('reservationId customerName pickupDate returnDate status channel car paymentStatus price priceBreakdown pricingSnapshot')
      .sort({ pickupDate: 1 })
      .lean();

    res.json({ success: true, bookings: presentBookings(bookings) });
  } catch (error) {
    console.error(error.message);
    res.status(500).json({ success: false, message: 'Failed to fetch calendar data' });
  }
};
