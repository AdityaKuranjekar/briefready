export interface StandardTerms {
  payment: string;
  revisions: string;
  notIncluded: string;
}

export const TERMS_KEY = "briefready.terms.v1";

export const EMPTY_TERMS: StandardTerms = {
  payment: "",
  revisions: "",
  notIncluded: "",
};

export const TERMS_PLACEHOLDERS: StandardTerms = {
  payment: "50% upfront to start, 50% before final handover.",
  revisions: "Two rounds of changes included. Extra rounds are priced separately.",
  notIncluded: "Hosting, domain fees, stock photos, and new pages added later.",
};

const MAX_FIELD_LENGTH = 600;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function cleanField(value: unknown): string {
  return typeof value === "string" ? value.trim().slice(0, MAX_FIELD_LENGTH) : "";
}

export function sanitizeTerms(input: Partial<StandardTerms> | Record<string, unknown>): StandardTerms {
  return {
    payment: cleanField(input.payment),
    revisions: cleanField(input.revisions),
    notIncluded: cleanField(input.notIncluded),
  };
}

export function parseTerms(raw: string | null): StandardTerms {
  if (!raw) return { ...EMPTY_TERMS };
  try {
    const parsed: unknown = JSON.parse(raw);
    return isRecord(parsed) ? sanitizeTerms(parsed) : { ...EMPTY_TERMS };
  } catch {
    return { ...EMPTY_TERMS };
  }
}

function defaultLocal(): Storage | undefined {
  try {
    return typeof localStorage === "undefined" ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

export function loadTerms(storage: Storage | undefined = defaultLocal()): StandardTerms {
  try {
    return parseTerms(storage?.getItem(TERMS_KEY) ?? null);
  } catch {
    return { ...EMPTY_TERMS };
  }
}

export function saveTerms(terms: StandardTerms, storage: Storage | undefined = defaultLocal()): StandardTerms {
  const clean = sanitizeTerms(terms);
  try {
    if (!hasTerms(clean)) storage?.removeItem(TERMS_KEY);
    else storage?.setItem(TERMS_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage quota or private mode errors.
  }
  return clean;
}

export function clearTerms(storage: Storage | undefined = defaultLocal()): void {
  try {
    storage?.removeItem(TERMS_KEY);
  } catch {
    // Ignore storage errors.
  }
}

export function hasTerms(terms: StandardTerms): boolean {
  return Boolean(terms.payment.trim() || terms.revisions.trim() || terms.notIncluded.trim());
}

export function termsLines(terms: StandardTerms): { label: string; text: string }[] {
  const out: { label: string; text: string }[] = [];
  if (terms.payment.trim()) out.push({ label: "Payment", text: terms.payment.trim() });
  if (terms.revisions.trim()) out.push({ label: "Revisions", text: terms.revisions.trim() });
  if (terms.notIncluded.trim()) out.push({ label: "Not included", text: terms.notIncluded.trim() });
  return out;
}
