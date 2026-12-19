import { canonicalJson } from "./canonicalJson.js";

export interface SigningKeyPair {
  publicKeyJwk: JsonWebKey;
  privateKeyJwk: JsonWebKey;
}

function subtleCrypto(): SubtleCrypto {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("Web Crypto is unavailable; Ed25519 operations failed closed.");
  }
  return subtle;
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> | undefined {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) {
    return undefined;
  }
  try {
    const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    return bytesToBase64Url(bytes) === value ? bytes : undefined;
  } catch {
    return undefined;
  }
}

function isNotSupportedError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "NotSupportedError";
}

export async function generateSigningKeyPair(): Promise<SigningKeyPair> {
  const subtle = subtleCrypto();
  try {
    const generated = await subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
    if (!("privateKey" in generated) || !("publicKey" in generated)) {
      throw new Error("Invalid key pair.");
    }
    const [privateKeyJwk, publicKeyJwk] = await Promise.all([
      subtle.exportKey("jwk", generated.privateKey),
      subtle.exportKey("jwk", generated.publicKey),
    ]);
    return { publicKeyJwk, privateKeyJwk };
  } catch {
    throw new Error("Ed25519 key generation is unavailable or failed in this Web Crypto implementation.");
  }
}

export async function signCanonicalPayload(payload: unknown, privateKeyJwk: JsonWebKey): Promise<string> {
  const serialized = new TextEncoder().encode(canonicalJson(payload));
  const subtle = subtleCrypto();
  try {
    const key = await subtle.importKey("jwk", privateKeyJwk, { name: "Ed25519" }, false, ["sign"]);
    const signature = await subtle.sign({ name: "Ed25519" }, key, serialized);
    return bytesToBase64Url(new Uint8Array(signature));
  } catch {
    throw new Error("Ed25519 signing failed; check the private key and browser support.");
  }
}

export async function verifyCanonicalPayload(
  payload: unknown,
  signature: string,
  publicKeyJwk: JsonWebKey,
): Promise<boolean> {
  const subtle = subtleCrypto();
  const signatureBytes = typeof signature === "string" ? base64UrlToBytes(signature) : undefined;
  if (!signatureBytes || signatureBytes.length !== 64) {
    return false;
  }
  const serialized = new TextEncoder().encode(canonicalJson(payload));
  try {
    const key = await subtle.importKey("jwk", publicKeyJwk, { name: "Ed25519" }, false, ["verify"]);
    return await subtle.verify({ name: "Ed25519" }, key, signatureBytes, serialized);
  } catch (error) {
    if (isNotSupportedError(error)) {
      throw new Error("Ed25519 verification is unavailable in this Web Crypto implementation.", { cause: error });
    }
    return false;
  }
}