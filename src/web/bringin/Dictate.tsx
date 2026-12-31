import { useEffect, useRef, useState } from "react";
import { Button } from "../Buttons";
import "./bringin.css";

const SEEN_KEY = "briefready.dictate.seen";

export const DICTATE_NOTICE = "Your browser may send your voice to its maker to turn it into text.";

export const DICTATE_LANGS = [
  { code: "en-IN", label: "English" },
  { code: "hi-IN", label: "Hindi" },
] as const;

export type DictateLang = (typeof DICTATE_LANGS)[number]["code"];

interface SpeechResultItem {
  readonly isFinal: boolean;
  readonly 0?: { readonly transcript: string };
}

interface SpeechEvent {
  readonly resultIndex: number;
  readonly results: ArrayLike<SpeechResultItem>;
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

type SpeechCtor = new () => SpeechRecognitionInstance;

function getSpeechCtor(): SpeechCtor | null {
  if (typeof window === "undefined") return null;
  const host = window as unknown as {
    SpeechRecognition?: SpeechCtor;
    webkitSpeechRecognition?: SpeechCtor;
  };
  return host.SpeechRecognition ?? host.webkitSpeechRecognition ?? null;
}

export function speechSupported(): boolean {
  return getSpeechCtor() !== null;
}

export function appendDictated(current: string, spoken: string): string {
  const clean = spoken.trim();
  if (!clean) return current;
  if (!current) return clean;
  return /\s$/.test(current) ? current + clean : `${current} ${clean}`;
}

function readSeen(): boolean {
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem(SEEN_KEY) === "1";
  } catch {
    return false;
  }
}

function markSeen() {
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(SEEN_KEY, "1");
  } catch {
    // Stay functional if storage is unavailable.
  }
}

const PROBLEMS: Record<string, string> = {
  "not-allowed": "Your browser blocked the microphone.",
  "no-speech": "No voice heard. Try again.",
  "audio-capture": "No microphone found. Plug one in and try again.",
  network: "Voice typing needs a connection. Check it and try again.",
  "service-not-allowed": "Your browser does not allow voice typing here. Type the message instead.",
  "language-not-supported": "Your browser can't take dictation in this language. Try the other one.",
};

export function dictateError(code: string): string {
  return code === "aborted" ? "" : (PROBLEMS[code] ?? "Listening stopped. Try again.");
}

/** A replaced listener still ends and fails later, so only the current one may change what is on screen. */
export function wire(
  recognition: SpeechRecognitionInstance,
  active: { current: SpeechRecognitionInstance | null },
  ui: { text: (words: string) => void; interim: (words: string) => void; error: (message: string) => void; ended: () => void },
) {
  recognition.onresult = (event) => {
    let draft = "";
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const res = event.results[i];
      const words = res?.[0]?.transcript ?? "";
      // Final words are kept even after Stop.
      if (res?.isFinal) ui.text(words);
      else draft += words;
    }
    if (active.current === recognition) ui.interim(draft.trim());
  };
  recognition.onerror = (event) => {
    if (active.current !== recognition) return;
    const message = dictateError(event.error);
    if (message) ui.error(message);
    ui.ended();
  };
  recognition.onend = () => {
    if (active.current !== recognition) return;
    active.current = null;
    ui.ended();
  };
}

export interface DictateProps {
  disabled?: boolean;
  onText: (spoken: string) => void;
  initialAsk?: boolean;
}

export function Dictate({ disabled, onText, initialAsk = false }: DictateProps) {
  const supported = speechSupported();
  const [lang, setLang] = useState<DictateLang>("en-IN");
  const [listening, setListening] = useState(false);
  const [askFirst, setAskFirst] = useState(initialAsk);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState("");
  const active = useRef<SpeechRecognitionInstance | null>(null);
  const onTextRef = useRef(onText);
  onTextRef.current = onText;

  useEffect(() => () => {
    active.current?.stop();
    active.current = null;
  }, []);

  if (!supported) return null;

  function stop() {
    active.current?.stop();
    active.current = null;
    setListening(false);
    setInterim("");
  }

  function start(targetLang: DictateLang) {
    const Ctor = getSpeechCtor();
    if (!Ctor) return;
    stop();
    setError("");
    setAskFirst(false);
    markSeen();

    const recognition = new Ctor();
    recognition.lang = targetLang;
    recognition.continuous = true;
    recognition.interimResults = true;
    wire(recognition, active, {
      text: (words) => onTextRef.current(words),
      interim: setInterim,
      error: setError,
      ended: () => { setListening(false); setInterim(""); },
    });

    active.current = recognition;
    setListening(true);
    try {
      recognition.start();
    } catch {
      active.current = null;
      setListening(false);
      setError("Could not start the microphone.");
    }
  }

  function toggle() {
    if (listening) return stop();
    if (!readSeen()) {
      setAskFirst(true);
      return;
    }
    start(lang);
  }

  function pickLang(next: DictateLang) {
    setLang(next);
    if (listening) start(next);
  }

  return (
    <span className="bi-dictate">
      <Button
        className={"txt bi-mic" + (listening ? " bi-live" : "")}
        disabled={disabled}
        aria-pressed={listening}
        onClick={toggle}
      >
        {listening ? "Stop dictating" : "Dictate"}
      </Button>
      <span className="bi-lang" role="group" aria-label="Dictation language">
        {DICTATE_LANGS.map((option) => (
          <button
            key={option.code}
            type="button"
            className={"bi-lang-btn" + (lang === option.code ? " bi-on" : "")}
            aria-pressed={lang === option.code}
            disabled={disabled}
            onClick={() => pickLang(option.code)}
          >
            {option.label}
          </button>
        ))}
      </span>
      {askFirst && (
        <div className="bi-notice" role="region" aria-label="Microphone notice">
          <p>{DICTATE_NOTICE}</p>
          <div className="bi-actions">
            <Button variant="primary" onClick={() => start(lang)}>
              Start speaking
            </Button>
            <Button className="txt" onClick={() => setAskFirst(false)}>
              Cancel
            </Button>
          </div>
        </div>
      )}
      {interim && (
        <span className="quiet bi-interim" aria-live="polite">
          {interim}
        </span>
      )}
      {error && (
        <span className="error bi-err" role="alert">
          {error}
        </span>
      )}
    </span>
  );
}
