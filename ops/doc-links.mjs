// Checks that every relative link and file path in README.md and docs/*.md exists.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const EXTERNAL = /^(?:https?:|mailto:|tel:|data:|chrome:|javascript:)/i;
const BUILD_OUTPUTS = new Set(["dist", "extension/dist"]);
const ROOT_FILES = new Set(["package.json", "package-lock.json", "wrangler.jsonc", "biome.json", "tsconfig.json", "vite.config.ts", "README.md", "LICENSE"]);
const REPO_ROOT_DIRS = new Set(["src", "docs", "ops", "bench", "e2e", "extension", "infra", "public", ".github"]);

function stripCodeFences(markdown) {
  return markdown.replace(/^```[\s\S]*?^```/gm, "");
}

function cleanTarget(raw) {
  let target = raw.trim();
  if (target.startsWith("<") && target.endsWith(">")) target = target.slice(1, -1).trim();
  const space = target.indexOf(" ");
  if (space !== -1) target = target.slice(0, space);
  return target.split("#")[0].split("?")[0];
}

export function extractDocRefs(markdown) {
  const text = stripCodeFences(markdown);
  const links = [];
  const paths = [];

  // Markdown links and images: [label](target) and ![alt](target)
  const linkRe = /!?\[[^\]]*\]\(([^)]+)\)/g;
  for (const match of text.matchAll(linkRe)) {
    const target = cleanTarget(match[1]);
    if (!target || EXTERNAL.test(target)) continue;
    links.push(target);
  }

  // Inline code file paths: `path/to/file` or known root files
  const codeRe = /`([^`\r\n]+)`/g;
  for (const match of text.matchAll(codeRe)) {
    const token = match[1].trim();
    if (!token || /\s/.test(token) || EXTERNAL.test(token)) continue;
    if (token.startsWith("/") || token.startsWith("#") || token.startsWith("$") || token.startsWith("-")) continue;
    if (/[*<>|?:]/.test(token)) continue;

    const normalized = token.replace(/\/+$/, "");
    if (BUILD_OUTPUTS.has(normalized)) continue;

    if (ROOT_FILES.has(normalized)) {
      paths.push(token);
      continue;
    }
    if (token.includes("/")) {
      const first = normalized.split("/")[0];
      if (first === "." || first === ".." || REPO_ROOT_DIRS.has(first)) {
        paths.push(token);
      }
    }
  }

  return { links, paths };
}

export function docLinkProblems(rootDir = process.cwd()) {
  const files = [];
  const readme = join(rootDir, "README.md");
  if (existsSync(readme)) files.push(readme);

  const docsDir = join(rootDir, "docs");
  if (existsSync(docsDir)) {
    for (const entry of readdirSync(docsDir, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.endsWith(".md")) {
        files.push(join(docsDir, entry.name));
      }
    }
  }

  if (!files.length) return ["no README.md or docs/*.md files found"];

  const problems = [];
  for (const file of files) {
    const relDoc = relative(rootDir, file).replaceAll("\\", "/");
    const docDir = dirname(file);
    const { links, paths } = extractDocRefs(readFileSync(file, "utf8"));

    for (const target of links) {
      const resolved = resolve(docDir, target);
      if (!existsSync(resolved)) {
        problems.push(`${relDoc}: missing link target ${target}`);
      }
    }
    for (const target of paths) {
      const fromRoot = resolve(rootDir, target);
      const fromDoc = resolve(docDir, target);
      if (!existsSync(fromRoot) && !existsSync(fromDoc)) {
        problems.push(`${relDoc}: missing file path ${target}`);
      }
    }
  }
  return problems;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const rootDir = process.argv[2] ? resolve(process.argv[2]) : process.cwd();
  const problems = docLinkProblems(rootDir);
  for (const problem of problems) console.log(problem);
  console.log(`${problems.length ? "FAIL" : "PASS"}: checked docs in ${rootDir}.`);
  process.exit(problems.length ? 1 : 0);
}
