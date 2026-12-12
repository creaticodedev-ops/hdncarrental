/**
 * Meta Conversions API (server-side events) for HDN Car.
 *
 * Disabled unless META_CAPI_ACCESS_TOKEN is set. Events sent:
 *   - Lead      → right after a public reservation request is stored
 *   - Purchase  → only after a Stripe payment was verified server-side
 *
 * Privacy rules
 * - Events are sent ONLY when the visitor accepted marketing cookies in the browser
 *   (the client attaches `marketing.metaConsent === true`; it is stored on the booking).
 * - No customer PII is sent: no name, e-mail, phone, address or document data.
 *   user_data contains only Meta's pseudonymous browser ids (_fbp/_fbc), IP and user agent.
 * - Deduplication with the browser Pixel uses the same event name + event_id
 *   (`lead_<reservationId>` / `purchase_<reservationId>`).
 * - Failures never affect the reservation flow (fire-and-forget, short timeout).
 */

export const DEFAULT_META_PIXEL_ID = "1213593131339160";
const DEFAULT_GRAPH_VERSION = "v23.0";
const REQUEST_TIMEOUT_MS = 5000;

const FBP_RE = /^fb\.[0-9]\.\d{10,13}\.\d{1,20}$/;
const FBC_RE = /^fb\.[0-9]\.\d{10,13}\.[A-Za-z0-9_-]{1,512}$/;

export const getMetaCapiConfig = (env = process.env) => {
  const accessToken = String(env.META_CAPI_ACCESS_TOKEN || "").trim();
  return {
    enabled: Boolean(accessToken),
    accessToken,
    pixelId: String(env.META_PIXEL_ID || DEFAULT_META_PIXEL_ID).trim(),
    graphVersion: String(env.META_GRAPH_VERSION || DEFAULT_GRAPH_VERSION).trim(),
    testEventCode: String(env.META_CAPI_TEST_EVENT_CODE || "").trim(),
  };
};

export const sanitizeFbp = (value) => {
  const v = String(value || "").trim();
  return FBP_RE.test(v) ? v : "";
};

export const sanitizeFbc = (value) => {
  const v = String(value || "").trim();
  return FBC_RE.test(v) ? v : "";
};

/** Only keep a same-site, query-free URL as event_source_url. */
export const sanitizeSourceUrl = (value, allowedOrigins = []) => {
  try {
    const url = new URL(String(value || ""));
    if (!/^https?:$/.test(url.protocol)) return "";
    if (allowedOrigins.length && !allowedOrigins.includes(url.origin)) return "";
    return `${url.origin}${url.pathname}`;
  } catch {
    return "";
  }
};

const clientOrigins = (env = process.env) =>
  String(env.CLIENT_URL || "")
    .split(",")
    .map((item) => item.trim().replace(/\/$/, ""))
    .filter(Boolean);

const firstForwardedIp = (req) => {
  const forwarded = String(req?.headers?.["x-forwarded-for"] || "").split(",")[0].trim();
  return forwarded || req?.ip || req?.socket?.remoteAddress || "";
};

/** Normalises the `marketing` block sent by the browser (consent-gated). */
export const parseMarketingPayload = (raw, env = process.env) => {
  if (!raw || typeof raw !== "object" || raw.metaConsent !== true) return null;
  return {
    metaConsent: true,
    metaFbp: sanitizeFbp(raw.fbp),
    metaFbc: sanitizeFbc(raw.fbc),
    metaSourceUrl: sanitizeSourceUrl(raw.sourceUrl, clientOrigins(env)),
  };
};

const toAmount = (value) => {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : undefined;
};

