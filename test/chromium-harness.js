/**
 * The shared rig of the three Chromium tool suites (spec 73).
 *
 * `chromium/bridge.js` is loaded the way `bridge.html` loads it — `protocol.js`,
 * `api.js`, then the bridge — in one `node:vm` realm with the browser API in its callback
 * style. Nothing is stubbed at a module boundary: the frames below are the bytes the real
 * page would put on the wire.
 *
 * What is stubbed is the *world*: the tabs, the windows, the frames and the page. The
 * pages behind the frames are scripted (`page.answer`), because a real DOM is not what
 * these cases decide — they decide what the bridge *does* with the page's word, which
 * code it answers, and which fields come back. `test/chromium-page-agent.test.js` runs the
 * real `page-agent.js` for the two seam cases.
 *
 * This file is a helper, not a case: the run glob is `test/*.test.js`.
 */
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const PROTOCOL_SOURCE = await readFile(new URL("../chromium/protocol.js", import.meta.url), "utf8");
const API_SOURCE = await readFile(new URL("../chromium/api.js", import.meta.url), "utf8");
const BRIDGE_SOURCE = await readFile(new URL("../chromium/bridge.js", import.meta.url), "utf8");

const protocolContext = vm.createContext({});
vm.runInContext(PROTOCOL_SOURCE, protocolContext, { filename: "chromium/protocol.js" });
export const PROTOCOL = protocolContext.BC_PROTOCOL;

export const EXTENSION_ORIGIN = "chrome-extension://chromium-tools-test";
export const BRIDGE_URL = `${EXTENSION_ORIGIN}/bridge.html`;
export const TOKEN = "a-test-token";
export const ENDPOINT = "ws://127.0.0.1:8110";
const MANIFEST_VERSION = "0.8.0";

/**
 * A 1×1 PNG, header included: `pngSizeOf` reads width and height out of bytes 16–23, so
 * a fake picture has to be a real one. Sixty-seven bytes, well under the limit — the
 * shrink ladder is not what a stub capture is meant to exercise.
 */
export const PIXEL_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==";
export const PIXEL_PNG_DATA_URL = `data:image/png;base64,${PIXEL_PNG_BASE64}`;

/* ---------------------------------------------------------------- stubs */

function captureConsole(lines) {
  const append = (level) => (...args) => lines.push({ level, text: args.join(" ") });
  return { log: append("log"), warn: append("warn"), error: append("error"), info: append("info") };
}

/** The timer queue: every armed delay, and a way to fire them. */
export function createTimerStub() {
  const scheduled = [];
  return {
    setTimeout: (callback, delayMs) => {
      scheduled.push({ callback, delayMs, cancelled: false });
      return scheduled.length;
    },
    clearTimeout: (id) => {
      const entry = scheduled[id - 1];
      if (entry !== undefined) entry.cancelled = true;
    },
    pendingDelays: () => scheduled.filter((entry) => !entry.cancelled).map((entry) => entry.delayMs),
    fireAll: () => {
      for (const entry of scheduled) {
        if (entry.cancelled) continue;
        entry.cancelled = true;
        entry.callback();
      }
    },
  };
}

/** The parts of `WebSocket` the page uses, plus the response waiter `ask` needs. */
function createSocketFactory() {
  const instances = [];

  function createSocket(url) {
    const listeners = new Map();
    const waiters = new Map();
    const socket = {
      url,
      readyState: 0,
      sent: [],
      closeCalls: [],
      addEventListener: (type, listener) => {
        const list = listeners.get(type) ?? [];
        list.push(listener);
        listeners.set(type, list);
      },
      send: (raw) => {
        const frame = JSON.parse(raw);
        socket.sent.push(frame);
        if (frame.type === PROTOCOL.TYPES.RESPONSE && waiters.has(frame.id)) {
          const resolve = waiters.get(frame.id);
          waiters.delete(frame.id);
          resolve(frame);
        }
      },
      close: (code) => {
        socket.closeCalls.push(code);
        socket.readyState = 3;
        emit("close", { code });
      },
      /** Resolves with the `response` frame that carries `id`. */
      waitForResponse: (id) =>
        new Promise((resolve) => {
          const already = socket.sent.find(
            (frame) => frame.type === PROTOCOL.TYPES.RESPONSE && frame.id === id,
          );
          if (already !== undefined) resolve(already);
          else waiters.set(id, resolve);
        }),
    };

    function emit(type, event) {
      for (const listener of listeners.get(type) ?? []) listener(event);
    }

    socket.open = () => {
      socket.readyState = 1;
      emit("open", {});
    };
    socket.receive = (message) => emit("message", { data: JSON.stringify(message) });
    socket.drop = (code) => {
      socket.readyState = 3;
      emit("close", { code });
    };
    return socket;
  }

  function WebSocketStub(url) {
    const socket = createSocket(url);
    instances.push(socket);
    return socket;
  }

  return { WebSocket: WebSocketStub, instances };
}

