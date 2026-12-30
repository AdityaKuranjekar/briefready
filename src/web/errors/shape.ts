/**
 * Everything an error report may hold. The browser builds reports from these lists and the server checks them
 * again, so free text, which could be a client's words, has no field to travel in.
 */
export const NAMES = [
  "Error", "TypeError", "RangeError", "ReferenceError", "SyntaxError", "URIError", "EvalError", "AggregateError",
  "AbortError", "DataError", "NetworkError", "NotAllowedError", "NotFoundError", "NotReadableError", "NotSupportedError",
  "QuotaExceededError", "SecurityError", "TimeoutError", "InvalidStateError", "DataCloneError", "ChunkLoadError",
];

/** Whole messages from browsers. Only an exact match is sent. */
export const MESSAGES = [
  "Failed to fetch",
  "Load failed",
  "NetworkError when attempting to fetch resource.",
  "Importing a module script failed.",
  "Maximum call stack size exceeded",
  "too much recursion",
  "ResizeObserver loop completed with undelivered notifications.",
  "ResizeObserver loop limit exceeded",
  "Script error.",
];

export const HIDDEN = "[hidden]";
export const SCREENS = ["home", "client", "owner", "trust", "tools", "settings", "unknown"] as const;
export const BROWSERS = ["chrome", "edge", "firefox", "safari", "other"] as const;
export const MAX_FRAMES = 20;

export type Screen = (typeof SCREENS)[number];

export interface Frame {
  filename: string;
  lineno: number;
  colno: number;
}

/** A file the build made: /assets/name-hash.js, with no query and no hash part. */
export const OWN_FILE = /^\/assets\/[A-Za-z0-9_.-]{1,60}-[A-Za-z0-9_-]{8}\.m?js$/;
export const RELEASE = /^[A-Za-z0-9._@-]{1,64}$/;
export const ENVELOPE_TYPE = "application/x-sentry-envelope";

export const pick = <T extends string>(list: readonly T[], value: unknown, other: T): T => list.find((item) => item === value) ?? other;
