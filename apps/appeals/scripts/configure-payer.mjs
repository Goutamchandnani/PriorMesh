const configuredOrigin = process.env.VITE_PAYER_ORIGIN?.trim();
const isVercelBuild = process.env.VERCEL === "1" || process.env.VERCEL_ENV !== undefined;

if (isVercelBuild && !configuredOrigin) {
  throw new Error("VITE_PAYER_ORIGIN must be set for a Vercel build.");
}

if (configuredOrigin) {
  let url;
  try {
    url = new URL(configuredOrigin);
  } catch {
    throw new TypeError("VITE_PAYER_ORIGIN must be an exact HTTP(S) origin.");
  }
  if (url.origin !== configuredOrigin || !["https:", "http:"].includes(url.protocol) || url.username || url.password) {
    throw new TypeError("VITE_PAYER_ORIGIN must be an exact HTTP(S) origin.");
  }
  if (isVercelBuild && url.protocol !== "https:") {
    throw new TypeError("VITE_PAYER_ORIGIN must be HTTPS for Vercel builds.");
  }
}