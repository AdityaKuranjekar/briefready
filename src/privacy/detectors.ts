export type DetectedKind = "CARD" | "GSTIN" | "SECRET";

export interface DetectedSpan {
  kind: DetectedKind;
  start: number;
  end: number;
}

interface Rule {
  kind: DetectedKind;
  pattern: RegExp;
  pick?: (match: RegExpMatchArray, source: string) => { start: number; end: number } | null;
}

// Dihedral group D5 tables generated from (r^a s^f)(r^b s^g) = r^(a + (-1)^f b) s^(f ^ g).
const D5_MUL: number[][] = Array.from({ length: 10 }, (_, j) =>
  Array.from({ length: 10 }, (_, k) => {
    const fj = j >= 5 ? 1 : 0;
    const fk = k >= 5 ? 1 : 0;
    const rot = ((j % 5) + (fj ? 5 - (k % 5) : k % 5)) % 5;
    return (fj ^ fk) * 5 + rot;
  }),
);

// Repeated application of Verhoeff's base permutation (order 8).
const VERHOEFF_BASE = [1, 5, 7, 6, 2, 8, 3, 0, 9, 4];
const VERHOEFF_PERM: number[][] = Array.from({ length: 8 }, () => Array<number>(10).fill(0));
for (let n = 0; n < 10; n++) VERHOEFF_PERM[0]![n] = n;
for (let i = 1; i < 8; i++) {
  for (let n = 0; n < 10; n++) {
    VERHOEFF_PERM[i]![n] = VERHOEFF_BASE[VERHOEFF_PERM[i - 1]![n]!]!;
  }
}

const BASE36 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const GSTIN_SHAPE = /^(?:0[1-9]|[12]\d|3[0-8]|97|99)[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

const MONEY_PREFIX = /(?:(?:\b(?:rs\.?|inr|usd|eur|gbp))|[₹$€£])\s*$/i;
const MONEY_OR_QTY_SUFFIX =
  /^\s*(?:rupees?|rs\.?|inr|usd|eur|gbp|crores?|lakhs?|orders?|pages?|items?|users?|views?|posts?|videos?|units?|boxes?|cakes?|packs?|seconds?|mins?|minutes?|hours?|days?|weeks?|months?|years?|k\b|x\d)/i;

const PLACEHOLDER_TOKEN = /^\[[A-Z_]+(?:_\d+)?\]$/;

// Plain English words that often follow "password is", "API key:", or "secret is".
const SECRET_STOPWORDS = new Set([
  "not", "required", "optional", "needed", "missing", "wrong", "invalid",
  "expired", "incorrect", "reset", "forgot", "forgotten", "changed", "updated",
  "saved", "stored", "hidden", "masked", "encrypted", "hashed", "where", "what",
  "when", "which", "how", "why", "who", "good", "great", "simple", "easy",
  "hard", "strong", "weak", "safe", "secure", "public", "private", "shared",
  "here", "there", "below", "above", "none", "null", "true", "false", "yes",
  "no", "working", "broken", "enabled", "disabled", "minimum", "maximum",
  "must", "should", "will", "would", "can", "could", "the", "this", "that",
  "your", "our", "their", "very", "really", "also", "only", "just", "never",
  "always", "please", "thank", "thanks", "page", "link", "form", "field",
  "email", "login", "screen", "check", "policy", "rules", "manager",
  "generator", "protection", "protected", "wala", "chahiye",
]);

/** ISO/IEC 7812 Luhn check over digits (spaces and hyphens allowed). */
export function luhnValid(raw: string): boolean {
  const digits = raw.replace(/[\s-]/g, "");
  if (!/^\d{2,}$/.test(digits)) return false;
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = digits.charCodeAt(i) - 48;
    if (double) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    double = !double;
  }
  return sum % 10 === 0;
}

/** Verhoeff check over digits using the generated D5 group tables. */
export function verhoeffValid(raw: string): boolean {
  const digits = raw.replace(/[\s-]/g, "");
  if (!/^\d+$/.test(digits)) return false;
  let c = 0;
  for (let i = 0; i < digits.length; i++) {
    const d = digits.charCodeAt(digits.length - 1 - i) - 48;
    c = D5_MUL[c]![VERHOEFF_PERM[i % 8]![d]!]!;
  }
  return c === 0;
}

/** Indian GSTIN check character (base 36, alternating weights 1 and 2). */
export function gstinValid(raw: string): boolean {
  const clean = raw.replace(/[\s-]/g, "").toUpperCase();
  if (clean.length !== 15 || !GSTIN_SHAPE.test(clean)) return false;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const val = BASE36.indexOf(clean[i]!);
    const product = val * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  const expected = BASE36[(36 - (sum % 36)) % 36];
  return clean[14] === expected;
}

