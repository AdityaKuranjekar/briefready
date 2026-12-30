import { AddToChrome } from "./AddToChrome";
import { CopyButton } from "./CopyButton";
import { mcpAddress } from "./mcp";
import "./tools.css";

/** Two small cards for the settings dialog. Its buttons never submit the settings form. */
export function Connections() {
  const address = mcpAddress();
  return <div className="tools-cards">
    <section aria-label="AI assistants">
      <h3>AI assistants (MCP)</h3>
      <code>{address}</code>
      <CopyButton text={address} label="Copy address" />
      <a href="#tools">How to set it up</a>
    </section>
    <section aria-label="Chrome extension">
      <h3>Chrome extension</h3>
      <p>Check a message without leaving the chat.</p>
      <AddToChrome href="#tools" />
    </section>
  </div>;
}
