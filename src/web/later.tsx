import { Component, lazy, type ComponentType, type ReactNode } from "react";
import { Button } from "./Buttons";
import { reportError } from "./errors/errors";

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Asks for a file again when it is missing, which happens for a few seconds while a new version goes live. */
export async function tryAgain<T>(load: () => Promise<T>, waits: readonly number[] = [500, 1_500]): Promise<T> {
  for (const wait of waits) {
    try { return await load(); } catch { await pause(wait); }
  }
  return load();
}

// biome-ignore lint/suspicious/noExplicitAny: a part can take any props; TypeScript still checks them where it is used.
export const later = <T extends ComponentType<any>>(load: () => Promise<T>) =>
  lazy(() => tryAgain(load).then((part) => ({ default: part })));

/** Reloads once a minute at most, so a page that stays broken cannot loop. */
export function reloadOnce(store: Pick<Storage, "getItem" | "setItem">, reload: () => void, now = Date.now()): boolean {
  try {
    if (now - Number(store.getItem(RELOADED) ?? 0) < 60_000) return false;
    store.setItem(RELOADED, String(now));
  } catch { return false; }
  reload();
  return true;
}
const RELOADED = "briefready.reloaded.v1";

/** One part that breaks must never take the page, or what someone typed, with it. */
export class Safe extends Component<{ children: ReactNode; what: string; fresh?: boolean }, { broken: boolean }> {
  state = { broken: false };
  static getDerivedStateFromError() { return { broken: true }; }
  /** An open page can be older than the site, and its files are gone. A page with nothing typed yet just reloads. */
  componentDidCatch(error: unknown) {
    reportError(error);
    if (this.props.fresh) reloadOnce(sessionStorage, () => location.reload());
  }
  render() {
    if (!this.state.broken) return this.props.children;
    return <div role="alert" className="part-broken"><p>{this.props.what} did not open.</p>
      <Button className="line" onClick={() => location.reload()}>Reload the page</Button></div>;
  }
}
