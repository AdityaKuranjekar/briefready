// Checks the Chrome extension manifest permissions against code usage and verifies all named files exist after build.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const PERMISSION_PATTERNS = {
  activeTab: /\bchrome\.scripting\.executeScript\b|\bchrome\.tabs\.captureVisibleTab\b/,
  scripting: /\bchrome\.scripting\b/,
  contextMenus: /\bchrome\.contextMenus\b/,
  sidePanel: /\bchrome\.sidePanel\b/,
  storage: /\bchrome\.storage\b/,
  alarms: /\bchrome\.alarms\b/,
  bookmarks: /\bchrome\.bookmarks\b/,
  cookies: /\bchrome\.cookies\b/,
  downloads: /\bchrome\.downloads\b/,
  history: /\bchrome\.history\b/,
  notifications: /\bchrome\.notifications\b/,
  tabs: /\bchrome\.tabs\.(?:query|get|update|sendMessage|executeScript|insertCSS|remove)\b/,
  webNavigation: /\bchrome\.webNavigation\b/,
  webRequest: /\bchrome\.webRequest\b/,
  clipboardRead: /\bnavigator\.clipboard\.read(?:Text)?\b/,
  clipboardWrite: /\bnavigator\.clipboard\.write(?:Text)?\b/,
};

export function manifestFiles(manifest) {
  const files = new Set();
  const add = (value) => {
    if (typeof value === "string" && value.trim() && !value.includes("*")) files.add(value.trim());
  };
  const addIcons = (icons) => {
    if (typeof icons === "string") add(icons);
    else if (icons && typeof icons === "object") {
      for (const value of Object.values(icons)) add(value);
    }
  };

  add(manifest.background?.service_worker);
  if (Array.isArray(manifest.background?.scripts)) {
    for (const script of manifest.background.scripts) add(script);
  }
  add(manifest.side_panel?.default_path);
  add(manifest.action?.default_popup);
  addIcons(manifest.action?.default_icon);
  addIcons(manifest.icons);
  add(manifest.options_page);
  add(manifest.options_ui?.page);
  add(manifest.devtools_page);

  if (Array.isArray(manifest.content_scripts)) {
    for (const entry of manifest.content_scripts) {
      for (const js of entry.js ?? []) add(js);
      for (const css of entry.css ?? []) add(css);
    }
  }
  if (Array.isArray(manifest.web_accessible_resources)) {
    for (const entry of manifest.web_accessible_resources) {
      for (const resource of entry.resources ?? []) add(resource);
    }
  }
  if (manifest.chrome_url_overrides && typeof manifest.chrome_url_overrides === "object") {
    for (const page of Object.values(manifest.chrome_url_overrides)) add(page);
  }
  return [...files];
}

function htmlAssets(html) {
  const assets = [];
  for (const match of html.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)=["']([^"']+)["']/gi)) {
    const ref = match[1].trim();
    if (!ref || /^(?:https?:|data:|chrome:)/i.test(ref)) continue;
    assets.push(ref.split("#")[0].split("?")[0]);
  }
  return assets;
}

export function unusedPermissions(permissions, code) {
  const unused = [];
  for (const permission of permissions ?? []) {
    const pattern = PERMISSION_PATTERNS[permission] ?? new RegExp(`\\bchrome\\.${permission.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`);
    if (!pattern.test(code)) {
      unused.push(permission);
    }
  }
  return unused;
}

export function extensionProblems(distDir = "extension/dist") {
  if (!existsSync(distDir)) return [`${distDir} does not exist; run node ops/build-extension.mjs first`];
  const manifestPath = join(distDir, "manifest.json");
  if (!existsSync(manifestPath)) return [`missing manifest.json in ${distDir}`];

  let manifest;
  try {
    manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  } catch (error) {
    return [`invalid manifest.json: ${error.message}`];
  }

  const problems = [];

  // Check every file named in manifest.json exists in distDir, plus local scripts/styles referenced by manifest HTML pages.
  for (const file of manifestFiles(manifest)) {
    const full = resolve(distDir, file);
    if (!existsSync(full)) {
      problems.push(`manifest file missing in build: ${file}`);
      continue;
    }
    if (file.endsWith(".html")) {
      const htmlDir = dirname(full);
      for (const asset of htmlAssets(readFileSync(full, "utf8"))) {
        if (!existsSync(resolve(htmlDir, asset))) {
          problems.push(`${file}: missing referenced asset ${asset}`);
        }
      }
    }
  }

  // Collect JS code in the built extension (excluding engine.js bundle if we want, or scanning all .js files in distDir).
  const jsFiles = readdirSync(distDir, { recursive: true })
    .map((name) => join(distDir, String(name)))
    .filter((file) => statSync(file).isFile() && /\.(?:js|mjs)$/i.test(file));
  const code = jsFiles.map((file) => readFileSync(file, "utf8")).join("\n");

  for (const permission of unusedPermissions(manifest.permissions, code)) {
    problems.push(`unused manifest permission: ${permission}`);
  }
  if (Array.isArray(manifest.host_permissions) && manifest.host_permissions.length > 0) {
    problems.push(`unexpected host_permissions: ${manifest.host_permissions.join(", ")}`);
  }

  return problems;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const distDir = process.argv[2] ?? "extension/dist";
  const problems = extensionProblems(distDir);
  for (const problem of problems) console.log(problem);
  console.log(`${problems.length ? "FAIL" : "PASS"}: checked extension in ${distDir}.`);
  process.exit(problems.length ? 1 : 0);
}
