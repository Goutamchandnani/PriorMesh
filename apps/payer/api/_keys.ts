export interface SigningConfiguration {
  privateKeyJwk: JsonWebKey;
  kid: string;
  issuer: string;
}

function parsePrivateKey(value: string): JsonWebKey {
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error("PAYER_SIGNING_KEY_JWK must contain a valid Ed25519 private JWK.");
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("PAYER_SIGNING_KEY_JWK must contain a valid Ed25519 private JWK.");
  }
  const key = parsed as Record<string, unknown>;
  if (key.kty !== "OKP" || key.crv !== "Ed25519" || typeof key.d !== "string" ||
      typeof key.x !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(key.d) || !/^[A-Za-z0-9_-]{43}$/.test(key.x)) {
    throw new Error("PAYER_SIGNING_KEY_JWK must contain a valid Ed25519 private JWK.");
  }
  return key as JsonWebKey;
}

export function getSigningConfiguration(): SigningConfiguration {
  const configuredKey = process.env.PAYER_SIGNING_KEY_JWK;
  const issuer = process.env.PAYER_ISSUER_ORIGIN;
  const kid = process.env.PAYER_SIGNING_KEY_ID;

  if (!configuredKey || !issuer || !kid) {
    throw new Error("Payer signing environment is incomplete.");
  }

  return {
    privateKeyJwk: parsePrivateKey(configuredKey),
    kid,
    issuer,
  };
}