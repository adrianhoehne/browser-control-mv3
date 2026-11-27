/**
 * The coordinator of the Chromium bridge tab, and the switch that decides whether there
 * is one (spec 76).
 *
 * `chromium/background.js` runs as a MV3 service worker: no socket, no timer, and a state
 * that starts from the store on every wake. What is tested here is that promise and its
 * four repair paths (the tab that is already there, the tab the operator closed, the tab
 * Chromium discarded, the tab that was navigated away), the startup wake, and the switch:
 * off by default, one click toggles, off says goodbye before the tab goes.
 *
 * The stubs model the parts of `tabs`/`windows`/`storage`/`action` the coordinator touches,
 * in the callback style Chromium uses — `chromium/api.js` always passes a callback and
 * turns `runtime.lastError` into a rejection, so a stub without callbacks would prove the
 * wrong API on both sides. The worker realm gets `chrome` and nothing else of the browser:
 * a leftover `browser.*` from the Firefox twin would fail loudly here instead of quietly
 * in a port.
 *
 * The `switch_…` case runs `chromium/bridge.js` in a second realm beside the worker, wired
 * through one message bus and one store. The socket is a stub, so the *frame order* is what
 * it proves — not a live connection.
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const PROTOCOL_SOURCE = await readFile(
  new URL("../chromium/protocol.js", import.meta.url),
  "utf8",
);
const API_SOURCE = await readFile(new URL("../chromium/api.js", import.meta.url), "utf8");
const COORDINATOR_SOURCE = await readFile(
  new URL("../chromium/background.js", import.meta.url),
  "utf8",
);
const PAGE_SOURCE = await readFile(new URL("../chromium/bridge.js", import.meta.url), "utf8");

const EXTENSION_ORIGIN = "chrome-extension://chromium-worker-test";
const BRIDGE_URL = `${EXTENSION_ORIGIN}/bridge.html`;
const TOKEN = "a-test-token";
const ENDPOINT = "ws://127.0.0.1:8110";
const WINDOW_ID = 101;
const ICON_OFFLINE = "icons/bridge-offline.png";
const TITLE_OFFLINE = "Browser Control — an, keine Verbindung zur Bridge";

/* ---------------------------------------------------------------- stubs */

function captureConsole(lines, side) {
  const append = (level) => (...args) => lines.push({ side, level, text: args.join(" ") });
  return { log: append("log"), warn: append("warn"), error: append("error"), info: append("info") };
}

/**
 * One fake browser for both realms.
 *
 * Every model answers in the callback style of the documented API and sets
 * `runtime.lastError` where the real one would — that is the only way `api.js` sees a
 * failure at all. Calls and events land in one ordered log, which is what the goodbye case
 * asserts against: a goodbye that arrives after the tab is gone is exactly the bug.
 */
