// Read-only checks of a deployed site: node ops/smoke.mjs https://site. GET requests only, so no AI call and no cost.
import { pathToFileURL } from "node:url";
import { gzipSize, initialFiles, LIMITS } from "./weight.mjs";

const HEADERS = {
  "content-security-policy": /default-src 'none'.*frame-ancestors 'none'/,
  "x-content-type-options": /nosniff/,
  "x-frame-options": /DENY/,
  "referrer-policy": /no-referrer/,
  "permissions-policy": /camera=\(\)/,
  "cross-origin-embedder-policy": /require-corp|credentialless/,
  "cross-origin-resource-policy": /same-origin/,
  "cross-origin-opener-policy": /same-origin/,
  "strict-transport-security": /max-age=\d+/,
};

export async function smoke(site, fetcher = fetch) {
  const checks = [];
  const check = (name, ok, seen = "") => checks.push({ name, ok, seen });
  const get = async (path) => {
    const response = await fetcher(new URL(path, site).href, { redirect: "manual", signal: AbortSignal.timeout(20_000) });
    return { status: response.status, headers: response.headers, body: Buffer.from(await response.arrayBuffer()) };
  };
  const headers = (path, response) => {
    for (const [name, pattern] of Object.entries(HEADERS)) {
      check(`${path} sends ${name}`, pattern.test(response.headers.get(name) ?? ""), response.headers.get(name) ?? "missing");
    }
  };

  const page = await get("/");
  check("/ answers 200", page.status === 200, page.status);
  headers("/", page);
  const files = initialFiles(String(page.body));
  check(
    "/ names its script",
    files.some((file) => file.endsWith(".js")),
  );
  let weight = gzipSize(page.body);
  for (const [index, file] of files.entries()) {
    const asset = await get(file);
    check(`${file} answers 200`, asset.status === 200, asset.status);
    if (!index) headers(file, asset);
    weight += gzipSize(asset.body);
  }
  check("first load weight is within budget", weight <= LIMITS["first load"], `${weight} gzip bytes`);

  const health = await get("/api/health");
  let state = {};
  try {
    state = JSON.parse(String(health.body));
  } catch {}
  check("/api/health is ok", health.status === 200 && state.ok === true, `${health.status} ai:${state.ai}`);
  check("/api/health is not cached", health.headers.get("cache-control") === "no-store");
  headers("/api/health", health);

  for (const path of ["/no-such-page", "/api/no-such-route", "/.env"]) {
    const { status } = await get(path);
    check(`${path} answers 404`, status === 404, status);
  }
  const { status } = await get("/api/extract");
  check("GET /api/extract answers 405", status === 405, status);
  return checks;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const site = process.argv[2];
  if (!site) {
    console.log("Use: node ops/smoke.mjs <url>");
    process.exit(2);
  }
  const checks = await smoke(site);
  for (const { name, ok, seen } of checks) console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || seen === "" ? "" : ` (${seen})`}`);
  const weight = checks.find((c) => c.name.startsWith("first load"));
  console.log(`${checks.filter((c) => c.ok).length} of ${checks.length} passed. First load: ${weight?.seen}.`);
  process.exit(checks.every((c) => c.ok) ? 0 : 1);
}
