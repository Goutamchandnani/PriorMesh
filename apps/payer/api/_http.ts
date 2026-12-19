type HeaderValue = string | string[] | undefined;

export interface PayerApiRequest {
  method?: string;
  headers?: Record<string, HeaderValue>;
  body?: unknown;
  query?: Record<string, string | string[] | undefined>;
}

export interface PayerApiResponse {
  setHeader(name: string, value: string): unknown;
  status(code: number): PayerApiResponse;
  json(body: unknown): unknown;
}

function requestHeader(request: PayerApiRequest, name: string): string | undefined {
  const entry = Object.entries(request.headers ?? {}).find(([key]) => key.toLowerCase() === name.toLowerCase());
  const value = entry?.[1];
  return Array.isArray(value) ? value[0] : value;
}

function normalizedOrigin(value: string): string | undefined {
  try {
    const url = new URL(value);
    if ((url.protocol !== "https:" && url.protocol !== "http:") || url.origin !== value) {
      return undefined;
    }
    return url.origin;
  } catch {
    return undefined;
  }
}

function allowedOrigins(): Set<string> {
  const configured = process.env.PAYER_ALLOWED_ORIGINS;
  if (configured !== undefined) {
    return new Set(configured.split(",").map((origin) => normalizedOrigin(origin.trim())).filter(Boolean) as string[]);
  }

  if (process.env.NODE_ENV !== "production") {
    return new Set([
      "http://localhost:5173",
      "http://localhost:5175",
      "http://[::1]:5173",
      "http://[::1]:5175",
    ]);
  }
  return new Set();
}

function isSameOrigin(request: PayerApiRequest, origin: string): boolean {
  const host = requestHeader(request, "host")?.toLowerCase();
  if (!host) {
    return false;
  }
  const forwardedProtocol = requestHeader(request, "x-forwarded-proto")?.split(",")[0]?.trim();
  const protocol = forwardedProtocol || (process.env.NODE_ENV === "production" ? "https" : "http");
  try {
    const url = new URL(origin);
    return url.host.toLowerCase() === host && url.protocol === `${protocol}:`;
  } catch {
    return false;
  }
}

export function applyPayerCors(request: PayerApiRequest, response: PayerApiResponse): boolean {
  response.setHeader("Vary", "Origin");
  const origin = requestHeader(request, "origin");
  if (!origin) {
    return true;
  }

  const normalized = normalizedOrigin(origin);
  const allowed = normalized !== undefined &&
    (isSameOrigin(request, normalized) || allowedOrigins().has(normalized));
  if (!allowed) {
    response.status(403).json({ error: "Origin is not allowed." });
    return false;
  }

  response.setHeader("Access-Control-Allow-Origin", normalized);
  return true;
}

export function handlePreflight(
  request: PayerApiRequest,
  response: PayerApiResponse,
  methods: string,
): boolean {
  if (request.method?.toUpperCase() !== "OPTIONS") {
    return false;
  }
  if (!applyPayerCors(request, response)) {
    return true;
  }
  response.setHeader("Access-Control-Allow-Methods", methods);
  response.setHeader("Access-Control-Allow-Headers", "Content-Type");
  response.setHeader("Access-Control-Max-Age", "600");
  response.status(204).json({});
  return true;
}

export function setNoStore(response: PayerApiResponse): void {
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("Content-Type", "application/json; charset=utf-8");
}