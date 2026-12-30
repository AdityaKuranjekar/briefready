import { findDetected } from "./detectors";

export type MaskKind =
  | "EMAIL"
  | "PHONE"
  | "UPI"
  | "URL"
  | "PAN"
  | "AADHAAR"
  | "BANK"
  | "ADDRESS"
  | "NAME"
  | "CARD"
  | "GSTIN"
  | "SECRET";

export interface MaskEntry {
  kind: MaskKind;
  placeholder: string;
  value: string;
}

export interface MaskResult {
  text: string;
  entries: MaskEntry[];
}

export type MaskSummary = Partial<Record<MaskKind, number>>;

interface Candidate {
  kind: MaskKind;
  start: number;
  end: number;
  priority: number;
}

const PRIORITY: Record<MaskKind, number> = {
  URL: 11,
  SECRET: 10,
  GSTIN: 9,
  EMAIL: 8,
  UPI: 7,
  ADDRESS: 6,
  CARD: 5.5,
  BANK: 5,
  PAN: 4,
  AADHAAR: 3,
  PHONE: 2,
  NAME: 1,
};

export const PLACEHOLDER = new RegExp(`\\[(?:${Object.keys(PRIORITY).join("|")})_\\d+\\]`, "g");

const UPI_HANDLES = new Set([
  "upi", "okaxis", "okhdfcbank", "okicici", "oksbi", "okbizaxis",
  "ybl", "ibl", "axl", "paytm", "ptyes", "ptaxis", "pthdfc", "ptsbi",
  "apl", "yapl", "rapl", "icici", "hdfcbank", "sbi", "axisbank", "kotak",
  "indus", "federal", "barodampay", "pnb", "cnrb", "unionbank", "boi",
  "idbi", "aubank", "bandhan", "rbl", "yesbank", "yesbankltd", "yesg",
  "yespay", "citi", "hsbc", "sc", "dbs", "jio", "airtel",
  "airtelpaymentsbank", "fbl", "freecharge", "mobikwik", "ikwik", "slice",
  "jupiteraxis", "fi", "niyoicici", "naviaxis", "pingpay", "postbank",
  "waaxis", "wahdfcbank", "waicici", "wasbi", "kmbl", "kbl", "sib", "kvb",
  "tmb", "csbpay", "dcb", "equitas", "esaf", "idfcfirst", "idfcbank",
  "indianbank", "iob", "mahb", "psb", "uco", "uboi", "abfspay", "allbank",
  "bajaj", "cbin", "centralbank", "dlb", "eazypay", "fam", "finobank",
  "gpay", "imobile", "indie", "jkb", "kaypay", "myicici", "nsdl",
  "pockets", "rblbank", "scb", "tapicici", "tjsb",
]);

const SENSITIVE_QUERY_KEYS = new Set([
  "token", "access_token", "refresh_token", "id_token", "auth", "auth_token",
  "api_key", "apikey", "key", "secret", "client_secret", "session",
  "session_id", "sid", "jwt", "sig", "signature", "password", "passwd",
  "pwd", "pass", "code", "invite", "magic", "reset", "verify", "otp",
  "login", "user", "username", "email", "uid", "credential", "private_key",
]);

const SENSITIVE_PATH_PREFIX =
  /\/(?:login|signin|sign-in|auth|oauth|reset-password|reset|verify|invite|magic-link|magic|activate|unsubscribe)\/([A-Za-z0-9._~-]{8,})(?:\/|$)/i;

const BANK_CONTEXT =
  /\b(?:account|acct|a\/c|ac\s*no\.?|bank|ifsc|neft|rtgs|imps|iban|swift|routing|khata)\b/i;

const UPI_CONTEXT = /\b(?:upi|vpa|gpay|phonepe|paytm|bhim)\b/i;

const CURRENCY_PREFIX = /(?:rs\.?|inr|usd|eur|gbp|₹|\$|€|£)\s*$/i;

const QUANTITY_SUFFIX =
  /^\s*(?:orders?|pages?|items?|users?|views?|posts?|videos?|rupees?|rs\.?|inr|crore|lakh|lakhs|k\b|x\d)/i;

