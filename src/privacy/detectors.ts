// Adapted from saketchaudhari17-coder/briefready (server/src/ai/pii.js), used with the author's permission as told to us. Listed in docs/DISCLOSURES.md.
export type DetectedKind = "CARD" | "GSTIN" | "SECRET";

export interface Detected {
  kind: DetectedKind;
  start: number;
  end: number;
}

const MONEY_BEFORE = /(?:₹|\$|€|£|\b(?:rs\.?|inr|usd|budget|price|cost|fees?|rate))\s*$/i;
const MONEY_AFTER = /^\s*(?:k\b|lakhs?|lacs?|crores?|rupees?|rs\b|inr|usd|dollars?|\/-)/i;

export function isMoney(text: string, index: number, value: string): boolean {
  const end = index + value.length;
  return MONEY_BEFORE.test(text.slice(Math.max(0, index - 14), index)) || MONEY_AFTER.test(text.slice(end, end + 10));
}

const VERHOEFF_D = [
  "0123456789", "1234067895", "2340178956", "3401289567", "4012395678",
  "5987604321", "6598710432", "7659821043", "8765932104", "9876543210",
];
const VERHOEFF_P = [
  "0123456789", "1576283094", "5803796142", "8916043527",
  "9453126870", "4286573901", "2793806415", "7046913258",
];

/** Aadhaar check digit. */
export function verhoeffValid(digits: string): boolean {
  const check = [...digits].reverse().reduce(
    (c, digit, i) => Number(VERHOEFF_D[c]![Number(VERHOEFF_P[i % 8]![Number(digit)])]),
    0,
  );
  return digits.length > 0 && check === 0;
}

/** Payment card check digit. */
export function luhnValid(digits: string): boolean {
  const sum = [...digits].reverse().reduce((total, digit, i) => {
    const n = Number(digit) * (i % 2 === 1 ? 2 : 1);
    return total + (n > 9 ? n - 9 : n);
  }, 0);
  return digits.length > 0 && sum % 10 === 0;
}

const GST_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

export function gstinValid(gstin: string): boolean {
  if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) return false;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const value = GST_CHARS.indexOf(gstin[i]!) * (i % 2 ? 2 : 1);
    sum += Math.floor(value / 36) + (value % 36);
  }
  return GST_CHARS[(36 - (sum % 36)) % 36] === gstin[14];
}

/** Shannon entropy in bits per character. */
export function entropy(text: string): number {
  const counts = new Map<string, number>();
  for (const ch of text) counts.set(ch, (counts.get(ch) ?? 0) + 1);
  let bits = 0;
  for (const n of counts.values()) bits -= (n / text.length) * Math.log2(n / text.length);
  return bits;
}

const CARD_PATTERNS = [
  /(?<![\d-])\d{13,19}(?![\d-])/g,
  /(?<![\d-])\d{4}(?:[ -]\d{4}){2}[ -]\d{1,7}(?![\d-])/g,
  /(?<![\d-])\d{4}(?:[ -]\d{4}){3}[ -]\d{1,3}(?![\d-])/g,
  /(?<![\d-])\d{4}[ -]\d{6}[ -]\d{4,5}(?![\d-])/g,
];

// A bare run of digits needs a card-like start, so barcodes and order numbers stay.
function isCard(value: string): boolean {
  const digits = value.replace(/\D/g, "");
  if (digits.length < 13 || digits.length > 19 || !luhnValid(digits) || /^(\d)\1+$/.test(digits)) return false;
  return digits !== value || (digits.length >= 15 && /^[2-6]/.test(digits)) || /^3[0689]\d{12}$/.test(digits);
}

function findCards(source: string): Detected[] {
  return CARD_PATTERNS.flatMap((pattern) => [...source.matchAll(pattern)])
    .filter((match) => isCard(match[0]) && !isMoney(source, match.index, match[0]))
    .map((match) => ({ kind: "CARD", start: match.index, end: match.index + match[0].length }));
}

function findGstins(source: string): Detected[] {
  const pattern = /(?<![A-Za-z0-9])\d{2}[ -]?[A-Z]{5}\d{4}[A-Z][ -]?[1-9A-Z]Z[0-9A-Z](?![A-Za-z0-9])/gi;
  return [...source.matchAll(pattern)]
    .filter((match) => gstinValid(match[0].replace(/[ -]/g, "").toUpperCase()))
    .map((match) => ({ kind: "GSTIN", start: match.index, end: match.index + match[0].length }));
}