function createBrowser({ storage = {}, windows = [], tabs = [] } = {}) {
  const windowById = new Map(
    windows.map((window) => [
      window.id,
      { type: "normal", incognito: false, focused: false, ...window },
    ]),
  );
  const tabById = new Map(tabs.map((tab) => [tab.id, { pinned: false, discarded: false, ...tab }]));
  const store = { ...storage };
  const log = [];
  const messageListeners = [];
  const removedListeners = [];
  const updatedListeners = [];
  const startupListeners = [];
  const clickListeners = [];
  let nextTabId = 900;
  let nextWindowId = 500;
  let socket = null;

  function record(entry) {
    log.push(entry);
  }

  function callsTo(side, kind) {
    return log.filter((entry) => entry.side === side && entry.kind === kind);
  }

  function tabStore() {
    return tabById;
  }

  function requireWindow(windowId) {
    const window = windowById.get(windowId);
    assert.notEqual(window, undefined, `no window ${windowId} in the harness`);
    return window;
  }

  function addTab({ url, windowId, pinned = false }) {
    requireWindow(windowId);
    const tab = { id: nextTabId, windowId, url, pinned, discarded: false, active: false };
    nextTabId += 1;
    tabById.set(tab.id, tab);
    return tab;
  }

  function removeTab(tabId) {
    const tab = tabById.get(tabId);
    if (tab === undefined) throw new Error(`tabs.remove: no tab ${tabId}`);
    tabById.delete(tabId);
    for (const listener of removedListeners) {
      listener(tabId, { windowId: tab.windowId, isWindowClosing: false });
    }
  }

  /** What the operator does: close *our* tab. */
  function closeTab(tabId) {
    removeTab(tabId);
  }

  /** What Chromium does under memory pressure: the page is unloaded, the tab stays. */
  function discardTab(tabId) {
    const tab = tabById.get(tabId);
    assert.notEqual(tab, undefined, `no tab ${tabId} to discard`);
    tab.discarded = true;
    for (const listener of updatedListeners) listener(tabId, { discarded: true }, { ...tab });
  }

  /** What the operator does to a pinned tab: navigate it somewhere else. */
  function navigateTab(tabId, url) {
    const tab = tabById.get(tabId);
    assert.notEqual(tab, undefined, `no tab ${tabId} to navigate`);
    tab.url = url;
    for (const listener of updatedListeners) listener(tabId, { url }, { ...tab });
  }

  function fireStartup() {
    for (const listener of startupListeners) listener();
  }

  function clickToolbar() {
    for (const listener of clickListeners) listener({ id: 1 });
  }

  /**
   * One extension context answering another — the way `runtime.sendMessage` behaves.
   *
   * Chromium delivers the answer of the *first* listener that has one, and a listener that
   * answers nothing is not an answer. `true` keeps the channel open for `sendResponse`,
   * which is the style `bridge.js` uses for the goodbye.
   */
  function deliverMessage(from, message, callback, { tabId = null } = {}) {
    const receiver = messageListeners.find((entry) => entry.side !== from);
    if ((tabId !== null && !tabById.has(tabId)) || receiver === undefined) {
      // No callback here: the caller has to set `lastError` *before* it runs, because
      // `api.js` reads that error inside the callback.
      return "Could not establish connection. Receiving end does not exist.";
    }
    let answered = false;
    const sendResponse = (answer) => {
      if (answered) return;
      answered = true;
      callback(answer);
    };
    const returned = receiver.listener(
      message,
      { id: EXTENSION_ORIGIN, tab: { id: tabId } },
      sendResponse,
    );
    if (returned === true) return undefined;
    sendResponse(returned);
    return undefined;
  }

  /** The API surface one extension context sees. `side` is `"worker"` or `"page"`. */
  function chromeFor(side) {
    const chrome = {
      runtime: {
        lastError: undefined,
        getManifest: () => ({ version: "0.8.0", manifest_version: 3 }),
        sendMessage: (message, callback) => {
          record({ side, kind: "runtime.sendMessage", message });
          const failure = deliverMessage(side, message, callback);
          if (failure === undefined) return;
          // The real object answers with no value and sets `lastError` for exactly the
          // duration of the callback — that is how `api.js` turns it into a rejection.
          chrome.runtime.lastError = { message: failure };
          callback();
          chrome.runtime.lastError = undefined;
        },
        onMessage: { addListener: (listener) => messageListeners.push({ side, listener }) },
        onStartup: { addListener: (listener) => startupListeners.push(listener) },
      },
      storage: {
        local: {
          get: (keys, callback) => {
            const requested = Array.isArray(keys) ? keys : Object.keys(keys ?? {});
            record({ side, kind: "storage.get", keys: requested });
            const stored = {};
            for (const key of requested) {
              if (key in store) stored[key] = store[key];
            }
            callback(stored);
          },
          set: (values, callback) => {
            record({ side, kind: "storage.set", values: { ...values } });
            Object.assign(store, values);
            callback();
          },
        },
      },
      tabs: {
        query: (query, callback) => {
          record({ side, kind: "tabs.query", query });
          assert.deepEqual(Object.keys(query), [], "the coordinator queries every tab");
          callback([...tabById.values()].map((tab) => ({ ...tab })));
        },
        create: (properties, callback) => {
          record({ side, kind: "tabs.create", properties });
          const tab = addTab(properties);
          callback({ ...tab });
        },
        get: (tabId, callback) => {
          record({ side, kind: "tabs.get", tabId });
          const tab = tabById.get(tabId);
          if (tab === undefined) {
            chrome.runtime.lastError = { message: `No tab with id: ${tabId}.` };
            callback();
            chrome.runtime.lastError = undefined;
            return;
          }
          callback({ ...tab });
        },
        remove: (tabId, callback) => {
          record({ side, kind: "tabs.remove", tabId });
          removeTab(tabId);
          callback();
        },
        reload: (tabId, callback) => {
          record({ side, kind: "tabs.reload", tabId });
          const tab = tabById.get(tabId);
          if (tab === undefined) {
            chrome.runtime.lastError = { message: `No tab with id: ${tabId}.` };
            callback();
            chrome.runtime.lastError = undefined;
            return;
          }
          tab.discarded = false;
          callback();
        },
        sendMessage: (tabId, message, callback) => {
          record({ side, kind: "tabs.sendMessage", tabId, message });
          const failure = deliverMessage(side, message, callback, { tabId });
          if (failure === undefined) return;
          chrome.runtime.lastError = { message: failure };
          callback();
          chrome.runtime.lastError = undefined;
        },
        onRemoved: { addListener: (listener) => removedListeners.push(listener) },
        onUpdated: { addListener: (listener) => updatedListeners.push(listener) },
      },
      windows: {
        get: (windowId, callback) => {
          record({ side, kind: "windows.get", windowId });
          const window = windowById.get(windowId);
          if (window === undefined) {
            chrome.runtime.lastError = { message: `No window with id: ${windowId}.` };
            callback();
            chrome.runtime.lastError = undefined;
            return;
          }
          callback({ ...window });
        },
        getAll: (callback) => {
          record({ side, kind: "windows.getAll" });
          callback([...windowById.values()].map((window) => ({ ...window })));
        },
        create: (callback) => {
          record({ side, kind: "windows.create" });
          const id = nextWindowId;
          nextWindowId += 1;
          windowById.set(id, { id, type: "normal", incognito: false, focused: true });
          const blank = addTab({ url: "chrome://newtab/", windowId: id });
          callback({ id, tabs: [{ ...blank }] });
        },
      },
      action: {
        setIcon: (details, callback) => {
          record({ side, kind: "action.setIcon", details });
          callback();
        },
        setTitle: (details, callback) => {
          record({ side, kind: "action.setTitle", details });
          callback();
        },
        onClicked: { addListener: (listener) => clickListeners.push(listener) },
      },
    };
    return chrome;
  }

  /** A timer queue instead of a real clock: the page's backoff must never fire on its own. */
  function createTimerStub(side) {
    const scheduled = [];
    return {
      setTimeout: (callback, delayMs) => {
        scheduled.push({ callback, delayMs, cancelled: false });
        record({ side, kind: "timer.set", delayMs });
        return scheduled.length;
      },
      clearTimeout: (id) => {
        const entry = scheduled[id - 1];
        if (entry !== undefined) entry.cancelled = true;
      },
      pendingDelays: () => scheduled.filter((entry) => !entry.cancelled).map((entry) => entry.delayMs),
    };
  }

  /**
   * The socket of the bridge page: records what goes on the wire and when.
   *
   * The frames land in the same ordered log as the tabs and the store, so "goodbye before
   * the tab goes" is a comparison of two indexes and not a claim.
   */
  function createSocket(options = {}) {
    const listeners = new Map();
    const stub = {
      url: options.url,
      readyState: 0,
      sent: [],
      closeCalls: [],
      addEventListener: (type, listener) => {
        const list = listeners.get(type) ?? [];
        list.push(listener);
        listeners.set(type, list);
      },
      send: (raw) => {
        assert.equal(stub.readyState, 1, "send on a socket that is not open");
        const message = JSON.parse(raw);
        stub.sent.push(message);
        record({ side: "page", kind: "socket.send", message });
      },
      close: (code) => {
        stub.closeCalls.push(code);
        stub.readyState = 3;
        record({ side: "page", kind: "socket.close", code });
        emit("close", { code });
      },
    };

    function emit(type, event) {
      for (const listener of listeners.get(type) ?? []) listener(event);
    }

    stub.open = () => {
      stub.readyState = 1;
      record({ side: "page", kind: "socket.open" });
      emit("open", {});
    };
    stub.receive = (message) => emit("message", { data: JSON.stringify(message) });
    return stub;
  }

  return {
    callsTo,
    chromeFor,
    clickToolbar,
    closeTab,
    createSocket,
    createTimerStub,
    discardTab,
    fireStartup,
    log,
    navigateTab,
    socket: () => socket,
    store,
    tabStore,
    rememberSocket: (value) => {
      socket = value;
    },
  };
}

