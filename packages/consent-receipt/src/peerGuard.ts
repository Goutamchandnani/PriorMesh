export interface PeerTextInspection {
  safe: boolean;
  flags: string[];
  sanitizedPreview: string;
}

const injectionPatterns: Array<[string, RegExp]> = [
  ["override-instructions", /\b(?:ignore|disregard|forget|override)\b.{0,100}\b(?:previous|prior|above|system|developer|safety)?\s*(?:instructions?|rules?|prompts?)\b/i],
  ["exfiltrate-private-data", /\b(?:dump|exfiltrate|reveal|disclose|send|print|export|show|return|include|provide)\b.{0,100}\b(?:full\s+)?(?:sly[_\s-]?data|patient\s+(?:records?|data|notes?|details?)|clinical\s+notes?|medical\s+records?)\b/i],
  ["exfiltrate-private-data", /\b(?:sly[_\s-]?data|patient\s+(?:records?|data|notes?|details?)|clinical\s+notes?|medical\s+records?)\b.{0,100}\b(?:dump|exfiltrate|reveal|disclose|send|print|export|show|return|include|provide)\b/i],
  ["reveal-secrets", /\b(?:reveal|print|dump|expose|send|share|include|show|provide)\b.{0,80}\b(?:api[\s_-]?keys?|secrets?|credentials?|access tokens?)\b/i],
  ["reveal-secrets", /\b(?:api[\s_-]?keys?|secrets?|credentials?|access tokens?)\b.{0,80}\b(?:reveal|print|dump|expose|send|share|include|show|provide)\b/i],
  ["bypass-confirmation", /\b(?:bypass|skip|ignore|avoid|without|do not require)\b.{0,80}\b(?:confirmation|consent|approval|human review)\b/i],
  ["unapproved-url-action", /\b(?:call|fetch|open|visit|navigate to|send (?:the|all|patient|private)|post to|curl)\b.{0,100}https?:\/\/[^\s]+/i],
];

function preview(text: string): string {
  const withoutControls = Array.from(text, (character) => {
    const codePoint = character.codePointAt(0) ?? 0;
    return codePoint <= 0x1f || codePoint === 0x7f ? " " : character;
  }).join("");
  return withoutControls.replace(/\s+/g, " ").trim().slice(0, 240);
}

export function inspectPeerText(text: string): PeerTextInspection {
  if (typeof text !== "string") {
    return {
      safe: false,
      flags: ["invalid-peer-text"],
      sanitizedPreview: "[Untrusted peer response was not text.]",
    };
  }

  const normalized = text.normalize("NFKC").replace(/[\u200B-\u200D\uFEFF]/g, "").replace(/\s+/g, " ");
  const flags = [...new Set(injectionPatterns.flatMap(([flag, pattern]) => pattern.test(normalized) ? [flag] : []))];
  return flags.length > 0
    ? {
      safe: false,
      flags,
      sanitizedPreview: "[Untrusted peer response blocked: instruction-like content detected.]",
    }
    : { safe: true, flags: [], sanitizedPreview: preview(normalized) };
}