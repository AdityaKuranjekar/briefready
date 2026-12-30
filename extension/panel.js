import { changeNote, check, compare, linkText, pinnedFrom } from "./engine.js";

const SITE = "https://briefready.briefready.workers.dev";
const at = (id) => document.getElementById(id);
const make = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });
const kinds = { added: "Added", changed: "Changed", removed: "Removed", unclear: "Not clear yet" };
let source = "";
let questions = [];
let current;
let pinned = [];
let reply = "";

function group(title, points) {
  const list = make("ul", "");
  for (const point of points) {
    const line = make("li", point.title);
    line.append(...point.quotes.map((quote) => make("q", quote)));
    list.append(line);
  }
  return [make("h2", `${title} (${points.length})`), list];
}

function changeGroup(title, items) {
  const list = make("ul", "");
  for (const item of items) {
    const line = make("li", item.title);
    if (item.before) line.append(make("q", `Was: ${item.before}`));
    line.append(make("q", `Now: ${item.after}`));
    list.append(line);
  }
  return [make("h2", `${title} (${items.length})`), list];
}

function show(text) {
  source = text.trim();
  const found = source ? check(source) : undefined;
  current = found && !found.blocked ? found : undefined;
  at("diff").hidden = true;
  at("found").hidden = !current;
  at("pin").hidden = !current || !current.confirmed.length;
  at("note").textContent = !found ? "No text was selected. Select a client's message and try again."
    : found.blocked ? "This does not look like a work request, so there is no brief." : "";
  if (!current) return;
  const { confirmed, unclear, missing } = current;
  at("counts").textContent = `${confirmed.length} confirmed, ${unclear.length} unclear, ${missing.length} missing`;
  const hidden = Object.values(current.private).reduce((total, count) => total + count, 0);
  at("private").textContent = hidden ? `Private details masked: ${hidden}` : "";
  at("items").replaceChildren(...group("Confirmed", confirmed), ...group("Unclear", unclear), ...group("Missing", missing));
  questions = [...current.questions, ...current.laterQuestions];
  at("ask").hidden = !questions.length;
  at("questions").replaceChildren(...questions.map((question) => make("li", question)));
  at("copy").textContent = "Copy questions";
}

function renderPinned(value) {
  pinned = value?.points ?? [];
  at("pinned-box").hidden = !pinned.length;
  at("pinned-note").textContent = `Pinned brief: ${pinned.length} agreed ${pinned.length === 1 ? "point" : "points"}.`;
}

async function loadPinned() {
  const { pinned: saved } = await chrome.storage.session.get("pinned");
  renderPinned(saved);
}

function showCompare(text) {
  at("found").hidden = true;
  at("diff").hidden = false;
  at("copy-reply").textContent = "Copy reply";
  if (!pinned.length) {
    at("against").textContent = "Nothing is pinned yet. Pin a brief first.";
    at("changes").replaceChildren();
    at("copy-reply").hidden = true;
    return;
  }
  const changes = compare(pinned, text.trim());
  const total = Object.values(changes).reduce((count, items) => count + items.length, 0);
  at("against").textContent = total ? `${total} ${total === 1 ? "change" : "changes"} against the pinned brief.` : "No change against the pinned brief.";
  at("changes").replaceChildren(...Object.entries(kinds).filter(([kind]) => changes[kind].length)
    .flatMap(([kind, title]) => changeGroup(title, changes[kind])));
  reply = changeNote(changes);
  at("copy-reply").hidden = !total;
}

function route({ text, mode }) {
  if (mode === "compare") return loadPinned().then(() => showCompare(text));
  show(text);
}

at("copy").addEventListener("click", async () => {
  await navigator.clipboard.writeText(questions.map((question, index) => `${index + 1}. ${question}`).join("\n"));
  at("copy").textContent = "Copied";
});

at("pin").addEventListener("click", () => {
  if (current) chrome.storage.session.set({ pinned: { points: pinnedFrom(current), at: Date.now() } });
});

at("unpin").addEventListener("click", () => chrome.storage.session.remove("pinned"));

at("copy-reply").addEventListener("click", async () => {
  await navigator.clipboard.writeText(reply);
  at("copy-reply").textContent = "Copied";
});

// After "#", the text stays in the browser and never reaches a server log.
at("open").addEventListener("click", () => chrome.tabs.create({ url: `${SITE}/#t=${encodeURIComponent(linkText(source))}` }));

chrome.storage.session.onChanged.addListener((changes) => {
  if (changes.pinned) renderPinned(changes.pinned.newValue);
  if (changes.pending?.newValue) route(changes.pending.newValue);
});
await loadPinned();
const { pending } = await chrome.storage.session.get("pending");
if (pending) route(pending);
