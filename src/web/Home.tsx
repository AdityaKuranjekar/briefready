import { useEffect, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { Button } from "./Buttons";
import { examples } from "./examples";
import { HomeSections } from "./HomeSections";
import { ReadingPaper } from "./Reading";
import { MESSAGE_LIMIT } from "./state";
import type { Item } from "../engine/types";
import hero from "./art/hero.webp";

export function Home({ message, error, pending, evidence, file, fileBusy, fileError, notice, dot, undo, onRead,
  onSkip, onChange, onExample, onEmptyFocus, onPaste, onFile, onRemoveFile }: {
  message: string; error: { text: string; attempt: number; retry?: boolean } | null;
  pending: boolean; evidence: Item["evidence"] | null; file: string; fileBusy: boolean;
  fileError: string; notice: string; dot: ReactNode; undo?: () => void;
  onRead: (event?: FormEvent<HTMLFormElement>) => void; onSkip: () => void;
  onChange: (value: string) => void; onExample: (value: string) => void;
  onEmptyFocus: () => void; onPaste: (value: string) => void;
  onFile: (file: File) => void; onRemoveFile: () => void;
}) {
  const [samples, setSamples] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const exampleButton = useRef<HTMLButtonElement>(null);
  const exampleOptions = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const tooLong = message.length > MESSAGE_LIMIT;
  function focusMessage() {
    field.current?.focus({ preventScroll: true });
    field.current?.scrollIntoView({ block: "center" });
  }
  function openExamples() {
    setSamples(true);
    exampleButton.current?.scrollIntoView({ block: "center" });
    exampleButton.current?.focus({ preventScroll: true });
  }
  useEffect(() => {
    function check() { setScrolled(scrollY > 4); }
    check();
    window.addEventListener("scroll", check, { passive: true });
    return () => window.removeEventListener("scroll", check);
  }, []);
  useEffect(() => {
    if (pending || fileBusy) setSamples(false);
  }, [pending, fileBusy]);
  useEffect(() => {
    if (!samples) return;
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !exampleOptions.current?.contains(event.target) &&
        !exampleButton.current?.contains(event.target)) setSamples(false);
    }
    window.addEventListener("pointerdown", dismiss);
    return () => window.removeEventListener("pointerdown", dismiss);
  }, [samples]);

  return <div className="home">
    <header className={"topbar" + (scrolled ? " scrolled" : "")}>
      <div className="wrap topbar-inner">
        <a className="wordmark" href="#home">BriefReady</a>
        <nav aria-label="Main">
          <a href="#how-it-works">How it works</a>
          <Button variant="choice" onClick={focusMessage}>Check a message</Button>
        </nav>
      </div>
    </header>
    <main id="home">
      <section className="hero" aria-labelledby="hero-title">
        <div className="wrap hero-inner">
          <div className="hero-copy">
            <h1 id="hero-title">Ask the right question before you quote.</h1>
            <p className="hero-sub">Paste your client's message. See what's clear, what's missing, and what to ask.</p>
            {(notice || undo) && <div className="draft-notice"><span role="status">{notice}</span>
              {undo && <Button id="undo" onClick={undo} disabled={pending || fileBusy}>Undo</Button>}
            </div>}
            <form onSubmit={onRead} className="message-form" onKeyDown={(event) => {
              if (samples && event.key === "Escape") {
                setSamples(false);
                exampleButton.current?.focus();
              }
            }}>
              <label htmlFor="message">Your client's message</label>
              <div className="message-paper sheet">
                <textarea id="message" ref={field} rows={4} value={message} readOnly={pending || fileBusy}
                  placeholder="Paste it here, exactly as they wrote it."
                  aria-invalid={Boolean(error || tooLong)} aria-describedby={error ? "message-error" : tooLong ? "message-count" : undefined}
                  className={pending ? "reading-field" : undefined}
                  onFocus={() => { if (!message.trim() && !error && !fileError) onEmptyFocus(); }}
                  onPaste={(event) => onPaste(event.clipboardData.getData("text"))}
                  onChange={(event) => onChange(event.target.value)} />
                {pending && <ReadingPaper source={message} evidence={evidence ?? []} />}
              </div>
              <div className="message-actions">
                <Button variant="primary" type="submit" disabled={pending || fileBusy} key={error?.attempt ?? "read"}
                  className={pending ? "reading-strip" : error ? "failed" : ""}>
                  {pending ? evidence === null ? "Looking for what they asked for…" : "Checking their words…" : "Check message"}
                </Button>
                {pending ? <Button onClick={onSkip}>Skip</Button> : <>
                  <Button ref={exampleButton} aria-expanded={samples} aria-controls="examples" disabled={fileBusy}
                    onClick={() => setSamples(!samples)}>Try an example<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="m3 6 5 5 5-5" fill="none" stroke="currentColor" strokeWidth="2" /></svg></Button>
                  {file ? <span className="file-chip"><span title={file}>{file}</span>
                    <Button aria-label="Remove file" disabled={fileBusy} onClick={onRemoveFile}>×</Button>
                  </span> : <Button disabled={fileBusy} onClick={() => picker.current?.click()}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="m20 11-8 8a6 6 0 0 1-8.5-8.5l8.4-8.4a4 4 0 0 1 5.7 5.7l-8.3 8.3a2 2 0 0 1-2.8-2.8L14 6"/></svg>{fileBusy ? "Opening file…" : "Add a file"}</Button>}
                </>}
              </div>
              <input type="file" ref={picker} hidden accept=".docx,.doc,.pdf,.txt" onChange={(event) => {
                const chosen = event.target.files?.[0];
                event.target.value = "";
                if (chosen) onFile(chosen);
              }} />
              <div id="examples" className="example-menu" ref={exampleOptions} hidden={!samples}>
                <ul>{examples.map(([label, source]) => <li key={label}><Button onClick={() => {
                  onExample(source);
                  setSamples(false);
                  focusMessage();
                }}>{label}</Button></li>)}</ul>
              </div>
              {error && <p id="message-error" className="error" role="alert">{error.text}</p>}
              {error?.retry && <Button onClick={() => onRead()}>Try again</Button>}
              {fileError && <div className="file-error"><p className="error" role="alert">{fileError}</p>
                <Button className="failed" onClick={() => picker.current?.click()}>Try again</Button>
              </div>}
              {message.length >= 5400 && <p id="message-count" className={tooLong ? "error" : "fine"}>
                {message.length.toLocaleString("en-US")} of 6,000 characters{tooLong && ". Shorten the message to continue."}
              </p>}
              {pending && <span className="sr-only" role="status">{evidence === null
                ? "Looking for what they asked for." : "Checking what their words support."}</span>}
            </form>
          </div>
          {dot}
          <div className="hero-photo"><img src={hero} alt="" width="1536" height="1024" fetchPriority="high" /></div>
        </div>
      </section>
      <HomeSections focusMessage={focusMessage} openExamples={openExamples} />
    </main>
  </div>;
}
