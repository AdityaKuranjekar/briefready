// Takes pictures of the built site: node ops/shots.mjs <folder> [path]
import { createServer } from "node:http";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { startChrome } from "../e2e/chrome.mjs";
import { setTimeout as delay } from "node:timers/promises";

const [folder, path = "/"] = process.argv.slice(2);
const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const server = createServer(async (request, response) => {
  const name = new URL(request.url, "http://x").pathname;
  try {
    const body = await readFile(join("dist", name === "/" ? "index.html" : name));
    response.writeHead(200, { "Content-Type": types[extname(name)] ?? (name === "/" ? "text/html" : "application/octet-stream") }).end(body);
  } catch { response.writeHead(404).end(); }
}).listen(0, "127.0.0.1");
await new Promise((resolve) => server.once("listening", resolve));
await mkdir(folder, { recursive: true });
const chrome = await startChrome();
try {
  for (const [name, width, height] of [["desk", 1440, 800], ["phone", 390, 844]]) {
    const { targetId } = await chrome.send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await chrome.send("Target.attachToTarget", { targetId, flatten: true });
    const say = (method, params) => chrome.send(method, params, sessionId);
    await say("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    await say("Page.navigate", { url: `http://127.0.0.1:${server.address().port}${path}` });
    await delay(2200);
    const read = async (expression) => (await say("Runtime.evaluate", { expression, returnByValue: true })).result.value;
    console.log(name, "sideways overflow:", await read("document.documentElement.scrollWidth - innerWidth"), "page height:", await read("document.documentElement.scrollHeight"));
    const total = await read("document.documentElement.scrollHeight");
    for (let y = 0, i = 0; y < total && i < 14; y += height - 60, i++) {
      await read(`scrollTo({ top: ${y}, behavior: "instant" })`);
      await delay(260);
      const { data } = await say("Page.captureScreenshot", { format: "png" });
      await writeFile(join(folder, `${name}-${String(i).padStart(2, "0")}.png`), Buffer.from(data, "base64"));
    }
  }
} finally {
  await chrome.close();
  server.close();
}