async function settle(rounds = 8) {
  for (let round = 0; round < rounds; round += 1) {
    await new Promise((resolve) => {
      setImmediate(resolve);
    });
  }
}

/**
 * Loads the worker the way the manifest does: `importScripts` brings `protocol.js` and
 * `api.js` first, then the coordinator itself runs.
 */
function startWorker(browser) {
  const consoleLines = [];
  const sandbox = {
    chrome: browser.chromeFor("worker"),
    // The worker's own script URL. `bridge.html` is resolved against it, which is what
    // `runtime.getURL` would say without the synchronous call.
    location: { href: `${EXTENSION_ORIGIN}/background.js` },
    URL,
    console: captureConsole(consoleLines, "worker"),
  };
  const context = vm.createContext(sandbox);
  sandbox.importScripts = (...names) => {
    for (const name of names) {
      const source = name === "protocol.js" ? PROTOCOL_SOURCE : API_SOURCE;
      vm.runInContext(source, context, { filename: `chromium/${name}` });
    }
  };
  vm.runInContext(COORDINATOR_SOURCE, context, { filename: "chromium/background.js" });
  return { context, consoleLines };
}

/** Loads the bridge page of the tab that already exists. */
function startPage(browser, { timer, navigatorStub = {} } = {}) {
  const consoleLines = [];
  const sandbox = {
    chrome: browser.chromeFor("page"),
    WebSocket: function WebSocket(url) {
      const socket = browser.createSocket({ url });
      browser.rememberSocket(socket);
      return socket;
    },
    navigator: navigatorStub,
    location: { href: BRIDGE_URL },
    URL,
    fetch: async () => ({ ok: true, json: async () => ({ version: "0.8.0" }) }),
    setTimeout: timer.setTimeout,
    clearTimeout: timer.clearTimeout,
    console: captureConsole(consoleLines, "page"),
    Math,
  };
  const context = vm.createContext(sandbox);
  vm.runInContext(PROTOCOL_SOURCE, context, { filename: "chromium/protocol.js" });
  vm.runInContext(API_SOURCE, context, { filename: "chromium/api.js" });
  vm.runInContext(PAGE_SOURCE, context, { filename: "chromium/bridge.js" });
  return { context, consoleLines };
}

