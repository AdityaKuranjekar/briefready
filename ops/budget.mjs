// Bundle size budget for dist/. Run after `npm run build`.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { gzipSize, initialFiles, LIMITS, overBudget } from "./weight.mjs";

const html = readFileSync("dist/index.html");
const first = initialFiles(String(html)).reduce((sum, file) => sum + gzipSize(readFileSync(join("dist", file))), gzipSize(html));
const whole = readdirSync("dist", { recursive: true })
  .map((name) => join("dist", name))
  .filter((path) => statSync(path).isFile())
  .reduce((sum, path) => sum + statSync(path).size, 0);
const sizes = { "first load": first, "whole build": whole };

for (const [name, size] of Object.entries(sizes)) console.log(`${name}: ${size} bytes of ${LIMITS[name]}`);
const over = overBudget(sizes);
console.log(over.length ? `FAIL: ${over.join("; ")}` : "PASS");
process.exit(over.length ? 1 : 0);
