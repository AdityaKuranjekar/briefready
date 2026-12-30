// Opens the side panel and hands it the selected text. The text stays in session storage on this device.

// Runs inside the page, so it can use nothing from this file.
function selectedText() {
  const field = document.activeElement;
  if (typeof field?.selectionStart === "number" && field.type !== "password") {
    const text = field.value.slice(field.selectionStart, field.selectionEnd);
    if (text) return text;
  }
  return String(window.getSelection() ?? "");
}

async function check(tab, target, fallback = "", mode = "check") {
  // The panel may only be opened straight from the click or the shortcut, so nothing is awaited before this.
  const opened = chrome.sidePanel.open({ tabId: tab.id });
  let text = "";
  try {
    const frames = await chrome.scripting.executeScript({ target, func: selectedText });
    text = frames.find(({ result }) => result?.trim())?.result ?? "";
  } catch {
    // Some pages, such as the Chrome Web Store, refuse scripts.
  }
  await chrome.storage.session.set({ pending: { text: text || fallback, at: Date.now(), mode } });
  await opened;
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({ id: "check", title: "Check with BriefReady", contexts: ["selection"] });
  chrome.contextMenus.create({ id: "compare", title: "Check against the pinned brief", contexts: ["selection"] });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab) return;
  const mode = info.menuItemId === "compare" ? "compare" : "check";
  check(tab, { tabId: tab.id, frameIds: [info.frameId ?? 0] }, info.selectionText, mode);
});

// The toolbar button and the shortcut.
chrome.action.onClicked.addListener((tab) => check(tab, { tabId: tab.id, allFrames: true }));
