// Licence and source check over package-lock.json. Needs no install and no network.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const SHIPPED = ["MIT", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "ISC", "0BSD", "OFL-1.1", "CC0-1.0"];
// Build and test tools only. None of their code reaches the browser or the Worker.
const TOOLS = [...SHIPPED, "MPL-2.0", "LGPL-3.0-or-later"];

export function licenceProblems(lock) {
  return Object.entries(lock.packages)
    .filter(([path, entry]) => path && !entry.link)
    .flatMap(([path, entry]) => {
      const name = path.split("node_modules/").pop();
      const allowed = entry.dev ? TOOLS : SHIPPED;
      const parts = String(entry.license ?? "")
        .replace(/[()]/g, "")
        .split(/ (?:AND|OR) /);
      const either = String(entry.license).includes(" OR ");
      const licensed = either ? parts.some((part) => allowed.includes(part)) : parts.every((part) => allowed.includes(part));
      return [
        ...(licensed ? [] : [`${name}: licence ${entry.license ?? "missing"} is not allowed`]),
        ...(entry.resolved?.startsWith("https://registry.npmjs.org/") ? [] : [`${name}: not from the npm registry`]),
        ...(entry.integrity ? [] : [`${name}: no checksum`]),
      ];
    });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
  const problems = licenceProblems(lock);
  for (const problem of problems) console.log(problem);
  console.log(`${problems.length ? "FAIL" : "PASS"}: checked ${Object.keys(lock.packages).length - 1} packages.`);
  process.exit(problems.length ? 1 : 0);
}
