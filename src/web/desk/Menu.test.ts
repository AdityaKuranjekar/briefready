import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { filterCommands, isMenuShortcut, Menu, nextIndex, type MenuCommand } from "./Menu";

const sample: MenuCommand[] = [
  { id: "new", name: "New brief", keys: "N", run: () => {} },
  { id: "theme", name: "Switch theme", keys: "T", run: () => {} },
  { id: "copy", name: "Copy reply", keys: "Ctrl+C", run: () => {} },
];

describe("Menu helpers", () => {
  it("detects Ctrl+K and Cmd+K shortcuts", () => {
    expect(isMenuShortcut({ key: "k", ctrlKey: true })).toBe(true);
    expect(isMenuShortcut({ key: "K", metaKey: true })).toBe(true);
    expect(isMenuShortcut({ key: "k" })).toBe(false);
    expect(isMenuShortcut({ key: "k", ctrlKey: true, altKey: true })).toBe(false);
  });

  it("filters commands by name and keys across multiple words", () => {
    expect(filterCommands(sample, "")).toHaveLength(3);
    expect(filterCommands(sample, "theme").map((c) => c.id)).toEqual(["theme"]);
    expect(filterCommands(sample, "copy ctrl").map((c) => c.id)).toEqual(["copy"]);
    expect(filterCommands(sample, "missing")).toEqual([]);
  });

  it("moves active index with ArrowDown, ArrowUp, Home, and End", () => {
    expect(nextIndex(0, 3, "ArrowDown")).toBe(1);
    expect(nextIndex(2, 3, "ArrowDown")).toBe(0);
    expect(nextIndex(0, 3, "ArrowUp")).toBe(2);
    expect(nextIndex(1, 3, "Home")).toBe(0);
    expect(nextIndex(0, 3, "End")).toBe(2);
    expect(nextIndex(0, 0, "ArrowDown")).toBe(0);
    expect(nextIndex(1, 3, "a")).toBeNull();
  });
});

describe("Menu component", () => {
  it("renders nothing when closed and a full keyboard dialog when open", () => {
    const closed = renderToStaticMarkup(createElement(Menu, { commands: sample, open: false, onOpenChange: () => {} }));
    expect(closed).toBe("");

    const open = renderToStaticMarkup(createElement(Menu, { commands: sample, open: true, onOpenChange: () => {} }));
    expect(open).toContain('role="dialog"');
    expect(open).toContain('role="combobox"');
    expect(open).toContain('role="listbox"');
    expect(open).toContain('role="option"');
    expect(open).toContain("New brief");
    expect(open).toContain("Switch theme");
    expect(open).toContain("<kbd>Ctrl+C</kbd>");
  });

  it("ships menu.css with required classes, 560px width, and dark theme rules", () => {
    const css = readFileSync(new URL("./menu.css", import.meta.url), "utf8");
    for (const cls of [".desk-menu-backdrop", ".desk-menu", ".desk-menu-bar", ".desk-menu-list", ".desk-menu-empty"]) {
      expect(css).toContain(cls);
    }
    expect(css).toContain("560px");
    expect(css).toContain('[data-theme="dark"]');
  });
});