/**
 * Chromium's sentence for a `tabs.sendMessage` whose frame answers over
 * `runtime.sendMessage` instead of `sendResponse`: the port closes before a response is
 * on it.
 *
 * Not a stub invention — it was measured in a real Chromium (`docs/75`, „Der Befund aus
 * dem Lauf") and it is the one text the bridge must **not** read as silence. A page agent
 * answers this way by design, so every call of the seam meets it; `port.closesEarly`
 * below is what puts it on the wire for a case.
 */
export const PORT_CLOSED_MESSAGE = "The message port closed before a response was received.";

/* --------------------------------------------------------------- the rig */

/**
 * One `node:vm` realm with the extension page and the browser around it.
 *
 * `tabs` are the tabs of `windows`; a tab without `frameIds` has the main frame only.
 * `page.answer(op, args, frameId)` is the scripted page behind a frame; it may return a
 * promise and may throw, exactly like the real op behind it.
 *
 * Two switches shape the world beyond that, and both are off by default so the older
 * cases keep the browser they were written against:
 *
 * - `port.closesEarly` — a `tabs.sendMessage` that reached at least one frame answers
 *   with `runtime.lastError` set to `PORT_CLOSED_MESSAGE`. That is Chromium's behaviour
 *   for a receiving frame that answers over `runtime.sendMessage`, and the answer still
 *   arrives as its own message.
 * - `injection.reportsNoFrame` — a `files` injection reports `[]`, i.e. it counted no
 *   frame. The frames are still marked as running the file and still answer: a case uses
 *   this as the counter-probe to the switch above, because the bridge's guard keys on the
 *   injection's *count*, not on what the wire does afterwards.
 */