interface SecretRule {
  pattern: RegExp;
  check?: (value: string, match: RegExpMatchArray, source: string) => boolean;
}

// Words that follow "password:" in a form or a spec.
const PLAIN_AFTER_LABEL = new Set([
  "required", "optional", "reset", "field", "page", "link", "login", "none", "minimum",
  "must", "should", "will", "hidden", "masked", "where", "what", "please",
]);

// "password: sunshine" is a password. "password is required" is a sentence.
function isPasswordValue(value: string, separator: string): boolean {
  if (/^[[<{*]/.test(value)) return false;
  if (/^[:=]$/.test(separator.trim())) return !PLAIN_AFTER_LABEL.has(value.toLowerCase());
  return !/^[A-Za-z][a-z]*(?:-[a-z]+)*$|^[A-Z]+$/.test(value);
}

// Each pattern marks the secret with a group named "value", or is the secret as a whole.
const SECRET_RULES: SecretRule[] = [
  {
    pattern:
      /-----BEGIN [A-Z ]*PRIVATE KEY(?: BLOCK)?-----(?:[\s\S]{0,8000}?-----END [A-Z ]*PRIVATE KEY(?: BLOCK)?-----|(?:\s*[A-Za-z0-9+/=]{16,})*)/g,
  },
  { pattern: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g },
  {
    pattern:
      /\b(?:AIza[0-9A-Za-z_-]{30,}|(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{16,}|gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{22,}|xox[abprs]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16}|ya29\.[A-Za-z0-9_-]{20,}|rzp_(?:live|test)_[A-Za-z0-9]{10,})/g,
  },
  { pattern: /\bsk-[A-Za-z0-9_-]{20,}/g, check: (value) => /\d/.test(value) },
  {
    pattern:
      /[?&#](?:access_token|refresh_token|id_token|token|api_key|apikey|key|sig|signature|code|secret|password|auth|session|X-Amz-Signature|X-Amz-Credential)=(?<value>[^&#\s"'<>[\]]{6,})/dgi,
  },
  {
    pattern:
      /(?<![A-Za-z])(?:password|passwd|passcode|pwd|api[ _-]?key|client[ _-]secret|access[ _-]token)(?<separator>[ \t]*[:=][ \t]*|[ \t]+(?:is|hai)[ \t]+|[ \t]+-[ \t]+)["']?(?<value>[^\s"',;]{3,63}[^\s"',;.!?)])/dgi,
    check: (value, match) => isPasswordValue(value, match.groups?.separator ?? ""),
  },
  {
    pattern:
      /(?<![A-Za-z])(?:otp|(?:login|atm|upi)[ \t]+pin)(?:[ \t]+(?:code|is|hai))*[ \t]*[:=-]?[ \t]*(?<value>\d{3}[ -]\d{3}|\d{4,8})(?!\d)/dgi,
    check: (value, match, source) =>
      !/^\s*(?:users?|orders?|messages?|requests?|per\b)/i.test(source.slice(match.index! + match[0].length)) &&
      !isMoney(source, match.index! + match[0].length - value.length, value),
  },
  {
    pattern: /(?<!\d)(?<value>\d{4,8})[ \t]+is[ \t]+(?:your|the|my)[ \t]+(?:[A-Za-z]+[ \t]+)?(?:otp|verification code)\b/dgi,
  },
  // Keys of unknown formats: long, mixed and random-looking.
  {
    pattern: /(?<![A-Za-z0-9+/_.=-])[A-Za-z0-9+/_=-]+/g,
    check: (value) =>
      value.length >= 32 && value.length <= 256 && /[a-z]/.test(value) && /[A-Z]/.test(value) && /\d/.test(value) &&
      entropy(value) >= 4.2,
  },
];

function findSecrets(source: string): Detected[] {
  return SECRET_RULES.flatMap(({ pattern, check }) =>
    [...source.matchAll(pattern)].flatMap((match): Detected[] => {
      const [start, end] = match.indices?.groups?.value ?? [match.index, match.index + match[0].length];
      if (check && !check(source.slice(start, end), match, source)) return [];
      return [{ kind: "SECRET", start, end }];
    }),
  );
}

export function findDetected(source: string): Detected[] {
  return [...findCards(source), ...findGstins(source), ...findSecrets(source)];
}
