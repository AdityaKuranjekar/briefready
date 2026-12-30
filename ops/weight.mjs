// What a first visit downloads, measured the same way for the CI budget and the smoke check.
import { gzipSync } from "node:zlib";

/** Gzip bytes. Measured 30 Dec 2026: first load about 296,000, whole build about 3,000,000 uncompressed. */
export const LIMITS = { "first load": 340_000, "whole build": 3_300_000 };

/** Files the page asks for at once: script, style, module preloads and preloaded fonts. */
export function initialFiles(html) {
  const tags = html.match(/<(?:script|link)\b[^>]*>/g) ?? [];
  return tags
    .filter((tag) => tag.startsWith("<script") || /rel="(?:stylesheet|modulepreload|preload)"/.test(tag))
    .flatMap((tag) => /\b(?:src|href)="(\/[^"/][^"]*)"/.exec(tag)?.[1] ?? []);
}

export const gzipSize = (bytes) => gzipSync(bytes).length;

export const overBudget = (sizes, limits = LIMITS) =>
  Object.entries(sizes)
    .filter(([name, size]) => size > limits[name])
    .map(([name, size]) => `${name}: ${size} bytes, limit ${limits[name]}`);
