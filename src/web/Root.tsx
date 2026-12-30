import { Suspense, useEffect, useState } from "react";
import { later, Safe } from "./later";
import { App } from "./App";

const ClientPage = later(() => import("./loop/ClientPage").then((page) => page.ClientPage));
const OwnerPage = later(() => import("./loop/OwnerPage").then((page) => page.OwnerPage));
const Tools = later(() => import("./tools/ToolsPage").then(({ ToolsPage }) => () => <ToolsPage onBack={() => { location.hash = ""; }} />));
const Receipt = later(() => import("./receipt/ReceiptPage").then((page) => page.ReceiptPage));
const Accuracy = later(() => import("./trust/Accuracy").then((page) => page.Accuracy));

/** Links carry their keys after "#", which browsers never send to a server. */
export function Root() {
  const [hash, setHash] = useState(() => location.hash);
  useEffect(() => {
    const change = () => setHash(location.hash);
    addEventListener("hashchange", change);
    return () => removeEventListener("hashchange", change);
  }, []);
  const Page = hash.startsWith("#c=") ? ClientPage : hash.startsWith("#p=") ? OwnerPage : hash === "#trust" ? Accuracy : hash === "#tools" ? Tools : hash === "#receipt" ? Receipt : null;
  return Page ? <Safe key={hash} what="This page" fresh><Suspense fallback={<p role="status" className="opening">Opening your page.</p>}><Page key={hash} /></Suspense></Safe> : <App />;
}
