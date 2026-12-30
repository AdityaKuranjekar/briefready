export const CONSENT_KEY = "briefready.clarity.consent";

export type ConsentChoice = "allow" | "deny" | null;

const PROJECT_ID = /^[a-z0-9]{6,20}$/;
const SCRIPT_ID = "clarity-script";

type ClarityFn = ((...args: unknown[]) => void) & { q?: unknown[][] };
type ClarityWindow = Window & {
  clarity?: ClarityFn;
  doNotTrack?: string;
};
type PrivacyNavigator = Navigator & {
  globalPrivacyControl?: boolean;
  msDoNotTrack?: string;
};

export function readConsent(): ConsentChoice {
  try {
    const value = localStorage.getItem(CONSENT_KEY);
    return value === "allow" || value === "deny" ? value : null;
  } catch {
    return null;
  }
}

export function saveConsent(choice: "allow" | "deny"): void {
  try {
    localStorage.setItem(CONSENT_KEY, choice);
  } catch {
    // Ignore storage errors in private browsing modes.
  }
}

export function privacyOptOut(): boolean {
  if (typeof navigator === "undefined" || typeof window === "undefined") return false;
  const nav = navigator as PrivacyNavigator;
  const win = window as ClarityWindow;
  if (nav.globalPrivacyControl === true) return true;
  if (nav.doNotTrack === "1" || win.doNotTrack === "1" || nav.msDoNotTrack === "1") return true;
  return false;
}

function isHomeScreen(screen?: string): boolean {
  if (screen !== undefined) return screen === "home";
  if (typeof location !== "undefined" && location.pathname !== "/" && location.pathname !== "") {
    return false;
  }
  if (typeof history !== "undefined") {
    const state = history.state as { screen?: string } | null;
    if (state?.screen && state.screen !== "home") return false;
  }
  return true;
}

export function startClarity(projectId: string, screen?: string): boolean {
  if (typeof document === "undefined" || typeof window === "undefined") return false;
  if (!PROJECT_ID.test(projectId)) return false;
  if (readConsent() !== "allow") return false;
  if (privacyOptOut()) return false;
  if (!isHomeScreen(screen)) return false;

  if (document.getElementById(SCRIPT_ID)) return true;

  const win = window as ClarityWindow;
  if (!win.clarity) {
    const queue: ClarityFn = (...args: unknown[]) => {
      queue.q ??= [];
      queue.q.push(args);
    };
    win.clarity = queue;
  }

  const script = document.createElement("script");
  script.id = SCRIPT_ID;
  script.async = true;
  script.src = `https://www.clarity.ms/tag/${projectId}`;
  document.head.appendChild(script);
  return true;
}

export function stopClarity(): void {
  if (typeof window !== "undefined") {
    const win = window as ClarityWindow;
    if (typeof win.clarity === "function") {
      try {
        win.clarity("stop");
      } catch {
        // Ignore errors if Clarity did not finish booting.
      }
    }
    delete win.clarity;
  }
  if (typeof document !== "undefined") {
    document.getElementById(SCRIPT_ID)?.remove();
  }
}
