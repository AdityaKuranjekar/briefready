import { BROWSERS, ENVELOPE_TYPE, type Frame, HIDDEN, MAX_FRAMES, MESSAGES, NAMES, OWN_FILE, pick, RELEASE, type Screen, SCREENS } from "./shape";

const MAX_REPORTS = 5;

let release: string | undefined;
let started = false;
const sent = new Set<string>();

function screenFromAddress(): Screen {
  const hash = location.hash;
  if (hash.startsWith("#c=")) return "client";
  if (hash.startsWith("#p=")) return "owner";
  if (hash === "#trust") return "trust";
  if (hash === "#tools") return "tools";
  return "home";
}

function browserFamily(): (typeof BROWSERS)[number] {
  const agent = navigator.userAgent;
  if (/Edg(?:e|A|iOS)?\//.test(agent)) return "edge";
  if (/Firefox\/|FxiOS\//.test(agent)) return "firefox";
  if (/Chrome\/|CriOS\//.test(agent)) return "chrome";
  return /Safari\//.test(agent) ? "safari" : "other";
}

/** File, line and column of our own frames. Function names and every other line are left behind. */
function framesOf(stack: unknown, message: string): Frame[] {
  if (typeof stack !== "string") return [];
  // Chrome puts the message at the top of the stack, and a quoted line in it must not read as a frame.
  const at = message ? stack.indexOf(message) : -1;
  const frames: Frame[] = [];
  for (const line of stack.slice(at < 0 ? 0 : at + message.length).split("\n")) {
    const found = /^(?:\s*at (?:.*\()?|[^@\s]*@)(https?:\/\/[^\s()]+):(\d{1,7}):(\d{1,7})\)?$/.exec(line);
    if (!found?.[1]?.startsWith(`${location.origin}/`)) continue;
    const filename = found[1].slice(location.origin.length);
    if (OWN_FILE.test(filename)) frames.push({ filename, lineno: Number(found[2]), colno: Number(found[3]) });
    if (frames.length === MAX_FRAMES) break;
  }
  // Sentry lists the newest call last.
  return frames.reverse();
}

function send(error: unknown, screen: Screen): void {
  const record = (error && typeof error === "object" ? error : {}) as { name?: unknown; message?: unknown; stack?: unknown };
  const message = typeof error === "string" ? error : typeof record.message === "string" ? record.message : "";
  const type = pick(NAMES, record.name, "Error");
  const value = MESSAGES.includes(message) ? message : HIDDEN;
  const frames = framesOf(record.stack, message);
  const key = JSON.stringify([type, value, frames]);
  if (sent.size >= MAX_REPORTS || sent.has(key)) return;
  sent.add(key);

  const id = crypto.randomUUID().replaceAll("-", "");
  const event = {
    event_id: id,
    platform: "javascript",
    level: "error",
    ...(release ? { release } : {}),
    exception: { values: [{ type, value, ...(frames.length ? { stacktrace: { frames } } : {}) }] },
    tags: { screen: pick(SCREENS, screen, "unknown"), browser: browserFamily() },
  };
  void fetch("/api/errors", {
    method: "POST",
    headers: { "Content-Type": ENVELOPE_TYPE },
    body: [{ event_id: id }, { type: "event" }, event].map((part) => JSON.stringify(part)).join("\n"),
    credentials: "omit",
    keepalive: true,
  }).catch(() => {});
}

/** Reports one caught error. Does nothing before startErrors, and never throws. */
export function reportError(error: unknown, where?: Screen): void {
  if (!started) return;
  try {
    send(error, where ?? screenFromAddress());
  } catch {
    // A report must never cause another error.
  }
}

/** The DSN only switches reports on here. The server decides where they go. */
export function startErrors(setup: { dsn?: string; release?: string }): void {
  if (started || !setup.dsn?.trim()) return;
  started = true;
  release = setup.release && RELEASE.test(setup.release) ? setup.release : undefined;
  addEventListener("error", (event) => reportError(event.error ?? event.message));
  addEventListener("unhandledrejection", (event) => reportError(event.reason));
}
