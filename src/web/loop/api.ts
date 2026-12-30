import type { ClientReply, ClientView, OwnerAction, OwnerView, Snapshot } from "../../loop/types";

export interface Created { id: string; ownerKey: string; clientKey: string; view: OwnerView }
export interface Link { id: string; key: string }

/** Plain words for each error the contract names. Status 0 means the request never arrived. */
export function problemText(status: number): string {
  const texts: Record<number, string> = {
    0: "We could not reach the server. Check your connection and try again.",
    400: "Something in that was not accepted. Check it and try again.",
    403: "This link does not open this project. Ask for the full link again.",
    404: "We could not find this project. Check that the link is complete.",
    409: "This changed while you were looking. Read the new version, then try again.",
    410: "This link has expired or was deleted. Ask the sender for a new one.",
    413: "That is too long. Make it shorter and try again.",
    429: "Too many tries for now. Wait a while and try again.",
  };
  return texts[status] ?? "Something went wrong on our side. Try again.";
}

export class LoopError extends Error {
  constructor(readonly status: number) { super(problemText(status)); }
}

export const asProblem = (error: unknown) => error instanceof LoopError ? error.message : problemText(500);

export function parseLoopLink(hash: string, kind: "c" | "p"): Link | null {
  const found = new RegExp(`^#${kind}=([\\w-]+)\\.([\\w-]+)$`).exec(hash);
  return found ? { id: found[1]!, key: found[2]! } : null;
}

export function createLoopApi(fetchFn: typeof fetch = (...args) => fetch(...args)) {
  async function call<T>(method: string, url: string, headers: Record<string, string> = {}, body?: unknown): Promise<T> {
    let response: Response;
    try {
      response = await fetchFn(url, {
        method, mode: "same-origin", cache: "no-store",
        // The page's no-referrer policy would send the Origin of a POST as null.
        referrerPolicy: "same-origin",
        headers: body === undefined ? headers : { ...headers, "Content-Type": "application/json" },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    } catch {
      throw new LoopError(0);
    }
    const payload: unknown = await response.json().catch(() => undefined);
    if (!response.ok) throw new LoopError(response.status);
    if (payload === undefined) throw new LoopError(500);
    return payload as T;
  }
  const project = (id: string) => "/api/projects/" + encodeURIComponent(id);
  const shared = (id: string) => "/api/client/" + encodeURIComponent(id);
  const owner = (key: string) => ({ "X-Owner-Key": key });
  const client = (key: string) => ({ "X-Client-Key": key });
  return {
    create: (snapshot: Omit<Snapshot, "version">) => call<Created>("POST", "/api/projects", {}, { snapshot }),
    owner: (id: string, key: string) => call<OwnerView>("GET", project(id), owner(key)),
    act: (id: string, key: string, action: OwnerAction) => call<OwnerView>("POST", project(id) + "/actions", owner(key), action),
    remove: (id: string, key: string) => call<{ ok: true }>("DELETE", project(id), owner(key)),
    client: (id: string, key: string) => call<ClientView>("GET", shared(id), client(key)),
    reply: (id: string, key: string, reply: ClientReply) => call<ClientView>("POST", shared(id) + "/reply", client(key), reply),
    signoff: (id: string, key: string, body: { version: number; name: string }) => call<ClientView>("POST", shared(id) + "/signoff", client(key), body),
  };
}

export type LoopApi = ReturnType<typeof createLoopApi>;