const ADDRESS_CUE =
  /\b(?:road|rd\.?|street|st\.?|lane|avenue|ave\.?|marg|nagar|colony|sector|phase|block|flat|apt\.?|apartment|house|plot|shop|floor|tower|plaza|complex|enclave|vihar|puram|layout|extension|extn\.?|cross|main|park|garden|heights|residency|chowk|bazaar|bazar|market|circle|square|near|opp\.?|opposite|behind|beside|building|bldg\.?|wing|suite|gali|mohalla|village|taluka|district|dist\.?|address|pin\s*code|pincode|pin\s*[:\-]|mumbai|delhi|bengaluru|bangalore|hyderabad|chennai|kolkata|pune|ahmedabad|jaipur|surat|lucknow|indore|noida|gurgaon|gurugram|chandigarh|kochi|coimbatore|nagpur|bhopal|patna|vadodara|thane|maharashtra|karnataka|telangana|gujarat|rajasthan|kerala|haryana|punjab)\b/i;

const ADDRESS_LABEL =
  /(?:(?:office|home|delivery|shipping|billing|shop|store|mera|hamara|our|my)\s+)?(?:address|location|ship\s+to)\s*(?:is|hai)?\s*[:\-]?\s*$/i;

const NAME_STOPWORDS = new Set([
  "i", "we", "you", "they", "he", "she", "it", "the", "this", "that",
  "there", "here", "please", "looking", "interested", "planning", "building",
  "running", "working", "calling", "writing", "messaging", "sending",
  "sharing", "need", "want", "have", "from", "for", "with", "about",
  "regarding", "team", "admin", "support", "sales", "info", "hello", "hi",
  "hey", "sir", "madam", "bhai", "yaar", "bro", "okay", "ok", "yes", "no",
  "not", "very", "really", "also", "just", "only", "still", "already",
  "currently", "actually", "basically", "sure", "great", "good", "fine",
  "happy", "ready", "available", "free", "busy", "open", "new", "old",
  "my", "our", "your", "a", "an", "all", "some", "any", "best", "warm",
  "kind", "thanks", "regards", "cheers", "website", "project", "business",
  "company", "client", "customer", "owner", "founder", "manager", "director",
  "developer", "designer", "freelancer", "agency", "studio", "store", "shop",
  "brand", "app", "page", "pages", "order", "orders", "budget", "deadline",
  "monday", "tuesday", "wednesday", "thursday", "friday", "saturday",
  "sunday", "january", "february", "march", "april", "may", "june", "july",
  "august", "september", "october", "november", "december", "today",
  "tomorrow", "yesterday", "urgent", "important", "final", "draft", "note",
  "details", "update", "quote", "price", "cost", "payment", "delivery",
  "home", "contact", "india",
]);

function trimUrlEnd(raw: string): string {
  let end = raw.length;
  while (end > 0) {
    const ch = raw[end - 1];
    if (ch === "." || ch === "," || ch === ";" || ch === "!" || ch === "?" || ch === ":" || ch === "'" || ch === '"') {
      end--;
      continue;
    }
    if (ch === ")" || ch === "]") {
      const open = ch === ")" ? "(" : "[";
      const opens = raw.slice(0, end).split(open).length - 1;
      const closes = raw.slice(0, end).split(ch).length - 1;
      if (closes > opens) {
        end--;
        continue;
      }
    }
    break;
  }
  return raw.slice(0, end);
}

function isSensitiveUrl(raw: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return false;
  }
  if (parsed.username !== "" || parsed.password !== "") {
    return true;
  }
  for (const [key, val] of parsed.searchParams.entries()) {
    if (val !== "" && SENSITIVE_QUERY_KEYS.has(key.toLowerCase())) {
      return true;
    }
  }
  if (parsed.hash.length > 1) {
    const hashParams = new URLSearchParams(parsed.hash.slice(1));
    for (const [key, val] of hashParams.entries()) {
      if (val !== "" && SENSITIVE_QUERY_KEYS.has(key.toLowerCase())) {
        return true;
      }
    }
  }
  return SENSITIVE_PATH_PREFIX.test(parsed.pathname);
}

