export type WorkKind = "general" | "web" | "app" | "shop" | "brand";
export type ThemeChoice = "light" | "dark";
export type OwnProvider = "gemini" | "adaption";

export interface Settings {
  workKind: WorkKind;
  extraUnclear: string[];
  emailSignature: string;
  countryCode: string;
  slackUrl: string;
  discordUrl: string;
  theme: ThemeChoice;
}

export interface TabKey {
  provider: OwnProvider;
  apiKey: string;
}

export const SETTINGS_KEY = "briefready.settings.v1";
export const TAB_KEY = "briefready.ownkey.v1";

export const WORK_KINDS: { value: WorkKind; label: string }[] = [
  { value: "general", label: "General" },
  { value: "web", label: "Web" },
  { value: "app", label: "App" },
  { value: "shop", label: "Shop" },
  { value: "brand", label: "Brand" },
];

export const DEFAULT_SETTINGS: Settings = {
  workKind: "general",
  extraUnclear: [],
  emailSignature: "Best,",
  countryCode: "",
  slackUrl: "",
  discordUrl: "",
  theme: "light",
};

export const DEFAULT_TAB_KEY: TabKey = {
  provider: "gemini",
  apiKey: "",
};

const VALID_WORK_KINDS = new Set<WorkKind>(WORK_KINDS.map((item) => item.value));

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseUnclearWords(raw: string | string[]): string[] {
  const parts = Array.isArray(raw) ? raw : raw.split(/[,\n]+/);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of parts) {
    if (typeof part !== "string") continue;
    const clean = part.trim().slice(0, 60);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= 50) break;
  }
  return out;
}

function cleanDigits(value: unknown): string {
  return typeof value === "string" ? value.replace(/\D/g, "").slice(0, 4) : "";
}

function cleanUrl(value: unknown): string {
  return typeof value === "string" ? value.trim().slice(0, 500) : "";
}

export function sanitizeSettings(input: Partial<Settings> | Record<string, unknown>): Settings {
  const workKind = typeof input.workKind === "string" && VALID_WORK_KINDS.has(input.workKind as WorkKind)
    ? (input.workKind as WorkKind)
    : DEFAULT_SETTINGS.workKind;
  const theme: ThemeChoice = input.theme === "dark" ? "dark" : "light";
  const emailSignature = typeof input.emailSignature === "string"
    ? input.emailSignature.slice(0, 200)
    : DEFAULT_SETTINGS.emailSignature;
  const extraUnclear = Array.isArray(input.extraUnclear)
    ? parseUnclearWords(input.extraUnclear.filter((v): v is string => typeof v === "string"))
    : [];
  return {
    workKind,
    extraUnclear,
    emailSignature,
    countryCode: cleanDigits(input.countryCode),
    slackUrl: cleanUrl(input.slackUrl),
    discordUrl: cleanUrl(input.discordUrl),
    theme,
  };
}

export function parseSettings(raw: string | null): Settings {
  if (!raw) return { ...DEFAULT_SETTINGS, extraUnclear: [] };
  try {
    const parsed: unknown = JSON.parse(raw);
    return isRecord(parsed) ? sanitizeSettings(parsed) : { ...DEFAULT_SETTINGS, extraUnclear: [] };
  } catch {
    return { ...DEFAULT_SETTINGS, extraUnclear: [] };
  }
}

function defaultLocal(): Storage | undefined {
  try { return typeof localStorage === "undefined" ? undefined : localStorage; } catch { return undefined; }
}

function defaultSession(): Storage | undefined {
  try { return typeof sessionStorage === "undefined" ? undefined : sessionStorage; } catch { return undefined; }
}

export function loadSettings(storage: Storage | undefined = defaultLocal()): Settings {
  try {
    return parseSettings(storage?.getItem(SETTINGS_KEY) ?? null);
  } catch {
    return { ...DEFAULT_SETTINGS, extraUnclear: [] };
  }
}

export function saveSettings(settings: Settings, storage: Storage | undefined = defaultLocal()): Settings {
  const clean = sanitizeSettings(settings);
  try {
    storage?.setItem(SETTINGS_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage quota or private mode errors.
  }
  return clean;
}

export function parseTabKey(raw: string | null): TabKey {
  if (!raw) return { ...DEFAULT_TAB_KEY };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return { ...DEFAULT_TAB_KEY };
    const provider: OwnProvider = parsed.provider === "adaption" ? "adaption" : "gemini";
    const apiKey = typeof parsed.apiKey === "string" ? parsed.apiKey.trim().slice(0, 256) : "";
    return { provider, apiKey };
  } catch {
    return { ...DEFAULT_TAB_KEY };
  }
}

export function loadTabKey(storage: Storage | undefined = defaultSession()): TabKey {
  try {
    return parseTabKey(storage?.getItem(TAB_KEY) ?? null);
  } catch {
    return { ...DEFAULT_TAB_KEY };
  }
}

export function saveTabKey(key: TabKey, storage: Storage | undefined = defaultSession()): TabKey {
  const clean: TabKey = {
    provider: key.provider === "adaption" ? "adaption" : "gemini",
    apiKey: key.apiKey.trim().slice(0, 256),
  };
  try {
    if (!clean.apiKey) storage?.removeItem(TAB_KEY);
    else storage?.setItem(TAB_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage errors.
  }
  return clean;
}

export function clearTabKey(storage: Storage | undefined = defaultSession()): void {
  try { storage?.removeItem(TAB_KEY); } catch { /* ignore */ }
}

export function ownKeyHeaders(key: TabKey): Record<string, string> {
  const trimmed = key.apiKey.trim();
  if (!trimmed) return {};
  return { "X-Own-Key": trimmed, "X-Own-Provider": key.provider };
}

function clearPrefixed(storage: Storage | undefined): void {
  if (!storage) return;
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k && k.startsWith("briefready.")) toRemove.push(k);
    }
    for (const k of toRemove) storage.removeItem(k);
  } catch {
    // Ignore storage errors.
  }
}

export function deleteEverythingOnDevice(
  local: Storage | undefined = defaultLocal(),
  session: Storage | undefined = defaultSession(),
): void {
  clearPrefixed(local);
  clearPrefixed(session);
}

export function applyTheme(theme: ThemeChoice): void {
  if (typeof document !== "undefined") {
    document.documentElement.dataset.theme = theme;
  }
}
