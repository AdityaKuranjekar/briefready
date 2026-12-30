import { useEffect, useState } from "react";
import { Button } from "../Buttons";
import { hero as copy } from "../copy";
import { trades, type Trade } from "../trades";
import { Hidden } from "../hidden/Hidden";
import { loadExtra, saveExtra, WORDS_CHANGED } from "../hidden/store";
import { AddToChrome } from "../tools/AddToChrome";
import { Side } from "./Side";
import { PasteBox, type PasteProps } from "./PasteBox";
import { Scene } from "./Scene";

/** The paste box, and beside it one message turning into a brief. */
export function Start({ trade, own, dropping, onTrade, ...paste }: PasteProps & { trade: Trade; own: boolean; dropping: boolean; onTrade: (trade: Trade) => void }) {
  const [extra, setExtra] = useState(loadExtra);
  useEffect(() => {
    const read = () => setExtra(loadExtra());
    addEventListener(WORDS_CHANGED, read);
    return () => removeEventListener(WORDS_CHANGED, read);
  }, []);
  return <Scene index={0} stop={0} name="start" label={copy.title}
    links={<nav aria-label="Page"><button type="button" className="h-link" onClick={paste.onGuide}>Show me how</button><a className="h-link" href="#tools">Connect</a><button type="button" className="h-link" onClick={paste.onSettings}>Settings</button><AddToChrome href="#tools" /></nav>}>
    <div className="h-first-page">
      <h1>{copy.title}</h1>
      <p className="h-get">{copy.get}</p>
      <PasteBox {...paste} dropping={dropping} />
      {own && <Hidden message={paste.message} extra={extra} onExtra={(words) => { saveExtra(words); setExtra(words); }} />}
      {/* Hidden once the box holds their own message, so an example can never replace it. */}
      {!own && <div className="h-chips" role="group" aria-label={copy.examples}>
        <span aria-hidden="true">{copy.tryOne}</span>
        {(Object.keys(trades) as Trade[]).map((name) => <Button key={name} className="h-chip" disabled={paste.fileBusy}
          aria-pressed={paste.message === trades[name].message}
          onClick={() => { onTrade(name); paste.onExample(trades[name].message); }}>{name}</Button>)}
      </div>}
    </div>
    <Side trade={trade} />
  </Scene>;
}
