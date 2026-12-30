import "@fontsource-variable/anek-latin/wdth.css";
import "@fontsource-variable/anek-devanagari";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { startErrors } from "./errors/errors";
import { Root } from "./Root";

// The browser only knows that reports are on. The server holds the address, and drops them when it has none.
if (import.meta.env.PROD) startErrors({ dsn: "server" });

createRoot(document.getElementById("root")!).render(<StrictMode><Root /></StrictMode>);
