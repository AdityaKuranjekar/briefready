import { useEffect, useRef, useState } from "react";
import { AddToChrome } from "./AddToChrome";
import { CopyButton } from "./CopyButton";

/** The picture shows what the checker really says about this message. A test holds it to that. */
export const SHOWN = "Hi, we need a modern logo soon. Our budget is 5000 rupees.";
const PAGE = "chrome://extensions";

/** What the extension does, shown as it looks, and how to add it. */
export function Extension() {
  const [started, setStarted] = useState(false);
  const steps = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (started) steps.current?.focus(); }, [started]);

  return <section className="tools-part tools-ext" aria-labelledby="tools-extension">
    <div className="tools-pitch">
      <h2 id="tools-extension">Check a message without leaving the chat</h2>
      <p>Select what your client wrote, right-click, and the brief opens beside it. It works on WhatsApp Web, Gmail, Slack and other pages.</p>
      <div className="tools-get">
        <AddToChrome href="/briefready-extension.zip" download onClick={() => setStarted(true)} />
        <span>Free. Takes about a minute.</span>
      </div>
      <p className="tools-phone">Chrome on a phone cannot add extensions. Open this page on a computer.</p>
      <p className="tools-note">It is not in the Chrome store yet, so the button gives you a file and Chrome needs the four steps below.</p>
    </div>

    <figure className="tools-scene">
      <figcaption>Example</figcaption>
      <div className="tools-window">
        <div className="tools-chat">
          <p className="tools-who">Client chat</p>
          <p className="tools-bubble"><mark>{SHOWN}</mark></p>
          <p className="tools-menu">Check with BriefReady</p>
        </div>
        <div className="tools-side">
          <p className="tools-who">BriefReady</p>
          <dl>
            <div><dt>Confirmed</dt><dd>Logo</dd><dd>Budget is 5000 rupees</dd></div>
            <div><dt>Unclear</dt><dd>Soon</dd><dd>Modern</dd></div>
            <div><dt>Missing</dt><dd>Approval</dd></div>
          </dl>
        </div>
      </div>
    </figure>

    <div className="tools-add">
      <h3 ref={steps} tabIndex={-1}>{started ? "The file is downloading. Now four steps." : "How to add it"}</h3>
      <ol>
        <li><b>Unzip the file</b> into a folder you will keep.</li>
        <li><b>Open this page in Chrome</b><span className="tools-copy"><code>{PAGE}</code><CopyButton text={PAGE} label="Copy" /></span></li>
        <li><b>Turn on Developer mode</b>, at the top right of that page.</li>
        <li><b>Press “Load unpacked”</b> and pick the folder. Then try Alt+Shift+B on any message.</li>
      </ol>
      <p className="tools-note">It needs Chrome 116 or newer. The extension checks the message on your device and makes no network calls. It reads a page only when you ask. “Open full brief” opens this website with private details masked. That text is not sent to the server, but it can stay in your browser history.</p>
    </div>
  </section>;
}