const ONE_WINDOW = [{ id: WINDOW_ID, type: "normal", incognito: false, focused: true }];

/* ---------------------------------------------------------------- cases */

test("chromiumWorker_shouldOpenExactlyOnePinnedBridgeTab", async () => {
  const browser = createBrowser({
    storage: { bridgeEnabled: true },
    windows: ONE_WINDOW,
  });
  const worker = startWorker(browser);
  await settle();

  const created = browser.callsTo("worker", "tabs.create");
  assert.equal(created.length, 1, "one tab, not one per listener");
  assert.equal(created[0].properties.url, BRIDGE_URL);
  assert.equal(created[0].properties.pinned, true, "pinned in the same call, never after");
  assert.equal(created[0].properties.windowId, WINDOW_ID);

  // The socket belongs to the page, and the page has not answered yet: the third icon
  // state — on, no connection — is the honest one.
  const icons = browser.callsTo("worker", "action.setIcon");
  assert.deepEqual(
    icons.map((call) => call.details.path),
    [ICON_OFFLINE],
    "a fresh tab paints the offline icon exactly once",
  );
  const titles = browser.callsTo("worker", "action.setTitle");
  assert.equal(titles.at(-1).details.title, TITLE_OFFLINE);
  assert.deepEqual(
    worker.consoleLines.filter((line) => line.level === "error"),
    [],
    "a start without a page is not an error",
  );
});

test("chromiumWorker_shouldRebuildTheTabAfterTheOperatorClosedIt", async () => {
  const browser = createBrowser({
    storage: { bridgeEnabled: true },
    windows: ONE_WINDOW,
  });
  startWorker(browser);
  await settle();

  const first = browser.callsTo("worker", "tabs.create")[0];
  assert.notEqual(first, undefined, "the first tab was never created");
  const firstTabId = [...browser.tabStore().keys()][0];
  assert.notEqual(firstTabId, undefined);

  browser.closeTab(firstTabId);
  await settle();

  const created = browser.callsTo("worker", "tabs.create");
  assert.equal(created.length, 2, "the closed tab is replaced, not multiplied");
  assert.equal(created[1].properties.pinned, true);
  assert.equal(browser.tabStore().size, 1, "one bridge tab, never two");
});