function findSensitiveUrls(source: string): Candidate[] {
  const results: Candidate[] = [];
  const pattern = /https?:\/\/[^\s<>"{}|\\^`]+/gi;
  for (const match of source.matchAll(pattern)) {
    const cleaned = trimUrlEnd(match[0]);
    if (cleaned.length > 0 && isSensitiveUrl(cleaned)) {
      results.push({
        kind: "URL",
        start: match.index,
        end: match.index + cleaned.length,
        priority: PRIORITY.URL,
      });
    }
  }
  return results;
}

function findEmails(source: string): Candidate[] {
  const results: Candidate[] = [];
  const pattern =
    /(?<![A-Za-z0-9._%+-])[A-Za-z0-9_%+-](?:[A-Za-z0-9._%+-]{0,62}[A-Za-z0-9_%+-])?@(?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,24}(?![A-Za-z0-9_-]|\.[A-Za-z0-9])/g;
  for (const match of source.matchAll(pattern)) {
    if (match[0].includes("..")) continue;
    results.push({
      kind: "EMAIL",
      start: match.index,
      end: match.index + match[0].length,
      priority: PRIORITY.EMAIL,
    });
  }
  return results;
}

function findUpiIds(source: string): Candidate[] {
  const results: Candidate[] = [];
  const pattern =
    /(?<![A-Za-z0-9._%+-])([A-Za-z0-9][A-Za-z0-9._-]{1,62})@([A-Za-z]{2,24})(?![A-Za-z0-9_-]|\.[A-Za-z0-9])/g;
  for (const match of source.matchAll(pattern)) {
    const handle = (match[2] ?? "").toLowerCase();
    const before = source.slice(Math.max(0, match.index - 25), match.index);
    if (UPI_HANDLES.has(handle) || UPI_CONTEXT.test(before)) {
      results.push({
        kind: "UPI",
        start: match.index,
        end: match.index + match[0].length,
        priority: PRIORITY.UPI,
      });
    }
  }
  return results;
}

function findPans(source: string): Candidate[] {
  const results: Candidate[] = [];
  const pattern = /(?<![A-Za-z0-9])[A-Z]{5}\d{4}[A-Z](?![A-Za-z0-9])/g;
  for (const match of source.matchAll(pattern)) {
    results.push({
      kind: "PAN",
      start: match.index,
      end: match.index + match[0].length,
      priority: PRIORITY.PAN,
    });
  }
  return results;
}

function lineBounds(source: string, index: number): { start: number; end: number } {
  const prevNl = source.lastIndexOf("\n", index - 1);
  const nextNl = source.indexOf("\n", index);
  return {
    start: prevNl === -1 ? 0 : prevNl + 1,
    end: nextNl === -1 ? source.length : nextNl,
  };
}

function findBankDetails(source: string): Candidate[] {
  const results: Candidate[] = [];

  const ifscPattern = /(?<![A-Za-z0-9])[A-Z]{4}0[A-Z0-9]{6}(?![A-Za-z0-9])/g;
  for (const match of source.matchAll(ifscPattern)) {
    const bounds = lineBounds(source, match.index);
    const contextBefore = source.slice(Math.max(bounds.start, match.index - 45), match.index);
    const contextAfter = source.slice(
      match.index + match[0].length,
      Math.min(bounds.end, match.index + match[0].length + 30),
    );
    if (BANK_CONTEXT.test(contextBefore) || BANK_CONTEXT.test(contextAfter)) {
      results.push({
        kind: "BANK",
        start: match.index,
        end: match.index + match[0].length,
        priority: PRIORITY.BANK,
      });
    }
  }

  const accountPattern = /(?<![+\d])\d(?:[\s-]?\d){8,17}(?!\d)/g;
  for (const match of source.matchAll(accountPattern)) {
    const digits = match[0].replace(/\D/g, "");
    if (digits.length < 9 || digits.length > 18) continue;
    const bounds = lineBounds(source, match.index);
    const before = source.slice(Math.max(bounds.start, match.index - 50), match.index);
    const after = source.slice(
      match.index + match[0].length,
      Math.min(bounds.end, match.index + match[0].length + 40),
    );
    if (CURRENCY_PREFIX.test(before) || QUANTITY_SUFFIX.test(after)) continue;
    if (BANK_CONTEXT.test(before) || BANK_CONTEXT.test(after)) {
      results.push({
        kind: "BANK",
        start: match.index,
        end: match.index + match[0].length,
        priority: PRIORITY.BANK,
      });
    }
  }

  return results;
}

function findAadhaar(source: string): Candidate[] {
  const results: Candidate[] = [];
  const pattern = /(?<![+\d])(?:\d{4}[\s-]\d{4}[\s-]\d{4}|\d{12})(?!\d)/g;
  for (const match of source.matchAll(pattern)) {
    const before = source.slice(Math.max(0, match.index - 12), match.index);
    const after = source.slice(match.index + match[0].length, match.index + match[0].length + 20);
    if (CURRENCY_PREFIX.test(before) || QUANTITY_SUFFIX.test(after)) continue;
    results.push({
      kind: "AADHAAR",
      start: match.index,
      end: match.index + match[0].length,
      priority: PRIORITY.AADHAAR,
    });
  }
  return results;
}

function findPhones(source: string): Candidate[] {
  const results: Candidate[] = [];
  const patterns = [
    // Parenthesized country code like (+91) 98765 43210
    /(?<![\d+])\(\+[1-9]\d{0,2}\)[\s-]*\d{2,5}(?:[\s-]?\d{2,5}){1,3}(?!\d)/g,
    // International with + country code (9-15 digits total)
    /(?<![\d+])\+[1-9]\d{0,2}(?:[\s-]*\(\d{1,4}\)|[\s-]+\d{1,5})(?:[\s-]?\d{2,5}){1,4}(?!\d)/g,
    // Compact +91 or international without spaces
    /(?<![\d+])\+[1-9]\d{8,14}(?!\d)/g,
    // Parenthesized area code like (415) 555-0199
    /(?<![\d+])\(\d{3}\)[\s-]?\d{3}[\s-]\d{4}(?!\d)/g,
    // Indian mobile with optional leading 0, spaces or dashes
    /(?<![\d+])0?[6-9]\d{2}[\s-]?\d{2,3}[\s-]?\d{4,5}(?!\d)/g,
    // Indian mobile in two five-digit groups separated by a dot
    /(?<![\d+])(?<!\d\.)[6-9]\d{4}\.\d{5}(?!\d|\.\d)/g,
    // Indian mobile in five two-digit groups separated by dashes
    /(?<![\d+])(?<!\d-)[6-9]\d(?:-\d{2}){4}(?!\d|-\d)/g,
    // Indian landline with STD code (requires separator so bare numbers don't match)
    /(?<![\d+])0[1-9]\d{1,3}[\s-]\d{3,4}[\s-]?\d{3,4}(?!\d)/g,
  ];

  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) {
      const raw = match[0];
      const digits = raw.replace(/\D/g, "");
      const hasPlus = raw.startsWith("+") || raw.startsWith("(+");
      if (hasPlus && (digits.length < 9 || digits.length > 15)) continue;
      if (!hasPlus && !raw.startsWith("0") && !raw.startsWith("(") && digits.length !== 10) {
        continue;
      }
      if (!hasPlus && raw.startsWith("0") && (digits.length < 10 || digits.length > 11)) {
        continue;
      }
      // Reject ISO-like dates such as 2027-02-15
      if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) continue;

      const before = source.slice(Math.max(0, match.index - 12), match.index);
      const after = source.slice(match.index + raw.length, match.index + raw.length + 20);
      if (CURRENCY_PREFIX.test(before) || QUANTITY_SUFFIX.test(after)) continue;

      results.push({
        kind: "PHONE",
        start: match.index,
        end: match.index + raw.length,
        priority: PRIORITY.PHONE,
      });
    }
  }
  return results;
}

