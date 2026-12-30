import { useEffect, useState } from "react";
import { Button } from "../Buttons";
import { Tabs } from "../Tabs";
import { Wordmark } from "../Wordmark";
import { CopyButton } from "./CopyButton";
import { APPS, EXAMPLE, TOOLS, mcpAddress, setup, tryIt } from "./mcp";
import type { App, Found } from "./mcp";
import "../home/world.css";
import "./tools.css";

function Answer({ found }: { found: Found }) {
  const groups = [["Confirmed", found.confirmed], ["Unclear", found.unclear], ["Missing", found.missing]] as const;
  return <div className="tools-answer">
    <h4>The message after masking</h4>
    <p>{found.masked}</p>
    {groups.map(([name, points]) => <div key={name}>
      <h4>{name} ({points.length})</h4>
      <ul>{points.map((point) => <li key={point.title}>{point.title}{point.quotes.map((quote) => <q key={quote}>{quote}</q>)}</li>)}</ul>
    </div>)}
    <h4>Questions to ask</h4>
    <ol>{found.questions.map((question) => <li key={question}>{question}</li>)}</ol>
  </div>;
}

function TryIt() {
  const [state, setState] = useState<{ busy?: boolean; error?: string; found?: Found }>({});
  async function run() {
    setState({ busy: true });
    try {
      setState({ found: await tryIt() });
    } catch (cause) {
      setState({ error: (cause as Error).message });
    }
  }
  return <section className="tools-try" aria-labelledby="tools-try-title">
    <h3 id="tools-try-title">Try it</h3>
    <p>This sends a made up example message to <code>/mcp</code> and shows the real answer.</p>
    <blockquote>{EXAMPLE}</blockquote>
    <Button variant="primary" disabled={state.busy} onClick={() => void run()}>{state.busy ? "Asking" : "Try it"}</Button>
    <p role="status" className="sr-only">{state.busy ? "Waiting for the answer." : state.found ? "The answer is below." : ""}</p>
    {state.error && <p role="alert" className="error">{state.error}</p>}
    {state.found && <Answer found={state.found} />}
  </section>;
}

export function ToolsPage({ onBack }: { onBack: () => void }) {
  const [app, setApp] = useState<App>("claude-code");
  const address = mcpAddress();
  const shown = setup(app, address);
  useEffect(() => { window.scrollTo(0, 0); }, []);
  return <main className="tools">
    <div className="tools-inner">
      <header className="tools-top">
        <Wordmark />
        <Button className="txt" onClick={onBack}>Back to app</Button>
      </header>
      <h1>Use BriefReady where you already work</h1>

      <section className="tools-part" aria-labelledby="tools-mcp">
        <h2 id="tools-mcp">AI assistants (MCP)</h2>
        <p>Add this address to your AI assistant. No key is needed.</p>
        <div className="tools-address">
          <code>{address}</code>
          <CopyButton text={address} label="Copy address" />
        </div>
        <Tabs id="tools-app" label="Your app" values={APPS} value={app} onChange={setApp} name={(value) => setup(value, address).name} />
        <div id="tools-app-panel" role="tabpanel" aria-labelledby={"tools-app-tab-" + app} className="tools-setup">
          <p>{shown.steps}</p>
          <pre tabIndex={0}><code>{shown.code}</code></pre>
          <CopyButton key={app} text={shown.code} label="Copy" />
        </div>
        <h3>The tools it gets</h3>
        <dl>{TOOLS.map((tool) => <div key={tool.name}><dt><code>{tool.name}</code></dt><dd>{tool.does}</dd></div>)}</dl>
        <p className="tools-note">No AI is called: fixed rules do the reading. Your text is sent to our server and masked there before it is read. Nothing from it is stored or logged. Your own AI assistant sees what you type into it, before our masking. Tool calls are limited to 10 a minute, 50 an hour and 100 a day for each network.</p>
        <TryIt />
      </section>

      <section className="tools-part" aria-labelledby="tools-extension">
        <h2 id="tools-extension">Chrome extension</h2>
        <ol className="tools-steps">
          <li>Select a client's message on WhatsApp Web, Gmail, Slack or another page.</li>
          <li>Right-click and pick "Check with BriefReady", or press Alt+Shift+B.</li>
          <li>Read what is confirmed, unclear and missing in the side panel, and copy the questions.</li>
        </ol>
        <figure className="tools-panel">
          <figcaption>Example</figcaption>
          <p className="tools-panel-name">BriefReady</p>
          <p>2 confirmed, 2 unclear, 1 missing</p>
          <p>Private details masked: 1</p>
          <p><b>Confirmed (2)</b></p>
          <ul><li>Logo<q>logo</q></li><li>Budget is 5000 rupees<q>budget is 5000 rupees</q></li></ul>
          <p><b>Unclear (2)</b></p>
          <ul><li>Soon<q>soon</q></li><li>Modern<q>modern</q></li></ul>
          <p><b>Missing (1)</b></p>
          <ul><li>Approval</li></ul>
          <p><b>Questions to ask</b></p>
          <ol><li>Where will you use the logo: only on screens, or in print and on a signboard too?</li></ol>
        </figure>
        <p>The extension checks the message on your device and makes no network calls. It reads a page only when you ask. "Open full brief" opens our website with the text after <code>#</code>, with private details masked. That part is not sent to the server, but it can stay in your browser history.</p>
        <p>It is not in the Chrome store yet. You add it by hand.</p>
        <a className="tools-download" href="/briefready-extension.zip" download>Download the extension (zip)</a>
        <ol className="tools-load">
          <li>Unzip the file into a folder you will keep.</li>
          <li>Open <code>chrome://extensions</code> in Chrome 116 or newer.</li>
          <li>Turn on Developer mode.</li>
          <li>Press "Load unpacked" and pick the unzipped folder.</li>
        </ol>
      </section>
    </div>
  </main>;
}