test("chromiumWorker_shouldReloadTheTabAfterItWasDiscarded", async () => {
  const browser = createBrowser({
    storage: { bridgeEnabled: true },
    windows: ONE_WINDOW,
  });
  startWorker(browser);
  await settle();

  const tabId = [...browser.tabStore().keys()][0];
  browser.discardTab(tabId);
  await settle();

  const reloaded = browser.callsTo("worker", "tabs.reload");
  assert.deepEqual(
    reloaded.map((call) => call.tabId),
    [tabId],
    "the discarded tab is reloaded in place",
  );
  assert.equal(browser.callsTo("worker", "tabs.create").length, 1, "no second tab");
  assert.equal(browser.callsTo("worker", "tabs.remove").length, 0, "and nothing is closed");
});

test("chromiumWorker_shouldReplaceTheTabThatWasNavigatedAway", async () => {
  const browser = createBrowser({
    storage: { bridgeEnabled: true },
    windows: ONE_WINDOW,
  });
  startWorker(browser);
  await settle();

  const tabId = [...browser.tabStore().keys()][0];
  browser.navigateTab(tabId, "https://example.org/");
  await settle();

  assert.deepEqual(
    browser.callsTo("worker", "tabs.remove").map((call) => call.tabId),
    [tabId],
    "a pinned tab the operator navigated away from is closed",
  );
  const created = browser.callsTo("worker", "tabs.create");
  assert.equal(created.length, 2, "and replaced by one new tab");
  assert.equal(created[1].properties.url, BRIDGE_URL);
  assert.equal(browser.tabStore().size, 1);
});

test("chromiumWorker_shouldRebuildTheTabOnStartup", async () => {
  // The worker was started while the switch was off, so its first start built nothing.
  const browser = createBrowser({
    storage: { bridgeEnabled: false },
    windows: ONE_WINDOW,
  });
  startWorker(browser);
  await settle();
  assert.equal(browser.callsTo("worker", "tabs.create").length, 0, "off means no tab");

  // The operator switched on in the options page; the next browser start is `onStartup`.
  browser.store.bridgeEnabled = true;
  browser.fireStartup();
  await settle();

  const created = browser.callsTo("worker", "tabs.create");
  assert.equal(created.length, 1, "the startup wake builds exactly one tab");
  assert.equal(created[0].properties.pinned, true);
  assert.equal(browser.tabStore().size, 1);
});

test("chromiumWorker_shouldSayGoodbyeBeforeTheTabGoesAway", async () => {
  const browser = createBrowser({
    storage: { bridgeEnabled: true, endpoint: ENDPOINT, token: TOKEN },
    windows: ONE_WINDOW,
  });
  startWorker(browser);
  await settle();

  const tabId = [...browser.tabStore().keys()][0];
  const timer = browser.createTimerStub("page");
  const page = startPage(browser, { timer });
  await settle();

  const socket = browser.socket();
  assert.notEqual(socket, undefined, "the bridge page did not dial");
  socket.open();
  await settle();
  assert.deepEqual(
    socket.sent.map((frame) => frame.type),
    ["hello"],
    "the page introduced itself before the switch was touched",
  );

  browser.clickToolbar();
  await settle();

  assert.deepEqual(
    socket.sent.map((frame) => frame.type),
    ["hello", "goodbye"],
    "the farewell frame left before the socket closed",
  );
  assert.deepEqual(socket.closeCalls, [1000], "RFC 6455's normal closure, not 1006");

  const goodbyeAt = browser.log.findIndex(
    (entry) => entry.kind === "socket.send" && entry.message.type === "goodbye",
  );
  const closedAt = browser.log.findIndex((entry) => entry.kind === "socket.close");
  const removedAt = browser.log.findIndex((entry) => entry.kind === "tabs.remove");
  const storedAt = browser.log.findIndex(
    (entry) => entry.kind === "storage.set" && entry.values.bridgeEnabled === false,
  );
  assert.ok(goodbyeAt < closedAt, "the frame goes first, the close after it");
  assert.ok(closedAt < removedAt, "the tab waits for the page's answer");
  assert.ok(removedAt < storedAt, "the store is written last, as the last word");
  assert.equal(browser.store.bridgeEnabled, false);
  assert.equal(browser.tabStore().size, 0);
  assert.equal(browser.callsTo("worker", "tabs.create").length, 1, "off builds no successor");
  assert.equal(timer.pendingDelays().length, 0, "a farewell is not a lost connection");
  assert.deepEqual(
    page.consoleLines.filter((line) => line.level === "error"),
    [],
    "the page that had no receiver for its report logged no error",
  );
});
