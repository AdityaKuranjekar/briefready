import assert from "node:assert/strict";
import { until } from "./chrome.mjs";

export const by = (role, name, within) => ({ role, name, within });

const keys = {
  Tab: 9, Enter: 13, " ": 32, Home: 36, End: 35, ArrowLeft: 37, ArrowRight: 39, a: 65,
};

export async function withPage(chrome, origin, run) {
  const { targetId } = await chrome.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await chrome.send("Target.attachToTarget", { targetId, flatten: true });
  const send = (method, params) => chrome.send(method, params, sessionId);
  const errors = [];
  const requests = new Map();
  const api = origin + "/api/extract";
  let extractionOffline = false;
  let served;
  let problem;
  let held = false;
  const stopListening = chrome.on(({ method, params, sessionId: source }) => {
    if (source !== sessionId) return;
    if (method === "Network.requestWillBeSent") requests.set(params.requestId, params.request);
    if (method === "Network.responseReceived" || method === "Network.loadingFailed") {
      const request = requests.get(params.requestId);
      if (request?.method === "POST" && request.url === api) {
        request.result = params.response?.status ?? params.errorText;
      }
    }
    if (method === "Fetch.requestPaused") {
      if (held) return;
      (served || problem ? send("Fetch.fulfillRequest", {
        requestId: params.requestId, responseCode: problem?.status ?? 200,
        responseHeaders: [{ name: "Content-Type", value: "application/json" }],
        body: Buffer.from(JSON.stringify(problem ? { error: problem.error } : { points: served })).toString("base64"),
      }) : send("Fetch.failRequest", { requestId: params.requestId, errorReason: "ConnectionRefused" }))
        .catch((error) => errors.push(error.message));
    }
    if (method === "Runtime.exceptionThrown") {
      errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
    }
    if (method === "Runtime.consoleAPICalled" && ["error", "assert"].includes(params.type)) {
      errors.push(params.args.map((arg) => arg.value ?? arg.description).join(" "));
    }
    if (method === "Log.entryAdded" && params.entry.level === "error") {
      const { source: category, url, text } = params.entry;
      if (category === "network" && url === api &&
        (/\b404\b/.test(text) || (problem && text.includes(String(problem.status))) ||
          (extractionOffline && text.includes("net::ERR_CONNECTION_REFUSED")))) return;
      errors.push(text + (url ? " (" + url + ")" : ""));
    }
  });

  async function evaluate(fn, ...args) {
    const result = await send("Runtime.evaluate", {
      expression: `(${fn})(...${JSON.stringify(args)})`,
      returnByValue: true, awaitPromise: true,
    });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  }

  async function lookup(locator) {
    const { nodes } = await send("Accessibility.getFullAXTree");
    const index = new Map(nodes.map((node) => [node.nodeId, node]));
    function matches(node, criteria) {
      if (!node || node.ignored || node.role?.value !== criteria.role) return false;
      const name = node.name?.value ?? "";
      if (criteria.name instanceof RegExp ? !criteria.name.test(name) : criteria.name !== undefined && name !== criteria.name) {
        return false;
      }
      if (!criteria.within) return true;
      for (let ancestor = index.get(node.parentId); ancestor; ancestor = index.get(ancestor.parentId)) {
        if (matches(ancestor, criteria.within)) return true;
      }
      return false;
    }
    const found = nodes.filter((node) => node.backendDOMNodeId && matches(node, locator));
    assert.ok(found.length <= 1, `Ambiguous ${locator.role} '${locator.name}' (${found.length} matches)`);
    return found[0]?.backendDOMNodeId;
  }

  async function locate(locator) {
    return until(() => lookup(locator), `${locator.role} '${locator.name}'`);
  }

  async function inspect(locator, fn) {
    const backendNodeId = await locate(locator);
    const { object } = await send("DOM.resolveNode", { backendNodeId });
    try {
      const result = await send("Runtime.callFunctionOn", {
        objectId: object.objectId, functionDeclaration: fn.toString(), returnByValue: true,
      });
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
      return result.result.value;
    } finally {
      await send("Runtime.releaseObject", { objectId: object.objectId });
    }
  }

  async function key(key, modifiers = 0) {
    const windowsVirtualKeyCode = keys[key];
    assert.ok(windowsVirtualKeyCode, "Unknown key " + key);
    const params = { key, windowsVirtualKeyCode, modifiers };
    const text = key === " " ? " " : key === "Enter" ? "\r" : undefined;
    await send("Input.dispatchKeyEvent", { ...params, type: text ? "keyDown" : "rawKeyDown", text });
    await send("Input.dispatchKeyEvent", { ...params, type: "keyUp" });
  }

  async function tabTo(locator) {
    for (let press = 0; press <= 100; press++) {
      if (await inspect(locator, function () { return document.activeElement === this; })) return;
      await key("Tab");
    }
    throw new Error(`Could not reach ${locator.role} '${locator.name}' by Tab`);
  }

  async function pointerTarget(locator) {
    const point = await inspect(locator, function () {
      this.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
      const { x, y, width, height } = this.getBoundingClientRect();
      const point = { x: x + width / 2, y: y + height / 2 };
      if (this.contains(document.elementFromPoint(point.x, point.y))) return point;
    });
    assert.ok(point, `Pointer cannot reach ${locator.role} '${locator.name}'`);
    return point;
  }

  async function click(locator) {
    const point = await pointerTarget(locator);
    await send("Input.dispatchMouseEvent", { type: "mousePressed", button: "left", clickCount: 1, ...point });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", button: "left", clickCount: 1, ...point });
  }

  async function load(reload = false) {
    const previous = await evaluate(() => performance.timeOrigin);
    if (reload) await send("Page.reload", { ignoreCache: true });
    else {
      const result = await send("Page.navigate", { url: origin });
      assert.equal(result.errorText, undefined);
    }
    await until(() => evaluate((old) => performance.timeOrigin !== old && document.readyState === "complete", previous), "page load");
    await locate(by("heading", /^(Did your client tell you enough to price it\?|Ask (this one thing|these \w+ things) before you send a price\.|Nothing left to ask\. Now decide your price\.|Your reply has no questions now.*)$/));
  }

  let failed = false;
  try {
    await Promise.all(["Page", "Runtime", "Log", "Network", "Accessibility"].map((domain) => send(domain + ".enable")));
    await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    await send("Storage.clearDataForOrigin", { origin, storageTypes: "local_storage" });
    await load();
    await run({
      click, evaluate, inspect, key, locate, send, tabTo,
      tap: async (locator) => {
        const point = await pointerTarget(locator);
        await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
        await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      },
      exists: async (locator) => Boolean(await lookup(locator)),
      text: (locator) => inspect(locator, function () { return this.textContent; }),
      value: (locator) => inspect(locator, function () { return this.value; }),
      type: (text) => send("Input.insertText", { text }),
      fill: async (locator, text) => {
        await click(locator);
        await key("a", process.platform === "darwin" ? 4 : 2);
        await send("Input.insertText", { text });
      },
      reload: () => load(true),
      viewport: (width, height = 900) => send("Emulation.setDeviceMetricsOverride", {
        width, height, deviceScaleFactor: 1, mobile: false,
      }),
      apiRequests: () => [...requests.values()].filter(({ url, method }) => url === api && method === "POST"),
      offlineExtraction: async () => {
        extractionOffline = true;
        await send("Fetch.enable", { patterns: [{ urlPattern: api }] });
      },
      serveExtraction: async (points) => {
        served = points;
        await send("Fetch.enable", { patterns: [{ urlPattern: api }] });
      },
      serveProblem: async (status, error) => {
        problem = { status, error };
        await send("Fetch.enable", { patterns: [{ urlPattern: api }] });
      },
      holdExtraction: async () => {
        held = true;
        await send("Fetch.enable", { patterns: [{ urlPattern: api }] });
      },
      assertCleanConsole: async () => {
        await evaluate(async () => {
          await document.fonts.ready;
          await Promise.allSettled([...document.images].map((image) => {
            image.loading = "eager";
            return image.decode();
          }));
          await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          return true;
        });
        assert.deepEqual(errors, [], "Unexpected Chrome console errors");
      },
    });
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    stopListening();
    try {
      await chrome.send("Target.closeTarget", { targetId });
    } catch (error) {
      if (!failed) throw error;
    }
  }
}
