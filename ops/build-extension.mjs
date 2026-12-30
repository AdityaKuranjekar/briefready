// Builds the Chrome extension into extension/dist, ready for "Load unpacked".
import { copyFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const from = fileURLToPath(new URL("../extension/", import.meta.url));
const to = from + "dist/";

await build({
  configFile: false,
  publicDir: false,
  logLevel: "warn",
  build: {
    outDir: to,
    emptyOutDir: true,
    minify: false,
    lib: { entry: from + "check.js", formats: ["es"], fileName: () => "engine.js" },
  },
});

const pages = (await readdir(from)).filter((name) => /\.(?:json|html|css)$/.test(name) || ["background.js", "panel.js"].includes(name));
await Promise.all(pages.map((name) => copyFile(from + name, to + name)));
console.log("Extension built in extension/dist");
