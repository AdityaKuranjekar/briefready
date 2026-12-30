// Runs before the app. Its name never changes, so it is there even while a new version is going live.
(() => {
  const isLink = /^#[cp]=/.test(location.hash);
  // A client's link must not show our home page while it loads.
  if (isLink) document.documentElement.classList.add("opening-link");
  const KEY = "briefready.reloads.v1";
  const count = () => { try { return Number(sessionStorage.getItem(KEY)) || 0; } catch { return 3; } };
  const save = (value) => { try { sessionStorage.setItem(KEY, String(value)); return true; } catch { return false; } };
  // During an update a file can be missing for a few seconds, which would leave the page stuck.
  addEventListener("error", (event) => {
    const el = event.target;
    const main = el instanceof HTMLScriptElement ? el.type === "module" : el instanceof HTMLLinkElement && el.rel === "stylesheet";
    // Once the app has started, a reload could lose what someone typed.
    if (!main || !document.getElementById("shell")) return;
    const tries = count();
    if (tries < 3 && save(tries + 1)) { setTimeout(() => location.reload(), 1000 * (tries + 1)); return; }
    document.documentElement.classList.remove("opening-link");
    const note = document.createElement("p");
    note.setAttribute("role", "alert");
    note.textContent = "The page did not load. Check your internet and open it again.";
    document.getElementById("root").replaceChildren(note);
  }, true);
  addEventListener("load", () => { if (!document.getElementById("shell")) save(0); });
})();