export const buildMetaEvent = ({
  eventName,
  eventId,
  eventTime = Math.floor(Date.now() / 1000),
  sourceUrl,
  fbp,
  fbc,
  clientIp,
  userAgent,
  car,
  value,
  currency = "MAD",
  extra = {},
}) => {
  const userData = {};
  if (clientIp) userData.client_ip_address = clientIp;
  if (userAgent) userData.client_user_agent = userAgent;
  if (sanitizeFbp(fbp)) userData.fbp = sanitizeFbp(fbp);
  if (sanitizeFbc(fbc)) userData.fbc = sanitizeFbc(fbc);

  const customData = { ...extra };
  const amount = toAmount(value);
  if (amount !== undefined) {
    customData.value = amount;
    customData.currency = String(currency || "MAD").toUpperCase();
  }
  if (car?._id) {
    customData.content_type = "product";
    customData.content_ids = [String(car._id)];
    const name = [car.brand, car.model].filter(Boolean).join(" ").trim();
    if (name) customData.content_name = name;
    if (car.category) customData.content_category = String(car.category);
    customData.num_items = 1;
  }

  const event = {
    event_name: eventName,
    event_time: eventTime,
    event_id: eventId,
    action_source: "website",
    user_data: userData,
    custom_data: customData,
  };
  if (sourceUrl) event.event_source_url = sourceUrl;
  return event;
};

export const postMetaEvents = async (events, config = getMetaCapiConfig(), fetchImpl = globalThis.fetch) => {
  if (!config.enabled || !events?.length || typeof fetchImpl !== "function") return { skipped: true };
  const url = `https://graph.facebook.com/${config.graphVersion}/${config.pixelId}/events`;
  const body = { data: events, access_token: config.accessToken };
  if (config.testEventCode) body.test_event_code = config.testEventCode;

  const response = await fetchImpl(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`Meta CAPI ${response.status}: ${text.slice(0, 200)}`);
  }
  return { ok: true };
};

/** Lead — call after the booking was stored. Never throws. */
export const sendMetaLeadEvent = async ({ req, booking, car, marketing }) => {
  try {
    if (!marketing?.metaConsent) return;
    const config = getMetaCapiConfig();
    if (!config.enabled) return;
    const event = buildMetaEvent({
      eventName: "Lead",
      eventId: `lead_${booking.reservationId}`,
      sourceUrl: marketing.metaSourceUrl || undefined,
      fbp: marketing.metaFbp,
      fbc: marketing.metaFbc,
      clientIp: firstForwardedIp(req),
      userAgent: String(req?.headers?.["user-agent"] || ""),
      car,
      value: booking.price,
      extra: { channel: booking.channel },
    });
    await postMetaEvents([event], config);
  } catch (error) {
    console.error("[meta-capi] Lead failed:", error.message);
  }
};

/**
 * Purchase — call only after the payment was verified with Stripe (paid + amount match).
 * Sent at most once per booking. Never throws.
 */
export const sendMetaPurchaseEvent = async ({ req, booking, amount, currency = "MAD" }) => {
  try {
    const config = getMetaCapiConfig();
    if (!config.enabled) return;
    const marketing = booking?.marketing;
    if (!marketing?.metaConsent) return;

    // Models are imported lazily so this module stays lightweight (and unit-testable).
    const [{ default: Booking }, { default: Car }] = await Promise.all([
      import("../models/Booking.js"),
      import("../models/Car.js"),
    ]);

    // Atomic claim → no double Purchase on page refresh / retries.
    const claim = await Booking.updateOne(
      { _id: booking._id, "marketing.metaPurchaseSentAt": null },
      { $set: { "marketing.metaPurchaseSentAt": new Date() } },
    );
    if (!claim.modifiedCount) return;

    try {
      const car = await Car.findById(booking.car).select("brand model category").lean();
      const event = buildMetaEvent({
        eventName: "Purchase",
        eventId: `purchase_${booking.reservationId}`,
        // Public site root — never the tokenised /complete-booking URL.
        sourceUrl: clientOrigins()[0] ? `${clientOrigins()[0]}/` : undefined,
        fbp: marketing.metaFbp,
        fbc: marketing.metaFbc,
        clientIp: firstForwardedIp(req),
        userAgent: String(req?.headers?.["user-agent"] || ""),
        car: car || { _id: booking.car },
        value: amount,
        currency,
      });
      await postMetaEvents([event], config);
    } catch (error) {
      // Release the claim so a later confirmation can retry.
      await Booking.updateOne(
        { _id: booking._id },
        { $set: { "marketing.metaPurchaseSentAt": null } },
      ).catch(() => {});
      throw error;
    }
  } catch (error) {
    console.error("[meta-capi] Purchase failed:", error.message);
  }
};

export default {
  getMetaCapiConfig,
  parseMarketingPayload,
  buildMetaEvent,
  postMetaEvents,
  sendMetaLeadEvent,
  sendMetaPurchaseEvent,
};