function trimAddressStart(prefix: string): number {
  const labelMatch = ADDRESS_LABEL.exec(prefix);
  if (labelMatch) {
    // Only strip a label if there is actual address content after it; handled by caller
    return prefix.length;
  }

  // Strip up to an explicit label inside the prefix (e.g. "My address is: 42 MG Road...")
  const inlineLabel =
    /(?:(?:office|home|delivery|shipping|billing|shop|store|mera|hamara|our|my)\s+)?(?:address|location|ship\s+to)\s*(?:is|hai)?\s*[:\-]\s*/gi;
  let lastLabelEnd = 0;
  for (const m of prefix.matchAll(inlineLabel)) {
    lastLabelEnd = m.index + m[0].length;
  }
  if (lastLabelEnd > 0) {
    return lastLabelEnd;
  }

  // Strip preceding sentence boundary or emoji delimiter so we only mask the address clause
  const boundary = /(?:\.\s+|;\s+|\|\s+|\p{Extended_Pictographic}\s*)/gu;
  let start = 0;
  for (const m of prefix.matchAll(boundary)) {
    start = m.index + m[0].length;
  }

  // Strip leading whitespace or bullet markers
  while (start < prefix.length && /[\s\-•*]/.test(prefix[start] ?? "")) {
    start++;
  }
  return start;
}