export async function startBridge({
  storage = {},
  windows = [],
  page = {},
  capture = {},
  port = {},
  injection = {},
} = {}) {
  const chromeCalls = [];
  const consoleLines = [];
  const executeScriptCalls = [];
  const captureCalls = [];
  const webRequestListeners = [];
  const messageListeners = [];
  const sendMessageRejections = [];
  const socketFactory = createSocketFactory();
  const clock = createTimerStub();
  const store = { bridgeEnabled: true, endpoint: ENDPOINT, token: TOKEN, ...storage };

  const windowList = windows.map((window) => ({ type: "normal", focused: false, ...window }));
  const tabList = [];
  for (const window of windowList) {
    for (const tab of window.tabs ?? []) {
      tabList.push({
        windowId: window.id,
        status: "complete",
        active: false,
        pinned: false,
        incognito: false,
        title: "",
        url: "about:newpage",
        frameIds: [0],
        ...tab,
      });
    }
    delete window.tabs;
  }
  const tabById = new Map(tabList.map((tab) => [tab.id, tab]));
  const injected = new Set();
  const tabUpdatedListeners = [];
  let nextTabId = Math.max(0, ...tabList.map((tab) => tab.id)) + 1;
  let requestId = 0;

  function asTab(tab) {
    if (tab === undefined) return undefined;
    const { frameIds, ...copy } = tab;
    return { ...copy };
  }

  function answerOf(tabId, frameId, op, args) {
    const scripted = page[tabId] ?? page["*"] ?? {};
    const answer = scripted.answer ?? (() => undefined);
    return answer(op, args, frameId);
  }

  /** One answer of one frame, on the extension's internal channel. */
  function sendPageAnswer(frameId, answer) {
    for (const listener of messageListeners) listener(answer, { frameId });
  }

  /** Delivers `{callId, op, args}` to the frames the target names, like `tabs.sendMessage`. */
  function deliver(message, options) {
    const tab = tabById.get(message.tabId);
    if (tab === undefined) return { delivered: 0 };
    const targets =
      options?.frameId !== undefined ? [options.frameId] : [...tab.frameIds];
    const live = targets.filter((frameId) => injected.has(`${tab.id}:${frameId}`));
    for (const frameId of live) {
      // Answering is asynchronous in the browser too: the listener returns `undefined`
      // and the answer travels as its own message.
      void Promise.resolve()
        .then(() => answerOf(tab.id, frameId, message.message.op, message.message.args))
        .then(
          (value) => sendPageAnswer(frameId, { callId: message.message.callId, ok: true, value }),
          (error) =>
            sendPageAnswer(frameId, {
              callId: message.message.callId,
              ok: false,
              error: String(error?.message ?? error),
            }),
        );
    }
    return { delivered: live.length };
  }

  /** The callback of a `chrome.*` method, and the arguments in front of it. */
  function callbackTail(handler) {
    return (...args) => {
      const callback = args.pop();
      if (typeof callback !== "function") throw new Error("bc: stub called without a callback");
      handler(args, callback);
    };
  }

  const chrome = {
    runtime: {
      lastError: undefined,
      // The page's own send. In this realm there is no coordinator, so it answers the way
      // the real object does when nobody listens: no value and `lastError` set.
      sendMessage: (message, callback) => {
        chromeCalls.push({ kind: "runtime.sendMessage", message });
        chrome.runtime.lastError = {
          message: "Could not establish connection. Receiving end does not exist.",
        };
        callback?.();
        chrome.runtime.lastError = undefined;
      },
      onMessage: {
        addListener: (listener) => messageListeners.push(listener),
        removeListener: () => {},
      },
    },
    storage: {
      local: {
        get: callbackTail(([keys], callback) => {
          const requested = Array.isArray(keys) ? keys : Object.keys(keys ?? {});
          chromeCalls.push({ kind: "storage.get", keys: requested });
          const stored = {};
          for (const key of requested) if (key in store) stored[key] = store[key];
          callback(stored);
        }),
        set: callbackTail(([values], callback) => {
          chromeCalls.push({ kind: "storage.set", values: { ...values } });
          Object.assign(store, values);
          callback();
        }),
        remove: callbackTail(([key], callback) => {
          chromeCalls.push({ kind: "storage.remove", key });
          delete store[key];
          callback();
        }),
      },
    },
    windows: {
      getAll: callbackTail(([options = {}], callback) => {
        chromeCalls.push({ kind: "windows.getAll", options });
        callback(
          windowList.map((window) => ({
            ...window,
            tabs: tabList.filter((tab) => tab.windowId === window.id).map(asTab),
          })),
        );
      }),
      get: callbackTail(([windowId], callback) => {
        chromeCalls.push({ kind: "windows.get", windowId });
        const window = windowList.find((entry) => entry.id === windowId);
        if (window === undefined) {
          chrome.runtime.lastError = { message: "No window with id" };
          callback();
          chrome.runtime.lastError = undefined;
          return;
        }
        callback({ ...window });
      }),
      update: callbackTail(([windowId, update], callback) => {
        chromeCalls.push({ kind: "windows.update", windowId, update });
        const window = windowList.find((entry) => entry.id === windowId);
        if (update.focused === true) {
          for (const entry of windowList) entry.focused = entry.id === windowId;
        }
        callback(window === undefined ? undefined : { ...window });
      }),
    },
    tabs: {
      get: callbackTail(([tabId], callback) => {
        chromeCalls.push({ kind: "tabs.get", tabId });
        const tab = tabById.get(tabId);
        if (tab === undefined) {
          chrome.runtime.lastError = { message: "No tab with id" };
          callback();
          chrome.runtime.lastError = undefined;
          return;
        }
        callback(asTab(tab));
      }),
      create: callbackTail(([createProperties], callback) => {
        chromeCalls.push({ kind: "tabs.create", createProperties });
        const windowId = createProperties.windowId ?? windowList[0]?.id ?? 1;
        const tab = {
          id: nextTabId,
          windowId,
          url: createProperties.url ?? "about:newpage",
          title: "",
          status: "loading",
          active: createProperties.active === true,
          pinned: false,
          incognito: false,
          frameIds: [0],
        };
        nextTabId += 1;
        tabById.set(tab.id, tab);
        tabList.push(tab);
        callback(asTab(tab));
      }),
      update: callbackTail(([tabId, update], callback) => {
        chromeCalls.push({ kind: "tabs.update", tabId, update });
        const tab = tabById.get(tabId);
        if (tab === undefined) {
          chrome.runtime.lastError = { message: "No tab with id" };
          callback();
          chrome.runtime.lastError = undefined;
          return;
        }
        if (typeof update.url === "string") {
          tab.url = update.url;
          tab.status = "loading";
        }
        if (update.active === true) {
          for (const entry of tabList) {
            if (entry.windowId === tab.windowId) entry.active = entry.id === tabId;
          }
        }
        callback(asTab(tab));
      }),
      remove: callbackTail(([tabId], callback) => {
        chromeCalls.push({ kind: "tabs.remove", tabId });
        const tab = tabById.get(tabId);
        if (tab === undefined) {
          chrome.runtime.lastError = { message: "No tab with id" };
          callback();
          chrome.runtime.lastError = undefined;
          return;
        }
        tabById.delete(tabId);
        tabList.splice(tabList.indexOf(tab), 1);
        callback();
      }),
      sendMessage: callbackTail(([tabId, message, options], respond) => {
        // Chromium accepts both `(tabId, message, callback)` and
        // `(tabId, message, options, callback)`.
        const settings = options;
        chromeCalls.push({ kind: "tabs.sendMessage", tabId, message, options: settings });
        const { delivered } = deliver({ tabId, message }, settings);
        if (delivered === 0) {
          chrome.runtime.lastError = {
            message: "Could not establish connection. Receiving end does not exist.",
          };
          respond();
          chrome.runtime.lastError = undefined;
          return;
        }
        // Chromium closes the port on a frame that answers over `runtime.sendMessage`:
        // the response channel stays empty, the sentence is a rejection, and the answer
        // travels as its own message — which `deliver` has already scheduled.
        if (port.closesEarly === true) {
          sendMessageRejections.push({ tabId, op: message.op, options: settings, text: PORT_CLOSED_MESSAGE });
          chrome.runtime.lastError = { message: PORT_CLOSED_MESSAGE };
          respond();
          chrome.runtime.lastError = undefined;
          return;
        }
        respond();
      }),
      captureVisibleTab: callbackTail(([windowId, options], callback) => {
        captureCalls.push({ windowId, options });
        chromeCalls.push({ kind: "tabs.captureVisibleTab", windowId, options });
        if (capture.fails === true) {
          chrome.runtime.lastError = { message: "Failed to capture tab" };
          callback();
          chrome.runtime.lastError = undefined;
          return;
        }
        callback(capture.dataUrl ?? PIXEL_PNG_DATA_URL);
      }),
      onUpdated: {
        addListener: (listener) => tabUpdatedListeners.push(listener),
        removeListener: (listener) => {
          const index = tabUpdatedListeners.indexOf(listener);
          if (index !== -1) tabUpdatedListeners.splice(index, 1);
        },
      },
    },
    scripting: {
      executeScript: callbackTail(([details], callback) => {
        executeScriptCalls.push(details);
        chromeCalls.push({ kind: "scripting.executeScript", details });
        const tab = tabById.get(details.target?.tabId);
        if (tab === undefined) {
          chrome.runtime.lastError = { message: "No tab with id" };
          callback();
          chrome.runtime.lastError = undefined;
          return;
        }
        const targets = details.target.allFrames === true ? [...tab.frameIds] : [...details.target.frameIds];
        if (details.files !== undefined) {
          for (const frameId of targets) injected.add(`${tab.id}:${frameId}`);
          callback(
            injection.reportsNoFrame === true
              ? []
              : targets.map((frameId) => ({ frameId, result: undefined })),
          );
          return;
        }
        // A `func` injection runs the function in the page's world. Here that world is a
        // stub, so the function runs in this realm and reads this sandbox's `window`,
        // `location` and `document` — the test says what the page shows, the func says
        // what it makes of it.
        let result;
        try {
          result = details.func(...details.args);
        } catch (error) {
          result = Promise.reject(error);
        }
        void Promise.resolve(result).then(
          (value) => callback(targets.map((frameId) => ({ frameId, result: value }))),
          () => {
            chrome.runtime.lastError = { message: "The frame was removed" };
            callback();
            chrome.runtime.lastError = undefined;
          },
        );
      }),
    },
    webRequest: {
      onBeforeRequest: {
        addListener: (listener, filter) => webRequestListeners.push({ listener, filter }),
        removeListener: () => {},
      },
    },
    action: { onClicked: { addListener: () => {}, removeListener: () => {} } },
  };

  const sandbox = {
    chrome,
    WebSocket: socketFactory.WebSocket,
    navigator: {},
    location: { href: BRIDGE_URL },
    // The MAIN world of a `func` injection: a page root and the two DOM lookups `eval`
    // and the model read make. Their content is per case.
    window: capture.window ?? {},
    document: capture.document ?? { title: "", querySelectorAll: () => [], querySelector: () => null },
    URL,
    // `notReadableErrorForTab` reads the content type behind an `AbortController`; Node
    // has the class, so the stub needs no second implementation of it.
    AbortController,
    atob: (value) => Buffer.from(value, "base64").toString("binary"),
    fetch: async (url) => ({ ok: true, json: async () => ({ version: MANIFEST_VERSION }) }),
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
    console: captureConsole(consoleLines),
    Math,
  };
  const context = vm.createContext(sandbox);
  vm.runInContext(PROTOCOL_SOURCE, context, { filename: "chromium/protocol.js" });
  vm.runInContext(API_SOURCE, context, { filename: "chromium/api.js" });
  vm.runInContext(BRIDGE_SOURCE, context, { filename: "chromium/bridge.js" });

  const rig = {
    chrome,
    chromeCalls,
    clock,
    /** Every `tabs.sendMessage` the stub answered with `PORT_CLOSED_MESSAGE`. */
    sendMessageRejections,
    consoleLines,
    context,
    captureCalls,
    executeScriptCalls,
    sockets: socketFactory.instances,
    store,
    tabList,
    tabById,
    windows: windowList,
    webRequestListeners,
    /**
     * What the MAIN world holds: the address and the title the injected `func` reads.
     *
     * The real `eval` runs in the page's own world; here the bridge realm's `location`
     * and `document` stand in for it, and a case sets them before the call. Nothing else
     * of the page reaches those functions.
     */
    setPageWorld({ url, title, window: pageWindow } = {}) {
      if (typeof url === "string") sandbox.location.href = url;
      if (typeof title === "string") sandbox.document.title = title;
      if (pageWindow !== undefined) sandbox.window = pageWindow;
    },
    /** One frame changed: what the browser reports for a load that finished. */
    markTabLoaded(tabId, { url, title } = {}) {
      const tab = tabById.get(tabId);
      if (tab === undefined) throw new Error(`no tab ${tabId}`);
      if (typeof url === "string") tab.url = url;
      if (typeof title === "string") tab.title = title;
      tab.status = "complete";
      for (const listener of tabUpdatedListeners) listener(tabId, { status: "complete" }, asTab(tab));
    },
    /** Marks a tab's frames as running the page agent — what a `files` injection does. */
    markInjected(tabId) {
      const tab = tabById.get(tabId);
      for (const frameId of tab.frameIds) injected.add(`${tabId}:${frameId}`);
    },
    /** One observed `api/timedtext` request, as `webRequest` would report it. */
    emitWebRequest(details) {
      for (const { listener } of webRequestListeners) listener(details);
    },
    /** One `request` frame in, one `response` frame out. */
    ask(method, params) {
      const socket = rig.sockets.at(-1);
      if (socket === undefined) throw new Error("the page never dialled");
      requestId += 1;
      const id = requestId;
      const answer = socket.waitForResponse(id);
      socket.receive({ type: PROTOCOL.TYPES.REQUEST, id, method, params });
      return answer;
    },
  };

  // The handshake, because every case below it needs a welcome: the socket object is the
  // only target a response can travel on. The dial is a promise chain (settings, switch,
  // `open`), so the queue has to run before the socket exists.
  await settle(6);
  const socket = socketFactory.instances.at(-1);
  if (socket === undefined) throw new Error("the page never dialled");
  socket.open();
  socket.receive({ type: PROTOCOL.TYPES.WELCOME });
  await settle(2);

  return rig;
}

/** Lets the microtask queue run: a promise chain of `rounds` steps, resolved. */
export async function settle(rounds = 12) {
  for (let round = 0; round < rounds; round += 1) {
    await new Promise((resolve) => {
      setImmediate(resolve);
    });
  }
}

/** A tab that is already the agent tab: the store says so, the window list shows it. */
export function agentTab(tab) {
  return {
    status: "complete",
    title: "Example",
    url: "https://example.com/",
    active: false,
    ...tab,
  };
}
