/** What the page says about the MCP server, and the one call "Try it" makes. */
export const EXAMPLE =
  "Hi, I need a logo for my bakery. My budget is 5000 rupees and I want it soon. Make it modern. Call me on 98765 43210.";

export const TOOLS = [
  { name: "check_request", does: "Reads a client's message and says what is confirmed, unclear and missing, with their words and the questions to ask. Private details are masked first." },
  { name: "mask_private_data", does: "Replaces emails, phone numbers, IDs, bank details, addresses and names with placeholders." },
  { name: "check_change", does: "Compares agreed points with a new message and says what was added, changed, removed or left unclear." },
];

export const mcpAddress = () => location.origin + "/mcp";

export type App = "claude-code" | "claude-desktop" | "cursor" | "vs-code";
export const APPS: readonly App[] = ["claude-code", "claude-desktop", "cursor", "vs-code"];

export function setup(app: App, address: string): { name: string; steps: string; code: string } {
  switch (app) {
    case "claude-code":
      return { name: "Claude Code", steps: "Run this in your terminal.", code: `claude mcp add --transport http briefready ${address}` };
    case "claude-desktop":
      return { name: "Claude Desktop", steps: "Open Settings, then Connectors, add a custom connector and paste this address. Menus can change, so check your app's own docs.", code: address };
    case "cursor":
      return { name: "Cursor", steps: "Add this to the file .cursor/mcp.json in your home folder or your project.", code: JSON.stringify({ mcpServers: { briefready: { url: address } } }, null, 2) };
    case "vs-code":
      return { name: "VS Code", steps: "Add this to the file .vscode/mcp.json in your project.", code: JSON.stringify({ servers: { briefready: { type: "http", url: address } } }, null, 2) };
  }
}

type Point = { title: string; quotes: string[] };
export type Found = { masked: string; confirmed: Point[]; unclear: Point[]; missing: Point[]; questions: string[] };

const unreadable = "The answer could not be read. Try again.";

/** Calls /mcp on this site. It throws an Error whose message can be shown as it is. */
export async function tryIt(send: typeof fetch = fetch): Promise<Found> {
  let response: Response;
  try {
    response = await send("/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "check_request", arguments: { text: EXAMPLE } } }),
    });
  } catch {
    throw new Error("Could not reach the server. Check your connection and try again.");
  }
  const body = await response.json().catch(() => null) as { result?: { structuredContent?: Found; isError?: boolean }; error?: { message?: string } } | null;
  if (body?.error?.message) throw new Error(body.error.message);
  const found = body?.result?.structuredContent;
  if (!response.ok || body?.result?.isError || !found || ![found.confirmed, found.unclear, found.missing, found.questions].every(Array.isArray)) {
    throw new Error(unreadable);
  }
  return found;
}
