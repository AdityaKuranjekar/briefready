import { useState } from "react";
import type { Brief } from "../../engine/types";
import { mask } from "../../privacy/mask";
import { briefText, checklistText } from "../../reply";
import { Button } from "../Buttons";
import "./connect.css";

type Tool = "linear" | "notion" | "jira";
const tools: Record<Tool, { name: string; steps: string; where: string; token: string }> = {
  linear: { name: "Linear", steps: "In Linear, open Settings, then Security and access, and make a personal API key.", where: "Team ID", token: "API key" },
  notion: { name: "Notion", steps: "Make an integration in Notion, copy its secret, and share one page with it.", where: "Page ID", token: "Integration secret" },
  jira: { name: "Jira", steps: "Make an API token in your Atlassian account.", where: "Your site, like team.atlassian.net", token: "Your email, a colon, then the token" },
};
const problems: Record<string, string> = {
  invalid: "Something is missing or looks wrong. Check the boxes and try again.",
  "service-error": "That tool rejected it. Check your key and where the task should go.",
  "too-many-requests": "Too many tries. Wait a minute and try again.",
};
// Each tool keeps its own token, so one tool's token can never reach another. It goes when the tab closes.
const saved = (tool: Tool) => { try { return sessionStorage.getItem("briefready.task." + tool) ?? ""; } catch { return ""; } };

export function Connect({ brief }: { brief: Brief }) {
  const [tool, setTool] = useState<Tool | null>(null);
  const [token, setToken] = useState("");
  const [place, setPlace] = useState("");
  const [project, setProject] = useState("");
  const [state, setState] = useState<{ busy?: boolean; url?: string; problem?: string }>({});
  const title = mask(brief.summary || "Client brief").text.slice(0, 150);
  const body = mask(briefText(brief)).text.slice(0, 9_500);
  const checklist = mask(checklistText(brief)).text.split("\n").map((line) => line.replace(/^[\s\-*[\]x☐☑]+/i, "").trim()).filter(Boolean).slice(0, 60).map((line) => line.slice(0, 900));

  function pick(next: Tool) {
    setTool(next); setToken(saved(next)); setPlace(""); setProject(""); setState({});
  }
  async function send() {
    if (!tool) return;
    setState({ busy: true });
    try { sessionStorage.setItem("briefready.task." + tool, token.trim()); } catch { /* It still works for this one send. */ }
    try {
      const response = await fetch("/api/tasks", { method: "POST", referrerPolicy: "same-origin", headers: { "Content-Type": "application/json", "X-Task-Token": token.trim() },
        body: JSON.stringify({ tool, title, brief: body, checklist, workspace: place.trim(), project: project.trim() }) });
      const data = await response.json() as { url?: string; error?: string };
      setState(response.ok && data.url?.startsWith("https://") ? { url: data.url } : { problem: problems[data.error ?? ""] ?? "It didn’t work. Try again." });
    } catch { setState({ problem: "You seem to be offline. Try again." }); }
  }
  return <section className="connect" aria-labelledby="connect-title">
    <h2 id="connect-title">Make it a task</h2>
    <div className="connect-tools" role="group" aria-label="Task tool">{(Object.keys(tools) as Tool[]).map((name) =>
      <Button key={name} className="line" aria-pressed={tool === name} onClick={() => pick(name)}>{tools[name].name}</Button>)}</div>
    {tool && <form onSubmit={(event) => { event.preventDefault(); void send(); }}>
      <p>{tools[tool].steps} We pass it on once and never keep it.</p>
      <label>{tools[tool].where}<input required value={place} onChange={(event) => setPlace(event.target.value)} /></label>
      {tool === "jira" && <label>Project key<input required value={project} onChange={(event) => setProject(event.target.value)} /></label>}
      <label>{tools[tool].token}<input required type="password" autoComplete="off" value={token} onChange={(event) => setToken(event.target.value)} /></label>
      <details><summary>See exactly what is sent</summary><pre>{title + "\n\n" + body + "\n\n" + checklist.map((line) => "- " + line).join("\n")}</pre></details>
      <Button variant="primary" type="submit" disabled={state.busy}>{state.busy ? "Sending" : "Create the task"}</Button>
      {state.problem && <p className="error" role="alert">{state.problem}</p>}
      {state.url && <p role="status">Done. <a href={state.url} target="_blank" rel="noreferrer">Open the task</a></p>}
    </form>}
  </section>;
}