/** Shannon entropy in bits per character. */
export function entropy(text: string): number {
  if (text.length === 0) return 0;
  const counts = new Map<string, number>();
  for (const ch of text) {
    counts.set(ch, (counts.get(ch) ?? 0) + 1);
  }
  let bits = 0;
  for (const count of counts.values()) {
    const p = count / text.length;
    bits -= p * Math.log2(p);
  }
  return bits;
}

/** True when the slice looks like a currency amount or counted quantity. */
export function isMoney(source: string, start: number, value: string): boolean {
  const before = source.slice(Math.max(0, start - 16), start);
  const after = source.slice(start + value.length, start + value.length + 24);
  return MONEY_PREFIX.test(before) || MONEY_OR_QTY_SUFFIX.test(after);
}

function charClasses(text: string): number {
  let classes = 0;
  if (/[a-z]/.test(text)) classes++;
  if (/[A-Z]/.test(text)) classes++;
  if (/\d/.test(text)) classes++;
  if (/[^A-Za-z0-9]/.test(text)) classes++;
  return classes;
}

function isValidCardDigits(digits: string): boolean {
  if (digits.length < 13 || digits.length > 19) return false;
  if (/^(\d)\1+$/.test(digits)) return false;
  return luhnValid(digits);
}

function pickCard(match: RegExpMatchArray, source: string): { start: number; end: number } | null {
  const start = match.index ?? 0;
  const raw = match[0];
  if (isMoney(source, start, raw)) return null;

  const fullDigits = raw.replace(/\D/g, "");
  if (isValidCardDigits(fullDigits)) {
    return { start, end: start + raw.length };
  }

  // If a 3- or 4-digit CVV trails the card with a separator, drop the CVV group.
  const trailingGroup = /[ -]\d{3,4}$/.exec(raw);
  if (trailingGroup) {
    const prefix = raw.slice(0, trailingGroup.index);
    const prefixDigits = prefix.replace(/\D/g, "");
    if (isValidCardDigits(prefixDigits) && !isMoney(source, start, prefix)) {
      return { start, end: start + prefix.length };
    }
  }

  return null;
}

function trimSecretEnd(raw: string): string {
  let end = raw.length;
  while (end > 0 && /[.,;!?)\]}"']/.test(raw[end - 1]!)) {
    end--;
  }
  return raw.slice(0, end);
}

