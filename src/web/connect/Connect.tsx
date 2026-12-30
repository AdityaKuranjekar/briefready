import { useState } from "react";

type Tool = "linear" | "notion" | "jira";
type Props = { title: string; brief: string; checklist: string[] };
const steps: Record<Tool, string> = {
  linear: "In Linear, open Settings, API, and create a personal API key.",
  notion: "In Notion, open Settings, Connections, create an integration, and copy its secret. Share the parent page with it.",
  jira: "In Atlassian, create an API token. Enter your site host and project key below.",
};

export function Connect({ title, brief, checklist }: Props) {
  const [tool, setTool] = useState<Tool>("linear");
  const [token, setToken] = useState(() => sessionStorage.getItem("task-token") ?? "");
  const [workspace, setWorkspace] = useState("");
  const [project, setProject] = useState("");
  const [result, setResult] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const payload = { tool, title, brief, checklist, ...(tool === "notion" ? { workspace } : {}), ...(tool === "jira" ? { workspace, project } : {}) };
  async function send() {
    setSending(true); setError(""); setResult(""); sessionStorage.setItem("task-token", token);
    try {
      const response = await fetch("/api/tasks", { method: "POST", headers: { "Content-Type": "application/json", "X-Task-Token": token }, body: JSON.stringify(payload) });
      const data = await response.json() as { url?: string; error?: string };
      if (!response.ok || !data.url) throw new Error(data.error ?? "Could not create the task.");
      setResult(data.url);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not create the task."); }
    finally { setSending(false); }
  }
  return <section aria-labelledby="connect-title">
    <h2 id="connect-title">Send brief to a task tool</h2>
    <label>Tool <select value={tool} onChange={(event) => setTool(event.target.value as Tool)}><option value="linear">Linear</option><option value="notion">Notion</option><option value="jira">Jira Cloud</option></select></label>
    <p>{steps[tool]}</p>
    {tool !== "linear" && <label>{tool === "jira" ? "Site host (for example team.atlassian.net)" : "Parent page ID"}<input value={workspace} onChange={(event) => setWorkspace(event.target.value)} /></label>}
    {tool === "jira" && <label>Project key<input value={project} onChange={(event) => setProject(event.target.value)} /></label>}
    <label>API token<input type="password" autoComplete="off" value={token} onChange={(event) => setToken(event.target.value)} /></label>
    <h3>Preview</h3><pre>{JSON.stringify(payload, null, 2)}</pre>
    <button type="button" disabled={sending || !token} onClick={() => void send()}>{sending ? "Sending…" : "Send"}</button>
    {error && <p role="alert">{error}</p>}{result && <p>Created: <a href={result} target="_blank" rel="noreferrer">Open task</a></p>}
  </section>;
}
