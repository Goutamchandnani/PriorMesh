/** Publicly disclosed demo-only key; production must use PAYER_SIGNING_KEY_JWK. */
export const DEV_DEMO_PRIVATE_KEY_JWK: JsonWebKey = {
  key_ops: ["sign"],
  ext: true,
  alg: "EdDSA",
  crv: "Ed25519",
  d: "Sjr4RvR4ZBQ7YKKFB6r-l505u1nA-2CDAe9ffgvUF3w",
  x: "PSVkqV_6iTKbc9sHIP79RPISEGlNEgmZ6akUEMbAVhA",
  kty: "OKP",
};