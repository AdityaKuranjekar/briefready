import { useState } from "react";
import type { DragEvent } from "react";
import { Button } from "./Buttons";
import { close, hero as copy } from "./copy";
import { Hidden } from "./hidden/Hidden";
import { loadExtra, saveExtra } from "./hidden/store";
import { PasteBox, type PasteProps } from "./home/PasteBox";
import { FourWays } from "./landing/FourWays";
import { Private, Reach } from "./landing/Later";
import { LoopDemo } from "./landing/LoopDemo";
import { Proof } from "./landing/Proof";
import { Watch } from "./landing/Watch";
import { trades, type Trade } from "./trades";
import "./home/world.css";
import "./home/home.css";
import "./landing/landing.css";

const names = Object.keys(trades) as Trade[];
const files = (event: DragEvent) => event.dataTransfer.types.includes("Files");
const toBox = () => {
  scrollTo({ top: 0 });
  document.getElementById("message")?.focus({ preventScroll: true });
};

export function Home(props: PasteProps) {
  const [dropping, setDropping] = useState(false);
  const [extra, setExtra] = useState(loadExtra);
  const own = Boolean(props.message.trim()) && !names.some((name) => trades[name].message === props.message);
  // A file dropped anywhere on the page is read, instead of the browser leaving the page to open it.
  const over = (event: DragEvent) => {
    if (!files(event)) return;
    event.preventDefault();
    setDropping(true);
  };
  const drop = (event: DragEvent) => {
    if (!files(event)) return;
    event.preventDefault();
    setDropping(false);
    const file = event.dataTransfer.files[0];
    if (!file || props.fileBusy) return;
    scrollTo({ top: 0 });
    props.onFile(file);
  };
  return <main id="home" className="home land" data-drop={dropping || undefined} onDragOver={over} onDrop={drop}
    onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropping(false); }}>
    <header className="l-top"><span className="wordmark">{copy.brand}</span>
      <nav aria-label="Page"><a href="#how">How it works</a><a href="#loop">Client link</a><a href="#private">Privacy</a><a href="#trust">Accuracy</a><button type="button" onClick={props.onSettings}>Settings</button></nav>
    </header>
    <section className="l-hero" aria-label={copy.title}>
      <div className="h-first-page">
        <h1>{copy.title}</h1>
        <p className="h-get">{copy.get}</p>
        <PasteBox {...props} dropping={dropping} />
        <Hidden message={props.message} extra={extra} onExtra={(words) => { saveExtra(words); setExtra(words); }} />
        {/* Hidden once the box holds their own message, so an example can never replace it. */}
        {!own && <div className="h-chips" role="group" aria-label={copy.examples}>
          <span aria-hidden="true">{copy.tryOne}</span>
          {names.map((name) => <Button key={name} className="h-chip" disabled={props.fileBusy} aria-pressed={props.message === trades[name].message}
            onClick={() => props.onExample(trades[name].message)}>{name}</Button>)}
        </div>}
      </div>
      <Proof />
    </section>
    <FourWays />
    <Watch />
    <LoopDemo />
    <Private />
    <Reach />
    <section className="l-part l-end" aria-labelledby="end">
      <h2 id="end">{close.title}</h2>
      <button type="button" className="l-start" onClick={toBox}>{copy.paste}</button>
    </section>
    <footer>
      <span className="wordmark">{copy.brand}</span>
      <a href="#trust">Accuracy</a>
      <details id="privacy"><summary>{close.privacy}</summary><div>{close.privacyText.map((line) => <p key={line}>{line}</p>)}</div></details>
    </footer>
  </main>;
}
