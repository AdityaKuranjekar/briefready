import { useState } from "react";
import { hidden, privateMessage } from "./example";

const parts = (text: string, words: string[]) => {
  const cut: { text: string; on: boolean }[] = [];
  let rest = text;
  for (const word of words) {
    const at = rest.indexOf(word);
    if (at < 0) continue;
    cut.push({ text: rest.slice(0, at), on: false }, { text: word, on: true });
    rest = rest.slice(at + word.length);
  }
  return [...cut, { text: rest, on: false }];
};

export function Private() {
  const [ai, setAi] = useState(true);
  const list = hidden.entries.map((entry) => ai ? entry.placeholder : entry.value);
  return <section className="l-private" id="private" aria-labelledby="private-title"><div className="l-part">
    <div>
      <h2 id="private-title">Private details are hidden before the AI reads</h2>
      <p className="l-lead">Phone numbers, emails, UPI IDs, cards and passwords we find are swapped for labels first. If we miss one, you can hide it yourself.</p>
    </div>
    <div>
      <div className="l-switch" role="group" aria-label="Show">
        <button type="button" aria-pressed={!ai} onClick={() => setAi(false)}>What you paste</button>
        <button type="button" aria-pressed={ai} onClick={() => setAi(true)}>What the AI gets</button>
      </div>
      <p className="l-bubble">{parts(ai ? hidden.text : privateMessage, list).map((part, i) => part.on ? <span key={i} className={ai ? "l-cover" : "l-open"}>{part.text}</span> : part.text)}</p>
    </div>
  </div></section>;
}

export function Reach() {
  return <section className="l-part l-reach" aria-labelledby="reach">
    <div className="l-window" aria-hidden="true">
      <div className="l-chat"><i /><i /><p>Can you make a logo? Something bold. Need it soon.</p><i /></div>
      <div className="l-panel"><b>BriefReady</b><span data-label="confirmed">Logo</span><span data-label="unclear">“bold”</span><span data-label="unclear">“soon”</span><u>Copy questions</u></div>
    </div>
    <div>
      <h2 id="reach">Check it where they wrote it</h2>
      <p className="l-lead">The Chrome extension opens beside your chat or inbox. Select the message, right-click, and the questions are ready. Pin the agreed brief, and check later messages against it.</p>
      <p>Working with an AI assistant? It can use BriefReady too, through MCP, a standard way for assistants to use tools.</p>
    </div>
  </section>;
}
