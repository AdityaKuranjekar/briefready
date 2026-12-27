import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, realpath, rm } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

export async function until(read, label, timeout = 3_000) {
  const end = Date.now() + timeout;
  do {
    const result = await read();
    if (result) return result;
    await delay(25);
  } while (Date.now() < end);
  throw new Error(`Timed out waiting for ${label}`);
}

async function connect(url) {
  const socket = new WebSocket(url);
  const pending = new Map();
  const listeners = new Set();
  let id = 0;
  socket.addEventListener("message", ({ data }) => {
    const message = JSON.parse(data);
    if (message.id !== undefined) {
      pending.get(message.id)?.(message);
    } else {
      for (const listener of listeners) listener(message);
    }
  });
  socket.addEventListener("close", () => {
    for (const finish of pending.values()) finish({ error: { message: "Chrome disconnected" } });
  });
  try {
    await once(socket, "open", { signal: AbortSignal.timeout(3_000) });
  } catch (error) {
    socket.close();
    throw error;
  }
  return {
    send(method, params = {}, sessionId) {
      if (socket.readyState !== WebSocket.OPEN) throw new Error("Chrome connection is closed");
      const callId = ++id;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(callId);
          reject(new Error(`Chrome did not respond to ${method}`));
        }, 3_000);
        pending.set(callId, ({ error, result }) => {
          clearTimeout(timer);
          pending.delete(callId);
          if (error) reject(new Error(`${method}: ${error.message}`));
          else resolve(result);
        });
        socket.send(JSON.stringify({ id: callId, method, params, sessionId }));
      });
    },
    on(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    close: () => socket.close(),
  };
}

export async function startChrome() {
  const executable = process.env.CHROME_PATH ?? (process.platform === "win32"
    ? "C:/Program Files/Google/Chrome/Application/chrome.exe"
    : "google-chrome");
  await mkdir("test-results", { recursive: true });
  const scratch = await realpath("test-results");
  if (scratch !== join(await realpath("."), "test-results")) {
    throw new Error("test-results must resolve inside the project folder");
  }
  const profile = await mkdtemp(join(scratch, "chrome-e2e-"));
  // Opt in only when Chrome is already running inside an isolated test environment.
  const sandboxFlags = process.env.E2E_CHROME_NO_SANDBOX === "1" ? ["--no-sandbox"] : [];
  const child = spawn(executable, [
    "--headless", "--disable-gpu", ...sandboxFlags,
    "--no-first-run", "--no-default-browser-check",
    "--disable-background-networking", "--remote-debugging-address=127.0.0.1",
    "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank",
  ], { stdio: ["ignore", "ignore", "pipe"], windowsHide: true });
  let stderr = "";
  let launchError;
  child.stderr.on("data", (chunk) => { stderr = (stderr + chunk).slice(-4_000); });
  child.on("error", (error) => { launchError = error; });
  const exited = new Promise((resolve) => child.once("close", resolve));
  let chrome;

  async function close() {
    try {
      if (chrome) {
        try { await chrome.send("Browser.close"); } catch (error) {
          if (!/Chrome disconnected|connection is closed/.test(error.message)) throw error;
        } finally {
          chrome.close();
        }
      }
    } finally {
      await Promise.race([exited, delay(1_000, undefined, { ref: false })]);
      if (child.exitCode === null && child.pid) child.kill();
      await Promise.race([exited, delay(2_000, undefined, { ref: false })]);
      const resolved = await realpath(profile);
      if (dirname(resolved) !== scratch || !basename(resolved).startsWith("chrome-e2e-")) {
        throw new Error(`Unexpected Chrome profile path: ${resolved}`);
      }
      await rm(resolved, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  }

  try {
    const endpoint = await until(async () => {
      if (launchError) throw launchError;
      if (child.exitCode !== null) throw new Error(`Chrome exited with ${child.exitCode}`);
      try {
        const [port, path] = (await readFile(join(profile, "DevToolsActivePort"), "utf8")).trim().split(/\r?\n/);
        if (/^\d+$/.test(port) && path?.startsWith("/devtools/browser/")) return `ws://127.0.0.1:${port}${path}`;
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
    }, "Chrome DevTools endpoint", 8_000);
    chrome = await connect(endpoint);
    const { targetInfos } = await chrome.send("Target.getTargets");
    const initial = targetInfos.find(({ type, url }) => type === "page" && url === "about:blank");
    if (!initial) throw new Error("Chrome did not open its initial tab");
    const { sessionId } = await chrome.send("Target.attachToTarget", { targetId: initial.targetId, flatten: true });
    await chrome.send("Runtime.evaluate", { expression: "document.readyState" }, sessionId);
    await chrome.send("Target.detachFromTarget", { sessionId });
    return { ...chrome, close, stderr: () => stderr };
  } catch (error) {
    try {
      await close();
    } catch (cleanupError) {
      throw new AggregateError([error, cleanupError], `Chrome startup and cleanup failed: ${stderr}`);
    }
    throw new Error(`Chrome startup failed: ${error.message}\n${stderr}`, { cause: error });
  }
}
