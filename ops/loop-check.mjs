/** Walks the whole client loop on a running site with made-up data, then erases it. Usage: node ops/loop-check.mjs http://127.0.0.1:8799 */
import { checkReceipt } from "../src/loop/ledger.ts";

const base = process.argv[2] ?? "http://127.0.0.1:8799";
const call = async (method, path, headers = {}, body) => {
  const response = await fetch(base + path, { method, headers: { Origin: base, ...(body ? { "Content-Type": "application/json" } : {}), ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, body: await response.json().catch(() => null) };
};
let failed = 0;
const check = (name, ok, seen) => { console.log(ok ? "ok  " : "FAIL", name, ok ? "" : JSON.stringify(seen)?.slice(0, 300)); if (!ok) failed++; };

const snapshot = {
  title: "Bakery website (example)",
  points: [{ id: "p1", title: "Website", status: "confirmed", quote: "a website for our bakery" }, { id: "p2", title: "Deadline", status: "unclear", quote: "ASAP" }],
  questions: [{ id: "q1", decisionId: "deadline-date", ask: "What date must it be live?", options: ["In two weeks", "In a month"] },
    { id: "q2", decisionId: "pages-count", ask: "How many pages do you need?", options: ["1", "4 to 6"] }],
};
const made = await call("POST", "/api/projects", {}, { snapshot });
check("project is made", made.status < 300 && made.body?.id, made);
if (failed) process.exit(1);
const { id, ownerKey } = made.body;
const owner = { "X-Owner-Key": ownerKey };
const act = (action) => call("POST", `/api/projects/${id}/actions`, owner, action);
const clientOf = (body) => body?.match(/#c=[^.\s]+\.([\w-]+)/)?.[1];
let view = made.body.view;
if (!view.pending) view = (await act({ type: "draft-email", purpose: "questions" })).body;
check("questions wait for approval", Boolean(view.pending), view);
const client = { "X-Client-Key": made.body.clientKey ?? clientOf(view.pending?.body) };
view = (await act({ type: "approve-email", draftId: view.pending.id, sentBy: "owner" })).body;
check("waiting for the client", view.state === "waiting", view);
check("a wrong key is refused", (await call("GET", `/api/client/${id}`, { "X-Client-Key": "x".repeat(43) })).status === 403);
const seen = await call("GET", `/api/client/${id}`, client);
check("the client can open it", seen.status === 200, seen);
const version = seen.body.snapshot.version;
const reply = { version, answers: [{ questionId: "q1", text: "In a month" }, { questionId: "q2", text: "not sure yet" }] };
check("the client answers", (await call("POST", `/api/client/${id}/reply`, client, reply)).status === 200);
check("the same answer twice is safe", (await call("POST", `/api/client/${id}/reply`, client, reply)).status < 500);
view = (await call("GET", `/api/projects/${id}`, owner)).body;
check("two proposals, one still open", view.proposals.length === 2 && view.proposals.filter((p) => p.kind === "open").length === 1, view.proposals);
const open = view.proposals.find((p) => p.kind === "open"), given = view.proposals.find((p) => p.kind === "answer");
check("'not sure' cannot be accepted", (await act({ type: "decide", proposalId: open.id, decision: "accepted" })).status >= 400);
await act({ type: "decide", proposalId: open.id, decision: "kept-open" });
view = (await act({ type: "decide", proposalId: given.id, decision: "accepted" })).body;
check("the sign-off mail is prepared by itself", view.pending?.purpose === "signoff" && view.state === "needs-approval", view);
if (view.pending) view = (await act({ type: "approve-email", draftId: view.pending.id, sentBy: "owner" })).body;
const signed = await call("POST", `/api/client/${id}/signoff`, client, { version: view.snapshot.version, name: "Example Client" });
check("the client signs", signed.status === 200 && signed.body.state === "signed" && signed.body.signoff.digest.length === 64, signed);
const siteKey = (await call("GET", "/api/receipt-key")).body?.key ?? null;
const receipt = signed.body.receipt, proof = await checkReceipt(JSON.stringify(receipt), siteKey);
check("the receipt is intact, and signed by this site when it has a key", !proof.problems.length && proof.signature === (siteKey ? "ours" : "unsigned"), proof);
const edited = await checkReceipt(JSON.stringify({ ...receipt, points: receipt.points.map((point) => ({ ...point, title: point.title + " and an app" })) }), siteKey);
check("the receipt holds the accepted answer", receipt.agreed.length === 1, receipt.agreed);
check("an edited receipt is caught", edited.problems.length === 1 && edited.signature !== "ours", edited);
check("everything is erased", (await call("DELETE", `/api/projects/${id}`, owner)).status === 200);
check("nothing is left", [404, 410].includes((await call("GET", `/api/client/${id}`, client)).status));
const mcp = await call("POST", "/mcp", { Accept: "application/json, text/event-stream" }, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "check_request", arguments: { text: "We need a simple website for our gym ASAP. Card 4111 1111 1111 1111." } } });
const text = JSON.stringify(mcp.body);
check("the assistant tool answers and hides the card", mcp.status === 200 && text.includes("CARD_1") && !text.includes("4111"), mcp);
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
