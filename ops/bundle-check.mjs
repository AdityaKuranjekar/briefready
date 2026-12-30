// Checks built dist/ for leaked server key names, source maps and localhost addresses.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";

const SERVER_KEYS = [
  "GEMINI_API_KEY",
  "ADAPTION_API_KEY",
  "RESEND_API_KEY",
  "CLOUDFLARE_API_TOKEN",
  "AWS_SECRET_ACCESS_KEY",
  "AWS_ACCESS_KEY_ID",
  "OPENAI_API_KEY",
  "ANTHROPIC_API_KEY",
  "MAIL_FROM",
  "AI_DAILY_BUDGET_USD",
];

const KEY_PATTERN = new RegExp(`\\b(?:${SERVER_KEYS.join("|")})\\b`);
const SOURCEMAP_COMMENT = /\/\/[#@]\s*sourceMappingURL=|\/\*[#@]\s*sourceMappingURL=/;
const LOCALHOST_ADDRESS =
  /(?:https?|wss?):\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?::\d+)?\b|(?<![A-Za-z0-9_.-])\/\/localhost(?::\d+)?\b|\blocalhost:\d+\b/i;
const TEXT_FILE = /\.(?:html|js|mjs|cjs|css|json|svg|txt|xml|webmanifest)$/i;

export function checkBundleContent(filePath, text) {
  const problems = [];
  const keyMatch = text.match(KEY_PATTERN);
  if (keyMatch) problems.push(`server key name ${keyMatch[0]} in ${filePath}`);
  if (SOURCEMAP_COMMENT.test(text)) problems.push(`source map reference in ${filePath}`);
  const hostMatch = text.match(LOCALHOST_ADDRESS);
  if (hostMatch) problems.push(`localhost address (${hostMatch[0]}) in ${filePath}`);
  return problems;
}

export function bundleProblems(dir = "dist") {
  if (!existsSync(dir)) return [`${dir} does not exist; run npm run build first`];
  const files = readdirSync(dir, { recursive: true })
    .map((name) => join(dir, String(name)))
    .filter((file) => statSync(file).isFile());
  if (!files.length) return [`${dir} is empty`];

  const problems = [];
  for (const file of files) {
    const rel = relative(dir, file).replaceAll("\\", "/");
    if (rel.endsWith(".map")) {
      problems.push(`source map file in ${rel}`);
      continue;
    }
    if (TEXT_FILE.test(rel)) {
      problems.push(...checkBundleContent(rel, readFileSync(file, "utf8")));
    }
  }
  return problems;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const dir = process.argv[2] ?? "dist";
  const problems = bundleProblems(dir);
  for (const problem of problems) console.log(problem);
  console.log(`${problems.length ? "FAIL" : "PASS"}: checked bundle in ${dir}.`);
  process.exit(problems.length ? 1 : 0);
}