function isPlaceholder(raw: string): boolean {
  return PLACEHOLDER_TOKEN.test(raw.replace(/[.,;!?)"']+$/, ""));
}

function pickLabeledSecret(match: RegExpMatchArray): { start: number; end: number } | null {
  const rawValue = match[1];
  if (!rawValue || isPlaceholder(rawValue)) return null;
  const value = trimSecretEnd(rawValue);
  if (value.length < 4) return null;
  if (SECRET_STOPWORDS.has(value.toLowerCase())) return null;

  const fullStart = match.index ?? 0;
  const offset = match[0].lastIndexOf(rawValue);
  return { start: fullStart + offset, end: fullStart + offset + value.length };
}

function pickOtp(match: RegExpMatchArray, source: string): { start: number; end: number } | null {
  const rawValue = match[1];
  if (!rawValue) return null;
  const fullStart = match.index ?? 0;
  const offset = match[0].lastIndexOf(rawValue);
  const start = fullStart + offset;
  if (isMoney(source, start, rawValue)) return null;
  return { start, end: start + rawValue.length };
}

function pickQueryToken(match: RegExpMatchArray): { start: number; end: number } | null {
  const rawValue = match[1];
  if (!rawValue || isPlaceholder(rawValue)) return null;
  const value = trimSecretEnd(rawValue);
  if (value.length < 6) return null;
  const fullStart = match.index ?? 0;
  const offset = match[0].lastIndexOf(rawValue);
  return { start: fullStart + offset, end: fullStart + offset + value.length };
}

const RULES: readonly Rule[] = [
  // Payment cards (IIN 2-6, 13-19 digits, Luhn-valid, with CVV separation).
  {
    kind: "CARD",
    pattern: /(?<![\d+.])[2-6]\d*(?:[ -]\d+)*(?!\d|\.\d)/g,
    pick: pickCard,
  },
  // Indian GSTIN (15 chars, optional spaces or hyphens around the PAN).
  {
    kind: "GSTIN",
    pattern: /(?<![A-Za-z0-9])(?:0[1-9]|[12]\d|3[0-8]|97|99)[\s-]?[A-Za-z]{5}\d{4}[A-Za-z][\s-]?[1-9A-Za-z][Zz][0-9A-Za-z](?![A-Za-z0-9])/g,
    pick: (m) => (gstinValid(m[0]) ? { start: m.index ?? 0, end: (m.index ?? 0) + m[0].length } : null),
  },
  // PEM private key blocks, including truncated blocks without an END footer.
  {
    kind: "SECRET",
    pattern: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----(?:[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----|(?:[ \t]*\r?\n[A-Za-z0-9+/=]{4,})+)/g,
  },
  // JWTs (three base64url segments starting with eyJ).
  {
    kind: "SECRET",
    pattern: /(?<![A-Za-z0-9_-])eyJ[A-Za-z0-9_-]{6,}\.eyJ[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}(?![A-Za-z0-9_-])/g,
  },
  // Known provider API key prefixes.
  {
    kind: "SECRET",
    pattern: /(?<![A-Za-z0-9_-])(?:AIza[0-9A-Za-z_-]{30,}|(?:AKIA|ASIA)[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|rzp_(?:live|test)_[A-Za-z0-9]{14,}|xox[baprs]-[0-9A-Za-z-]{10,}|SG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,})(?![A-Za-z0-9_-])/g,
  },
  // sk- keys require digits or uppercase so hyphenated English phrases stay whole.
  {
    kind: "SECRET",
    pattern: /(?<![A-Za-z0-9_-])sk-(?:proj-|ant-|live-|test-)?[A-Za-z0-9_-]{20,}(?![A-Za-z0-9_-])/g,
    pick: (m) => (/[A-Z]/.test(m[0]) || /\d/.test(m[0]) ? { start: m.index ?? 0, end: (m.index ?? 0) + m[0].length } : null),
  },
  // OTP and PIN codes before or after their label.
  {
    kind: "SECRET",
    pattern: /\b(?:otp|one[- ]time[- ]pass(?:word|code)?|verification[- ]code|upi\s+pin|atm\s+pin|mpin|tpin)\b(?:\s*(?:is|code|:|=|-)\s*|\s+)(\d{4,8}|\d{3}[ -]\d{3})(?!\d)/gi,
    pick: pickOtp,
  },
  {
    kind: "SECRET",
    pattern: /(?<!\d)(\d{4,8}|\d{3}[ -]\d{3})\s+(?:is\s+)?(?:your|the|my)?\s*otp\b/gi,
    pick: pickOtp,
  },
  // Labeled secrets ("password: X", "DB_PASSWORD=X", "pwd is X", "password - X", "api key: X").
  {
    kind: "SECRET",
    pattern: /(?<![A-Za-z0-9])(?:[A-Za-z0-9]+_)?(?:password|passwd|pwd|passcode|passphrase|api[ _-]?key|access[ _-]?key|secret[ _-]?key|client[ _-]?secret|auth[ _-]?token|access[ _-]?token|refresh[ _-]?token|private[ _-]?key|secret)\b(?:\s*[:=]\s*|\s+is\s+|\s+-\s+)["']?([^\s"'<>]+)/gi,
    pick: pickLabeledSecret,
  },
  // Sensitive token parameters inside links (e.g. ?token=... or ?X-Amz-Signature=...).
  {
    kind: "SECRET",
    pattern: /[?&#](?:token|access_token|refresh_token|id_token|auth|auth_token|api_key|apikey|key|secret|client_secret|session|session_id|sid|jwt|sig|signature|x-amz-signature|x-amz-security-token|x-amz-credential|password|passwd|pwd)=([^&\s#"'>]+)/gi,
    pick: pickQueryToken,
  },
  // Long standalone random strings with mixed character classes and high entropy.
  {
    kind: "SECRET",
    pattern: /(?<![A-Za-z0-9_./:-])[A-Za-z0-9]{20,}(?![A-Za-z0-9_/-]|\.[A-Za-z0-9])/g,
    pick: (m) => {
      const value = m[0];
      if (charClasses(value) < 3 || entropy(value) < 3.5) return null;
      return { start: m.index ?? 0, end: (m.index ?? 0) + value.length };
    },
  },
];

export function findDetected(source: string): DetectedSpan[] {
  const found: DetectedSpan[] = [];
  for (const rule of RULES) {
    for (const match of source.matchAll(rule.pattern)) {
      const span = rule.pick
        ? rule.pick(match, source)
        : { start: match.index ?? 0, end: (match.index ?? 0) + match[0].length };
      if (span && span.end > span.start) {
        found.push({ kind: rule.kind, start: span.start, end: span.end });
      }
    }
  }
  return found;
}
