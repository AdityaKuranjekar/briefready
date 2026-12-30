import { check } from "./engine.js";

const SITE = "https://briefready.briefready.workers.dev";
const at = (id) => document.getElementById(id);
const make = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });
let source = "";
let questions = [];

function group(title, points) {
  const list = make("ul", "");
  for (const point of points) {
    const line = make("li", point.title);
    line.append(...point.quotes.map((quote) => make("q", quote)));
    list.append(line);
  }
  return [make("h2", `${title} (${points.length})`), list];
}

function show(text) {
  source = text.trim();
  const found = source ? check(source) : undefined;
  at("found").hidden = !found || Boolean(found.blocked);
  at("note").textContent = !found ? "No text was selected. Select a client's message and try again."
    : found.blocked ? "This does not look like a work request, so there is no brief." : "";
  if (!found || found.blocked) return;
  const { confirmed, unclear, missing } = found;
  at("counts").textContent = `${confirmed.length} confirmed, ${unclear.length} unclear, ${missing.length} missing`;
  const hidden = Object.values(found.private).reduce((total, count) => total + count, 0);
  at("private").textContent = hidden ? `Private details masked: ${hidden}` : "";
  at("items").replaceChildren(...group("Confirmed", confirmed), ...group("Unclear", unclear), ...group("Missing", missing));
  questions = [...found.questions, ...found.laterQuestions];
  at("ask").hidden = !questions.length;
  at("questions").replaceChildren(...questions.map((question) => make("li", question)));
  at("copy").textContent = "Copy questions";
}

at("copy").addEventListener("click", async () => {
  await navigator.clipboard.writeText(questions.map((question, index) => `${index + 1}. ${question}`).join("\n"));
  at("copy").textContent = "Copied";
});

// After "#", the text stays in the browser and never reaches a server log.
at("open").addEventListener("click", () => chrome.tabs.create({ url: `${SITE}/#t=${encodeURIComponent(source)}` }));

chrome.storage.session.onChanged.addListener(({ pending }) => {
  if (pending?.newValue) show(pending.newValue.text);
});
const { pending } = await chrome.storage.session.get("pending");
if (pending) show(pending.text);
