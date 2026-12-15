/**
 * Build the CORS allow-list from CLIENT_URL without opening the API to the world.
 *
 * - Keeps the configured origins
 * - For each https host, also authorizes the www / apex sibling (hdncar.com ↔ www.hdncar.com)
 * - Always includes the HDN CAR production hosts as a safety net in production
 * - Never returns "*" or reflects arbitrary Origin headers
 */

const PRODUCTION_HOSTS = Object.freeze(["hdncar.com", "www.hdncar.com"]);

const DEFAULT_ORIGINS = Object.freeze([
  "https://hdncar.com",
  "https://www.hdncar.com",
  "http://localhost:5173",
  "http://localhost:3000",
]);

const normalizeOrigin = (value) => {
  const raw = String(value || "").trim().replace(/\/$/, "");
  if (!raw) return "";
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return "";
    return url.origin;
  } catch {
    return "";
  }
};

/** Add apex ↔ www sibling for the same protocol when the host is a registrable site. */
export const withWwwSibling = (origin) => {
  const normalized = normalizeOrigin(origin);
  if (!normalized) return [];
  try {
    const url = new URL(normalized);
    const host = url.hostname.toLowerCase();
    if (host === "localhost" || /^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
      return [normalized];
    }
    const siblingHost = host.startsWith("www.") ? host.slice(4) : `www.${host}`;
    return Array.from(new Set([normalized, `${url.protocol}//${siblingHost}`]));
  } catch {
    return normalized ? [normalized] : [];
  }
};

export const buildAllowedOrigins = (clientUrlEnv = process.env.CLIENT_URL, nodeEnv = process.env.NODE_ENV) => {
  const fromEnv = String(clientUrlEnv || "")
    .split(",")
    .map((part) => normalizeOrigin(part))
    .filter(Boolean);

  const seed = fromEnv.length ? fromEnv : [...DEFAULT_ORIGINS];
  const expanded = new Set();

  seed.forEach((origin) => {
    withWwwSibling(origin).forEach((item) => expanded.add(item));
  });

  // Production safety net: never lock out the live HDN CAR sites if CLIENT_URL was mis-typed.
  if (nodeEnv === "production") {
    PRODUCTION_HOSTS.forEach((host) => expanded.add(`https://${host}`));
  }

  return Array.from(expanded);
};

export const isOriginAllowed = (origin, allowedOrigins) => {
  if (!origin) return true; // same-origin / curl / server-to-server
  return allowedOrigins.includes(origin);
};

export default {
  buildAllowedOrigins,
  withWwwSibling,
  isOriginAllowed,
  DEFAULT_ORIGINS,
};