const CITIES = "Mumbai|Navi Mumbai|Delhi|New Delhi|Noida|Greater Noida|Gurgaon|Gurugram|Faridabad|Ghaziabad|Pune|Bengaluru|Bangalore|Hyderabad|Secunderabad|Chennai|Kolkata|Ahmedabad|Gandhinagar|Surat|Vadodara|Rajkot|Jaipur|Jodhpur|Udaipur|Kota|Chandigarh|Mohali|Panchkula|Ludhiana|Amritsar|Lucknow|Kanpur|Agra|Varanasi|Prayagraj|Meerut|Indore|Bhopal|Nagpur|Nashik|Thane|Aurangabad|Kolhapur|Goa|Panaji|Kochi|Thiruvananthapuram|Kozhikode|Coimbatore|Madurai|Mysuru|Mysore|Mangaluru|Visakhapatnam|Vijayawada|Patna|Ranchi|Raipur|Bhubaneswar|Cuttack|Guwahati|Dehradun|Shimla|Jammu|Srinagar";

/** A house number with a named road or colony, or a numbered sector with its city. No PIN needed. */
function findStreetAddresses(source: string): Candidate[] {
  // Only a known city, on the same line. "MG Road, Website chahiye" must keep its request.
  const locality = String.raw`(?:[ \t]*,[ \t]*(?:${CITIES})\b)?(?:[ \t]*[-,]?[ \t]*[1-9]\d{2}[ \t]?\d{3}(?!\d))?`;
  const street = String.raw`(?:(?:H\.?[ \t]?No\.?|House|Flat|Plot|Shop)(?:[ \t]+No\.?)?[ \t]*)?(?<![\d.,])\d{1,4}[A-Za-z]?(?:[/-]\d{1,4})?,?[ \t]+(?:(?:[A-Z]\.){1,3}[ \t]*|[A-Z][\w'-]*[ \t]+){1,3}(?:Road|Rd\b|Street|Nagar|Marg|Lane|Colony|road|street|nagar|marg)\b`;
  const sector = String.raw`\b[Ss]ector[ \t-]*\d{1,3},[ \t]*(?:${CITIES})\b`;
  return [...source.matchAll(new RegExp("(?:" + street + "|" + sector + ")" + locality, "g"))]
    .map((match) => ({ kind: "ADDRESS" as const, start: match.index, end: match.index + match[0].length, priority: PRIORITY.ADDRESS }));
}

