import { lazy, Suspense, useEffect, useState } from "react";
import { App } from "./App";

const ClientPage = lazy(() => import("./loop/ClientPage").then((page) => ({ default: page.ClientPage })));
const OwnerPage = lazy(() => import("./loop/OwnerPage").then((page) => ({ default: page.OwnerPage })));
const Accuracy = lazy(() => import("./trust/Accuracy").then((page) => ({ default: page.Accuracy })));

/** Links carry their keys after "#", which browsers never send to a server. */
export function Root() {
  const [hash, setHash] = useState(() => location.hash);
  useEffect(() => {
    const change = () => setHash(location.hash);
    addEventListener("hashchange", change);
    return () => removeEventListener("hashchange", change);
  }, []);
  const Page = hash.startsWith("#c=") ? ClientPage : hash.startsWith("#p=") ? OwnerPage : hash === "#trust" ? Accuracy : null;
  return Page ? <Suspense fallback={<p role="status">Opening</p>}><Page key={hash} /></Suspense> : <App />;
}
