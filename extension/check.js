// The same masking and rules the MCP server uses. ops/build-extension.mjs bundles this for the panel.
import { compareMessage } from "../src/loop/compare";
import { changeNote } from "../src/loop/drift";
import { mask } from "../src/privacy/mask";
import { visibleText } from "../src/privacy/readable";

export { changeNote };
/** The address of a tab is kept in the browser history, so private details never go in it. */
export const linkText = (text) => mask(visibleText(text)).text.slice(0, 6_000);
export { checkText as check } from "../src/server/mcp";

// Only what the owner confirmed is pinned. Each point keeps its first quote.
export function pinnedFrom(found) {
  return found.confirmed.map(({ title, quotes }, index) => ({
    id: `p${index + 1}`,
    title,
    status: "confirmed",
    quote: quotes[0],
  }));
}

// The new message is masked before it is compared, as the check itself does.
export function compare(agreed, message) {
  return compareMessage(agreed, mask(visibleText(message)).text);
}
