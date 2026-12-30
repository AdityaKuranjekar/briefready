import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { checkText, handleMcp } from "../../server/mcp";
import { SHOWN } from "./Extension";
import { Connections } from "./Connections";
import { APPS, TOOLS, setup, tryIt } from "./mcp";
import { ToolsPage } from "./ToolsPage";

const origin = "https://example.test";
const server = (body: unknown) => handleMcp(
  new Request(origin + "/mcp", { method: "POST", headers: { "Content-Type": "application/json", Origin: origin }, body: JSON.stringify(body) }),
  {},
  { visitorKey: () => "test", counter: { take: async () => true } } as never,
);
const toServer = ((_: unknown, init: RequestInit) => server(JSON.parse(String(init.body)))) as typeof fetch;
const answering = (body: string, status: number) => (async () => new Response(body, { status })) as typeof fetch;

afterEach(() => vi.unstubAllGlobals());

describe("tools page", () => {
  it("lists the tools the server really has", async () => {
    const reply = await (await server({ jsonrpc: "2.0", id: 1, method: "tools/list" })).json() as { result: { tools: { name: string }[] } };
    expect(TOOLS.map((tool) => tool.name)).toEqual(reply.result.tools.map((tool) => tool.name));
  });

  it("gets a real answer for the example", async () => {
    const found = await tryIt(toServer);
    expect(found.masked).not.toContain("98765");
    expect(found.questions.length).toBeGreaterThan(0);
  });

  it("shows an example panel that matches the checker", () => {
    vi.stubGlobal("location", { origin });
    const html = renderToStaticMarkup(createElement(ToolsPage, { onBack: () => {} })).replaceAll("&#x27;", "'");
    const found = checkText(SHOWN);
    const shown = html.slice(html.indexOf("tools-window"), html.indexOf("</figure>"));
    expect(shown.split("<dd>").length - 1).toBe(found.confirmed.length + found.unclear.length + found.missing.length);
    for (const point of [...found.confirmed, ...found.unclear, ...found.missing]) expect(html).toContain(`<dd>${point.title}</dd>`);
    expect(html).toContain(origin + "/mcp");
  });

  it("puts the address in every setup", () => {
    for (const app of APPS) expect(setup(app, origin + "/mcp").code).toContain(origin + "/mcp");
  });

  it("says why a call failed", async () => {
    await expect(tryIt(answering(JSON.stringify({ error: { message: "Too many requests. Try again later." } }), 429))).rejects.toThrow("Too many requests");
    await expect(tryIt(answering("<html>", 502))).rejects.toThrow("could not be read");
    await expect(tryIt((async () => { throw new TypeError(); }) as typeof fetch)).rejects.toThrow("Could not reach");
  });

  it("never submits the settings form from the cards", () => {
    vi.stubGlobal("location", { origin });
    const html = renderToStaticMarkup(createElement(Connections));
    expect(html.match(/<button/g)?.length).toBe(html.match(/<button type="button"/g)?.length);
    expect(html).toContain("#tools");
  });
});