function findAddresses(source: string): Candidate[] {
  const results: Candidate[] = [];
  const pinPattern = /(?<!\d)[1-9]\d{2}[^\S\r\n]?\d{3}(?!\d)/g;

  for (const match of source.matchAll(pinPattern)) {
    const pinStart = match.index;
    const pinEnd = pinStart + match[0].length;
    const bounds = lineBounds(source, pinStart);
    const windowStart = Math.max(bounds.start, pinStart - 140);
    const beforePin = source.slice(windowStart, pinStart);
    const afterPin = source.slice(pinEnd, Math.min(bounds.end, pinEnd + 24));

    if (CURRENCY_PREFIX.test(beforePin) || QUANTITY_SUFFIX.test(afterPin)) continue;

    // Require an address cue in the text leading up to the PIN code
    if (!ADDRESS_CUE.test(beforePin)) continue;

    const relStart = trimAddressStart(beforePin);
    const absStart = windowStart + relStart;
    // Must have meaningful street/locality text before the PIN (not just "PIN: ")
    const leadingText = source.slice(absStart, pinStart).replace(/[\s,:\-()]+/g, "");
    if (leadingText.length < 4 || /^pin(?:code)?$/i.test(leadingText)) continue;

    let absEnd = pinEnd;
    const indiaMatch = /^,?\s*India\b/i.exec(afterPin);
    if (indiaMatch) {
      absEnd += indiaMatch[0].length;
    }

    results.push({
      kind: "ADDRESS",
      start: absStart,
      end: absEnd,
      priority: PRIORITY.ADDRESS,
    });
  }
  return results;
}

function isValidPersonName(name: string): boolean {
  const words = name.trim().split(/\s+/);
  if (words.length === 0 || words.length > 3) return false;
  for (const word of words) {
    const clean = word.replace(/\.$/, "");
    if (clean.length === 0) return false;
    if (NAME_STOPWORDS.has(clean.toLowerCase())) return false;
  }
  return true;
}

function findNames(source: string): Candidate[] {
  const results: Candidate[] = [];
  const nameSticky = /[A-Z][a-z]{1,24}(?:[ \t]+[A-Z](?:\.|[a-z]{1,24})){0,2}(?![A-Za-z])/y;

  const triggers: Array<{ pattern: RegExp; requireSuffix?: RegExp }> = [
    // Sign-offs: "Regards, Priya Sharma", "Warm regards,\nRohan Mehta", "Thanks, Ananya"
    {
      pattern:
        /(?:^|[\n.!?;])\s*(?:(?:warm|best|kind|with)\s+regards|thanks\s*(?:&|and)\s*regards|regards|best\s+wishes|yours\s+(?:sincerely|truly|faithfully)|sincerely|cheers|warmly|thanks|thank\s+you|many\s+thanks|dhanyavaad|shukriya|best)\s*[,:\-]?(?:[ \t]*\r?\n){0,2}[ \t]*/gi,
    },
    // Introductions: "I am X", "I'm X", "My name is X", "This is X", "Myself X", "Mera naam X"
    {
      pattern:
        /(?:^|[\n.!?;,]\s*|\b(?:hi|hello|hey|namaste)\s+|\p{Extended_Pictographic}\s*)(?:i\s+am|i'm|my\s+name\s+is|this\s+is|myself|mera\s+naam|name\s*[:\-]|contact\s+person\s*[:\-]|client\s+name\s*[:\-])[ \t]+/giu,
    },
    // Hinglish "Main <Name> bol raha/rahi/hoon"
    {
      pattern:
        /(?:^|[\n.!?;,]\s*|\b(?:hi|hello|hey|namaste)\s+|\p{Extended_Pictographic}\s*)main[ \t]+/giu,
      requireSuffix: /^[ \t]+(?:bol\s+rah[ai]|hoon|hu)\b/i,
    },
  ];

  for (const { pattern, requireSuffix } of triggers) {
    for (const match of source.matchAll(pattern)) {
      const start = match.index + match[0].length;
      nameSticky.lastIndex = start;
      const nameMatch = nameSticky.exec(source);
      if (!nameMatch) continue;
      const name = nameMatch[0];
      if (!isValidPersonName(name)) continue;
      if (requireSuffix && !requireSuffix.test(source.slice(start + name.length, start + name.length + 24))) {
        continue;
      }

      results.push({
        kind: "NAME",
        start,
        end: start + name.length,
        priority: PRIORITY.NAME,
      });
    }
  }
  return results;
}

function resolveOverlaps(candidates: Candidate[]): Candidate[] {
  const sorted = [...candidates].sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    const lenDiff = (b.end - b.start) - (a.end - a.start);
    if (lenDiff !== 0) return lenDiff;
    return a.start - b.start;
  });

  const accepted: Candidate[] = [];
  for (const cand of sorted) {
    const overlaps = accepted.some((kept) => cand.start < kept.end && kept.start < cand.end);
    if (!overlaps) {
      accepted.push(cand);
    }
  }

  return accepted.sort((a, b) => a.start - b.start);
}

