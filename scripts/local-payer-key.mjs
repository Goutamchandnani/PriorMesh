import { createHash, generateKeyPairSync, randomUUID } from "node:crypto";

const localIssuer = "https://payer.priormesh.example";

export function createLocalPayerEnvironments(baseEnvironment = process.env) {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const kid = `priormesh-payer-local-${randomUUID()}`;
  const publicJwk = publicKey.export({ format: "jwk" });
  const publicKeyDocument = {
    kid,
    issuer: localIssuer,
    kty: publicJwk.kty,
    crv: publicJwk.crv,
    x: publicJwk.x,
    note: "Ephemeral local demo key; not a production trust anchor.",
  };
  const publicKeyText = JSON.stringify(publicKeyDocument);
  const publicKeyPin = `sha256:${createHash("sha256").update(publicKeyText).digest("hex")}`;
  const buildEnvironment = {
    ...baseEnvironment,
    VITE_PAYER_PUBLIC_KEY_PIN: publicKeyPin,
  };
  delete buildEnvironment.PAYER_SIGNING_KEY_JWK;
  delete buildEnvironment.LOCAL_PAYER_PUBLIC_KEY_JSON;

  return {
    buildEnvironment,
    serverEnvironment: {
      ...baseEnvironment,
      PAYER_SIGNING_KEY_JWK: JSON.stringify(privateKey.export({ format: "jwk" })),
      PAYER_SIGNING_KEY_ID: kid,
      PAYER_ISSUER_ORIGIN: localIssuer,
      LOCAL_PAYER_PUBLIC_KEY_JSON: publicKeyText,
    },
  };
}