import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { applyTheme, contrastRatio, DARK_TOKENS, getStoredTheme, resolveTheme, saveTheme, THEME_KEY } from "./theme";

describe("theme state", () => {
  it("uses system by default and resolves from prefersDark", () => {
    expect(getStoredTheme(null)).toBe("system");
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
    expect(resolveTheme("light", true)).toBe("light");
  });

  it("persists choice and survives blocked storage", () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    };
    saveTheme("dark", storage);
    expect(store.get(THEME_KEY)).toBe("dark");
    expect(getStoredTheme(storage)).toBe("dark");

    const blocked = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
    };
    expect(() => saveTheme("dark", blocked)).not.toThrow();
    expect(getStoredTheme(blocked)).toBe("system");
  });

  it("applies data-theme attribute to document element", () => {
    const el = { dataset: {} as Record<string, string>, style: { colorScheme: "" } };
    const resolved = applyTheme("dark", { documentElement: el }, false);
    expect(resolved).toBe("dark");
    expect(el.dataset.theme).toBe("dark");
    expect(el.style.colorScheme).toBe("dark");
  });
});

describe("dark theme contrast and CSS tokens", () => {
  it("meets WCAG 4.5:1 contrast on every dark foreground and background pair", () => {
    expect(contrastRatio(DARK_TOKENS.ink, DARK_TOKENS.bg)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(DARK_TOKENS.ink, DARK_TOKENS.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(DARK_TOKENS.soft, DARK_TOKENS.bg)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(DARK_TOKENS.soft, DARK_TOKENS.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(DARK_TOKENS.warn, DARK_TOKENS.bg)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(DARK_TOKENS.warn, DARK_TOKENS.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(DARK_TOKENS.ink, DARK_TOKENS.mark)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(DARK_TOKENS.bg, DARK_TOKENS.accent)).toBeGreaterThanOrEqual(4.5);
  });

  it("overrides styles.css tokens under [data-theme=\"dark\"]", () => {
    const css = readFileSync(new URL("./theme.css", import.meta.url), "utf8");
    expect(css).toContain('[data-theme="dark"]');
    for (const token of ["--ink", "--soft", "--line", "--edge", "--accent", "--mark", "--warn", "--wash", "--night", "--glow"]) {
      expect(css).toContain(token);
    }
  });
});