function collectExistingPlaceholders(source: string): Set<string> {
  const existing = new Set<string>();
  for (const match of source.matchAll(/\[[A-Z]+_\d+\]/g)) {
    existing.add(match[0]);
  }
  return existing;
}

export function mask(source: string): MaskResult {
  if (source.length === 0) {
    return { text: "", entries: [] };
  }

  // Devanagari digits and their ASCII equivalents each occupy one UTF-16 unit.
  const numericSource = source.replace(/[\u0966-\u096f]/g, (digit) => String(digit.charCodeAt(0) - 0x0966));
  const candidates = [
    ...findSensitiveUrls(source),
    ...findEmails(source),
    ...findUpiIds(source),
    ...findAddresses(numericSource),
    ...findStreetAddresses(numericSource),
    ...findBankDetails(source),
    ...findPans(source),
    ...findAadhaar(numericSource),
    ...findPhones(numericSource),
    ...findNames(source),
    ...findDetected(numericSource).map((found) => ({ ...found, priority: PRIORITY[found.kind] })),
  ];

  const chosen = resolveOverlaps(candidates);
  if (chosen.length === 0) {
    return { text: source, entries: [] };
  }

  // Reserve any literal [KIND_N] tokens already in the input so unmask cannot collide with them.
  const reserved = collectExistingPlaceholders(source);
  const counters: Partial<Record<MaskKind, number>> = {};
  const valueToPlaceholder = new Map<string, string>();
  const entries: MaskEntry[] = [];

  const parts: string[] = [];
  let cursor = 0;

  for (const span of chosen) {
    const value = source.slice(span.start, span.end);
    const key = `${span.kind}\0${value}`;
    let placeholder = valueToPlaceholder.get(key);

    if (!placeholder) {
      let next = (counters[span.kind] ?? 0) + 1;
      let candidate = `[${span.kind}_${next}]`;
      while (reserved.has(candidate)) {
        next++;
        candidate = `[${span.kind}_${next}]`;
      }
      counters[span.kind] = next;
      reserved.add(candidate);
      placeholder = candidate;
      valueToPlaceholder.set(key, placeholder);
      entries.push({ kind: span.kind, placeholder, value });
    }

    parts.push(source.slice(cursor, span.start), placeholder);
    cursor = span.end;
  }

  parts.push(source.slice(cursor));
  return { text: parts.join(""), entries };
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function unmask(text: string, entries: readonly MaskEntry[]): string {
  if (entries.length === 0 || text.length === 0) {
    return text;
  }

  const byPlaceholder = new Map<string, string>();
  const patterns: string[] = [];
  for (const entry of entries) {
    if (!byPlaceholder.has(entry.placeholder)) {
      byPlaceholder.set(entry.placeholder, entry.value);
      patterns.push(escapeRegExp(entry.placeholder));
    }
  }

  // Single-pass replacement prevents a restored value from being re-substituted.
  const regex = new RegExp(patterns.join("|"), "g");
  return text.replace(regex, (token) => byPlaceholder.get(token) ?? token);
}

export function summary(entries: readonly MaskEntry[]): MaskSummary {
  const counts: MaskSummary = {};
  for (const entry of entries) {
    counts[entry.kind] = (counts[entry.kind] ?? 0) + 1;
  }
  return counts;
}
