import type { StorageLike } from "./drafts";

export type ThemeChoice = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";

export const THEME_KEY = "briefready.desk.theme.v1";

/** Dark theme palette used in theme.css. Every text/surface pair meets 4.5:1 WCAG contrast. */
export const DARK_TOKENS = {
  bg: "#12131a",
  surface: "#1b1d27",
  ink: "#f5f2ed",
  soft: "#b8bcc9",
  line: "#323646",
  edge: "#5c6278",
  accent: "#f5f2ed",
  mark: "#5c4314",
  warn: "#ff8a80",
  wash: "#1f2230",
  night: "#0a0a12",
  glow: "#7cf5c4",
} as const;

interface ThemeDocument {
  documentElement: {
    dataset: Record<string, string | undefined>;
    style: { colorScheme: string };
  };
}

interface MediaQueryLike {
  matches: boolean;
  addEventListener?: (type: "change", listener: (event: { matches: boolean }) => void) => void;
  removeEventListener?: (type: "change", listener: (event: { matches: boolean }) => void) => void;
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function parseHex(hex: string): [number, number, number] {
  const clean = hex.replace(/^#/, "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  const value = Number.parseInt(full, 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function luminance(hex: string): number {
  const [r, g, b] = parseHex(hex).map((channel) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = luminance(fgHex);
  const l2 = luminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function getStoredTheme(storageOverride?: StorageLike | null): ThemeChoice {
  const storage = storageOverride === undefined ? defaultStorage() : storageOverride;
  if (!storage) return "system";
  try {
    const value = storage.getItem(THEME_KEY);
    return value === "light" || value === "dark" || value === "system" ? value : "system";
  } catch {
    return "system";
  }
}

export function saveTheme(choice: ThemeChoice, storageOverride?: StorageLike | null): void {
  const storage = storageOverride === undefined ? defaultStorage() : storageOverride;
  if (!storage) return;
  try {
    storage.setItem(THEME_KEY, choice);
  } catch {
    // Ignore storage errors so theme switching still works in private mode.
  }
}

export function resolveTheme(choice: ThemeChoice, prefersDark: boolean): ResolvedTheme {
  if (choice === "dark" || choice === "light") return choice;
  return prefersDark ? "dark" : "light";
}

export function applyTheme(
  choice: ThemeChoice,
  doc: ThemeDocument | null = typeof document === "undefined" ? null : document,
  prefersDark = typeof matchMedia === "function" ? matchMedia("(prefers-color-scheme: dark)").matches : false,
): ResolvedTheme {
  const resolved = resolveTheme(choice, prefersDark);
  if (doc) {
    doc.documentElement.dataset.theme = resolved;
    doc.documentElement.style.colorScheme = resolved;
  }
  return resolved;
}

export function initTheme(
  storageOverride?: StorageLike | null,
  doc: ThemeDocument | null = typeof document === "undefined" ? null : document,
  matchMediaFn: ((query: string) => MediaQueryLike) | undefined = typeof matchMedia === "function" ? matchMedia : undefined,
) {
  let choice = getStoredTheme(storageOverride);
  const media = matchMediaFn?.("(prefers-color-scheme: dark)");
  let resolved = applyTheme(choice, doc, media?.matches ?? false);

  const onChange = (event: { matches: boolean }) => {
    if (choice !== "system") return;
    resolved = applyTheme("system", doc, event.matches);
  };
  media?.addEventListener?.("change", onChange);

  return {
    get choice() {
      return choice;
    },
    get resolved() {
      return resolved;
    },
    setTheme(next: ThemeChoice) {
      choice = next;
      saveTheme(next, storageOverride);
      resolved = applyTheme(next, doc, media?.matches ?? false);
      return resolved;
    },
    dispose() {
      media?.removeEventListener?.("change", onChange);
    },
  };
}
