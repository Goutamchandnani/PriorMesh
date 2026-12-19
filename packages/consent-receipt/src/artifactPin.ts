export interface ArtifactPinResult {
  valid: boolean;
  actualPin: string;
  expectedPin: string;
  reason?: string;
}

export interface PeerArtifactPins {
  manifest: string;
  network: string;
}

export interface PeerArtifactVerification {
  valid: boolean;
  manifest: ArtifactPinResult;
  network: ArtifactPinResult;
}

function webCrypto(): Crypto {
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi?.subtle) {
    throw new Error("Web Crypto SHA-256 is unavailable; artifact verification failed closed.");
  }
  return cryptoApi;
}

function toBytes(content: string | Uint8Array): Uint8Array<ArrayBuffer> {
  if (typeof content === "string") {
    return new TextEncoder().encode(content);
  }
  if (content instanceof Uint8Array) {
    return new Uint8Array(content);
  }
  throw new TypeError("Artifact content must be a string or Uint8Array.");
}

export async function hashArtifact(content: string | Uint8Array): Promise<string> {
  const bytes = toBytes(content);
  const digest = await webCrypto().subtle.digest("SHA-256", bytes);
  return `sha256:${Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

export async function verifyArtifactPin(
  content: string | Uint8Array,
  expectedPin: string,
): Promise<ArtifactPinResult> {
  if (typeof expectedPin !== "string" || !/^sha256:[0-9a-f]{64}$/.test(expectedPin)) {
    return {
      valid: false,
      actualPin: "",
      expectedPin: typeof expectedPin === "string" ? expectedPin : "",
      reason: "Malformed SHA-256 pin.",
    };
  }

  try {
    const actualPin = await hashArtifact(content);
    return actualPin === expectedPin
      ? { valid: true, actualPin, expectedPin }
      : { valid: false, actualPin, expectedPin, reason: "Artifact hash does not match the pinned hash." };
  } catch {
    return {
      valid: false,
      actualPin: "",
      expectedPin,
      reason: "Artifact hashing failed; verification failed closed.",
    };
  }
}

/** Verify the exact bytes for both public peer artifacts before using that peer. */
export async function verifyPeerArtifactBundle(
  manifest: string | Uint8Array,
  network: string | Uint8Array,
  pins: PeerArtifactPins,
): Promise<PeerArtifactVerification> {
  const [manifestResult, networkResult] = await Promise.all([
    verifyArtifactPin(manifest, pins.manifest),
    verifyArtifactPin(network, pins.network),
  ]);
  return {
    valid: manifestResult.valid && networkResult.valid,
    manifest: manifestResult,
    network: networkResult,
  };
}