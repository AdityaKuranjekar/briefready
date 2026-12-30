// Looks for keys in the files git would commit and in past commits. Never prints a value, never opens .env files.
import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";

const PATTERNS = {
  "Google API key": /AIza[0-9A-Za-z_-]{35}|\bAQ\.[0-9A-Za-z_-]{40,}/,
  "Anthropic or OpenAI key": /\bsk-(?=[A-Za-z0-9_-]*[0-9])(?:ant-|proj-)?[0-9A-Za-z_-]{32,}/,
  "GitHub token": /\bgh[pousr]_[0-9A-Za-z]{36}|\bgithub_pat_[0-9A-Za-z_]{50,}/,
  // AWS publishes its sample ids ending in EXAMPLE; they open nothing.
  "AWS key id": /\bAKIA(?![0-9A-Z]{9}EXAMPLE)[0-9A-Z]{16}\b/,
  "private key": /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  "assigned secret": /\b[A-Z0-9_]*(?:API_KEY|SECRET|TOKEN|PASSWORD)\b["']?\s*[:=]\s*["'][0-9A-Za-z+/_-]{24,}["']/i,
};
const secretFile = /(^|\/)(\.env(\..*)?|\.dev\.vars.*)$/;
const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
// A made-up key from an old test. It is in the history, which we never rewrite, and it opens nothing.
const MADE_UP = ["AIzaSy" + "SuperSecretKey987654321"];
const found = [];
const scan = (text, where) => {
  for (const value of MADE_UP) text = text.replaceAll(value, "");
  for (const [name, pattern] of Object.entries(PATTERNS)) if (pattern.test(text)) found.push(`${name} in ${where}`);
};

const files = git("ls-files", "-z", "--cached", "--others", "--exclude-standard").split("\0").filter(Boolean);
for (const file of files) {
  if (secretFile.test(file) && !file.endsWith(".env.example")) { found.push(`secrets file not ignored: ${file}`); continue; }
  let size;
  try { size = statSync(file).size; } catch { continue; }
  if (size <= 2_000_000) scan(readFileSync(file, "utf8"), file);
}

for (const name of new Set(git("log", "--all", "--name-only", "--format=").split("\n"))) {
  if (secretFile.test(name) && !name.endsWith(".env.example")) found.push(`secrets file in history: ${name}`);
}
let commit = "";
let commits = 0;
for (const line of git("log", "--all", "-p", "--format=commit:%h", "--", ".", ":(exclude,glob)**/.env*", ":(exclude,glob)**/.dev.vars*").split("\n")) {
  if (line.startsWith("commit:")) { commit = line.slice(7); commits++; }
  else if (line.startsWith("+")) scan(line, `commit ${commit}`);
}

for (const finding of new Set(found)) console.log(`FOUND ${finding}`);
console.log(`${found.length ? "FAIL" : "PASS"}: scanned ${files.length} files and ${commits} commits.`);
process.exit(found.length ? 1 : 0);
