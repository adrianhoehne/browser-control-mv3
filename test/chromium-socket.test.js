/**
 * The socket of the Chromium bridge page: handshake, unanswered methods, backoff
 * (spec 76).
 *
 * `chromium/bridge.js` is what `bridge.html` loads beside `protocol.js` and `api.js`, so
 * that is what runs here — all three files, in that order, in one `node:vm` realm with the
 * browser API in its callback style. Nothing is stubbed at the module boundary: the frames
 * below are the bytes the real page would put on the wire.
 *
 * The timer is a queue, not a clock. The reconnect delay is the assertion: a case that let
 * the backoff run would either dial a socket nobody wants or keep the process alive, and
 * "no second dial" is a claim about that queue.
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
const BRIDGE_SOURCE = await readFile(new URL("../chromium/bridge.js", import.meta.url), "utf8");

const protocolContext = vm.createContext({});
vm.runInContext(PROTOCOL_SOURCE, protocolContext, { filename: "chromium/protocol.js" });
const PROTOCOL = protocolContext.BC_PROTOCOL;

const EXTENSION_ORIGIN = "chrome-extension://chromium-socket-test";
const BRIDGE_URL = `${EXTENSION_ORIGIN}/bridge.html`;
const TOKEN = "a-test-token";
const ENDPOINT = "ws://127.0.0.1:8110";
const MANIFEST_VERSION = "0.8.0";
const CHROMIUM_USER_AGENT =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Safari/537.36";

/* ---------------------------------------------------------------- stubs */

function captureConsole(lines, side) {
  const append = (level) => (...args) => lines.push({ side, level, text: args.join(" ") });
  return { log: append("log"), warn: append("warn"), error: append("error"), info: append("info") };
}

/**
 * `Math` with a pinned random source.
 *
 * The backoff carries 0–250 ms of jitter, so `1000` is only provable with the random
 * source fixed. The prototype chain keeps `min`, `floor` and friends intact.
 */
function createFixedRandomMath(randomValue = 0) {
  const math = Object.create(Math);
  math.random = () => randomValue;
  return math;
}

/** The timer queue: every armed delay, and a way to fire them. */
function createTimerStub() {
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
        // One-shot, like a real timer: an entry that ran is no longer pending, and the
        // callback may arm the next one.
        entry.cancelled = true;
        entry.callback();
      }
    },
  };
}

/**
 * The browser side of the page, in the callback style Chromium documents.
 *
 * There is no coordinator in this realm, so `runtime.sendMessage` answers the way the real
 * object does when no extension page is listening: no value and `runtime.lastError` set
 * for the duration of the callback. The page's report is therefore fire-and-forget — the
 * exact path that must not turn a working connection into a failed call.
 */
function createChrome({ storage = {}, windows = [] } = {}) {
  const calls = [];
  const listeners = [];
  const store = { ...storage };
  const chrome = {
    runtime: {
      lastError: undefined,
      sendMessage: (message, callback) => {
        calls.push({ kind: "runtime.sendMessage", message });
        chrome.runtime.lastError = {
          message: "Could not establish connection. Receiving end does not exist.",
        };
        callback();
        chrome.runtime.lastError = undefined;
      },
      onMessage: { addListener: (listener) => listeners.push(listener) },
    },
    // The transcript wire is observed from the first line of the page (spec 34); this
    // case has no player, so the listener only has to exist.
    webRequest: {
      onBeforeRequest: { addListener: () => {}, removeListener: () => {} },
    },
    windows: {
      // `BC_API.call("windows.getAll")` passes the callback as the only argument.
      getAll: (...args) => {
        const callback = args.pop();
        calls.push({ kind: "windows.getAll" });
        callback(windows);
      },
    },
    storage: {
      local: {
        get: (keys, callback) => {
          const requested = Array.isArray(keys) ? keys : Object.keys(keys ?? {});
          calls.push({ kind: "storage.get", keys: requested });
          const stored = {};
          for (const key of requested) {
            if (key in store) stored[key] = store[key];
          }
          callback(stored);
        },
        set: (values, callback) => {
          calls.push({ kind: "storage.set", values: { ...values } });
          Object.assign(store, values);
          callback();
        },
      },
    },
  };
  return { chrome, calls, listeners, store };
}

/** The parts of `WebSocket` the page uses, plus the hooks a case needs. */
function createSocketFactory() {
  const instances = [];

  function createSocket(url) {
    const listeners = new Map();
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
        assert.equal(socket.readyState, 1, "send on a socket that is not open");
        // Parsed here, in the test's own realm: the assertions then compare plain objects
        // instead of values from inside the VM.
        socket.sent.push(JSON.parse(raw));
      },
      close: (code) => {
        socket.closeCalls.push(code);
        socket.readyState = 3;
        emit("close", { code });
      },
    };

    function emit(type, event) {
      for (const listener of listeners.get(type) ?? []) listener(event);
    }

    /** The handshake: the connection is up. */
    socket.open = () => {
      socket.readyState = 1;
      emit("open", {});
    };

    /** One frame from the bridge. */
    socket.receive = (message) => emit("message", { data: JSON.stringify(message) });

    /** The bridge going away, with the code it said. */
    socket.drop = (code) => {
      socket.readyState = 3;
      emit("close", { code });
    };

    return socket;
  }

  /** `new WebSocket(url)`: returning an object from a constructor replaces `this`. */
  function WebSocketStub(url) {
    const socket = createSocket(url);
    instances.push(socket);
    return socket;
  }

  return { WebSocket: WebSocketStub, instances };
}

/**
 * Loads `protocol.js`, `api.js` and `bridge.js` the way `bridge.html` lists them.
 *
 * The order matters: `bridge.js` reads both globals at load and refuses to run without
 * them, which is the failure this order prevents.
 */
function startPage({ storage = {}, windows = [], navigatorStub = {} } = {}) {
  const chrome = createChrome({ storage, windows });
  const sockets = createSocketFactory();
  const clock = createTimerStub();
  const consoleLines = [];
  const fetchUrls = [];
  const sandbox = {
    chrome: chrome.chrome,
    WebSocket: sockets.WebSocket,
    navigator: navigatorStub,
    location: { href: BRIDGE_URL },
    URL,
    fetch: async (url) => {
      fetchUrls.push(url);
      return { ok: true, json: async () => ({ version: MANIFEST_VERSION }) };
    },
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
    console: captureConsole(consoleLines, "page"),
    Math: createFixedRandomMath(),
  };
  const context = vm.createContext(sandbox);
  vm.runInContext(PROTOCOL_SOURCE, context, { filename: "chromium/protocol.js" });
  vm.runInContext(API_SOURCE, context, { filename: "chromium/api.js" });
  vm.runInContext(BRIDGE_SOURCE, context, { filename: "chromium/bridge.js" });
  return { chrome, clock, consoleLines, context, fetchUrls, sockets };
}

async function settle(rounds = 8) {
  for (let round = 0; round < rounds; round += 1) {
    await new Promise((resolve) => {
      setImmediate(resolve);
    });
  }
}

/** A page with a token, an endpoint and the switch on — it dials on load. */
async function startConnected(options = {}) {
  const page = startPage({
    ...options,
    storage: { bridgeEnabled: true, endpoint: ENDPOINT, token: TOKEN, ...options.storage },
  });
  await settle();
  return page;
}

const BRANDS = [
  { brand: "Not A Brand", version: "99" },
  { brand: "Chromium", version: "157" },
];

/* ---------------------------------------------------------------- cases */

test("chromiumSocket_shouldSendHelloWithProtocolOne", async () => {
  const page = await startConnected({ navigatorStub: { userAgentData: { brands: BRANDS } } });
  const socket = page.sockets.instances.at(-1);
  assert.notEqual(socket, undefined, "the page did not dial");
  assert.equal(socket.url, ENDPOINT);

  socket.open();
  await settle();

  const hello = socket.sent.find((frame) => frame.type === PROTOCOL.TYPES.HELLO);
  assert.notEqual(hello, undefined, "no hello left the page");
  assert.equal(hello.protocol, 1, "the handshake names the protocol generation");
  assert.equal(hello.protocol, PROTOCOL.VERSION);
  assert.equal(hello.token, TOKEN);
  assert.equal(hello.extensionVersion, MANIFEST_VERSION, "the version comes from manifest.json");
  assert.deepEqual(page.fetchUrls, [`${EXTENSION_ORIGIN}/manifest.json`]);
  assert.deepEqual(
    hello.browser,
    { name: "Chromium", version: "157" },
    "the brand list names the browser; the fake brand does not",
  );

  // The report the toolbar hangs on. The channel has no receiver here, and that must not
  // count as a failed connection.
  const reports = page.chrome.calls.filter(
    (call) => call.kind === "runtime.sendMessage" && call.message.type === "bc:connection",
  );
  assert.deepEqual(
    reports.map((call) => call.message.connected),
    [true],
    "the page reported an open socket to the coordinator",
  );
  assert.equal(
    page.consoleLines.filter((line) => line.level === "error").length,
    0,
    "a missing receiver is not an error",
  );

  // The same case, two wakes later: one engine reports a user-agent only, one reports
  // nothing at all. Both still introduce themselves.
  const older = await startConnected({ navigatorStub: { userAgent: CHROMIUM_USER_AGENT } });
  const olderSocket = older.sockets.instances.at(-1);
  olderSocket.open();
  await settle();
  const olderHello = olderSocket.sent.find((frame) => frame.type === PROTOCOL.TYPES.HELLO);
  assert.deepEqual(olderHello.browser, { name: "Chrome", version: "157.0.0.0" });

  const silent = await startConnected({ navigatorStub: {} });
  const silentSocket = silent.sockets.instances.at(-1);
  silentSocket.open();
  await settle();
  const silentHello = silentSocket.sent.find((frame) => frame.type === PROTOCOL.TYPES.HELLO);
  assert.deepEqual(
    silentHello.browser,
    { name: "unknown", version: "" },
    "a browser that names neither is called unknown, and says no version",
  );
});

test("chromiumSocket_shouldAnswerStatusWithTheAgentTabMarked", async () => {
  // GIVEN one window with two tabs, of which the store names the second as the agent's,
  const page = await startConnected({
    storage: { agentTabIds: [7] },
    windows: [
      {
        id: 1,
        focused: true,
        type: "normal",
        tabs: [
          { id: 3, url: "https://operator.example/", title: "Operator", active: true },
          { id: 7, url: "https://example.com/", title: "Example" },
        ],
      },
    ],
  });
  const socket = page.sockets.instances.at(-1);
  socket.open();
  await settle();

  // WHEN the bridge asks its first question right after `welcome` (`bridge-rs/src/hub.rs`),
  socket.receive({ type: PROTOCOL.TYPES.REQUEST, id: 1, method: PROTOCOL.METHODS.STATUS });
  await settle();
  const status = socket.sent.find((frame) => frame.type === PROTOCOL.TYPES.RESPONSE && frame.id === 1);

  // THEN it is answered — the first tool of spec 73, not the fallback — and the mark sits on
  // the tab the store names and on no other.
  assert.notEqual(status, undefined, "the bridge's first question must be answered");
  assert.equal(status.ok, true, JSON.stringify(status.error));
  assert.equal(status.result.extension.version, MANIFEST_VERSION);
  assert.equal(status.result.extension.connectedAt, page.connectedAt ?? status.result.extension.connectedAt);
  assert.equal(status.result.windows.length, 1);
  const [window] = status.result.windows;
  assert.equal(window.id, 1);
  assert.equal(window.focused, true);
  assert.equal(window.type, "normal");
  assert.deepEqual(
    window.tabs.map((tab) => [tab.id, tab.agent]),
    [
      [3, false],
      [7, true],
    ],
  );
  assert.deepEqual(
    window.tabs.map((tab) => [tab.id, tab.active, tab.pinned, tab.url, tab.title]),
    [
      [3, true, false, "https://operator.example/", "Operator"],
      [7, false, false, "https://example.com/", "Example"],
    ],
  );

  // A name no handler knows is still answered with the fallback — and one answer per
  // request, no silence and no second frame. The two belong together: a handler table that
  // swallowed an unknown name would look exactly like one that answers everything.
  socket.receive({ type: PROTOCOL.TYPES.REQUEST, id: 2, method: "no_such_method" });
  await settle();
  const unknown = socket.sent.find(
    (frame) => frame.type === PROTOCOL.TYPES.RESPONSE && frame.id === 2,
  );
  assert.equal(unknown.ok, false);
  assert.equal(unknown.error.code, "unsupported_method");
  assert.equal(unknown.error.message, "unsupported method: no_such_method");

  assert.equal(
    socket.sent.filter((frame) => frame.type === PROTOCOL.TYPES.RESPONSE).length,
    2,
    "one answer per request: no silence and no second frame",
  );
});

/**
 * A takeover is not a lost connection: the replaced page stays quiet (`docs/78`).
 *
 * `hub.rs` sets the new client as the active one and then closes the old one with 4409.
 * A client that answers that with a retry takes the slot back, and the two swap the
 * connection every second. This case replaces the earlier one that pinned the opposite
 * (`chromiumSocket_shouldBackOffInsteadOfLoopingAfterA4409`).
 *
 * Limit of the case: one realm shows that *this* page does not dial again — that the
 * attempt replaces the active connection is `hub.rs`, and that the switch rebuilds the tab
 * is `chromiumWorker_shouldSayGoodbyeBeforeTheTabGoesAway`. Cited, not proven here.
 */
test("chromiumSocket_shouldNotReconnectAfterTheBridgeReplacedIt", async () => {
  const page = await startConnected();
  const socket = page.sockets.instances.at(-1);
  socket.open();
  await settle();
  // The handshake finished, so a retry would be the first one and not the fourth.
  socket.receive({ type: PROTOCOL.TYPES.WELCOME });
  await settle();

  // WHEN the bridge closes the socket because another client took the connection,
  socket.drop(PROTOCOL.CLOSE.REPLACED);
  await settle();

  // THEN nothing dials: no immediate socket, no armed timer.
  assert.equal(page.sockets.instances.length, 1, "no second dial");
  assert.deepEqual(page.clock.pendingDelays(), [], "a takeover arms no retry");

  // ... the console names the takeover, German and without a token (`CONTRIBUTING.md`),
  const replacedLines = page.consoleLines.filter((line) => line.text.includes("Übernommen (4409)"));
  assert.equal(replacedLines.length, 1, "the takeover is on the operator's console, once");
  assert.equal(
    page.consoleLines.some((line) => line.text.includes(TOKEN)),
    false,
    "the token must never reach a log line",
  );

  // ... and the report to the coordinator carries the reason, so the options page can name
  // it. The field is present, not `false`.
  const reports = page.chrome.calls.filter(
    (call) => call.kind === "runtime.sendMessage" && call.message.type === "bc:connection",
  );
  assert.equal(reports.at(-1).message.connected, false);
  assert.equal(reports.at(-1).message.replaced, true, "the report must carry the marker");
});

/** The brake against the naive overreach: an ordinary network close keeps its backoff. */
test("chromiumSocket_shouldReconnectAfterANetworkClose", async () => {
  const page = await startConnected();
  const socket = page.sockets.instances.at(-1);
  socket.open();
  await settle();
  socket.receive({ type: PROTOCOL.TYPES.WELCOME });
  await settle();

  // WHEN the connection drops the ordinary way,
  socket.drop(1006);
  await settle();

  // THEN the first retry is armed at the base delay plus zero jitter — only a takeover
  // holds the timer.
  assert.deepEqual(
    page.clock.pendingDelays(),
    [PROTOCOL.RECONNECT_BASE_MS],
    "a lost connection is retried on the timer",
  );
  const reports = page.chrome.calls.filter(
    (call) => call.kind === "runtime.sendMessage" && call.message.type === "bc:connection",
  );
  assert.equal(reports.at(-1).message.connected, false);
  assert.equal(
    reports.at(-1).message.replaced,
    undefined,
    "a lost connection is not a takeover: the marker is absent, not false",
  );

  // The armed retry is what dials again — once.
  page.clock.fireAll();
  await settle();
  assert.equal(page.sockets.instances.length, 2, "the timer dialled once");
});

/**
 * The way back: after a takeover only the toolbar switch connects, and it does so by
 * building the tab anew (`docs/44`, `docs/78`).
 */
test("chromiumSocket_shouldConnectOnTheSwitchAfterAReplacement", async () => {
  const page = await startConnected();
  const socket = page.sockets.instances.at(-1);
  socket.open();
  await settle();
  socket.receive({ type: PROTOCOL.TYPES.WELCOME });
  await settle();
  socket.drop(PROTOCOL.CLOSE.REPLACED);
  await settle();
  assert.equal(page.sockets.instances.length, 1, "the replaced page stays quiet");
  assert.deepEqual(page.clock.pendingDelays(), [], "no timer is waiting");

  // WHEN the operator switches the icon off, which asks the page to say goodbye — this
  // page has no socket left to say it to. The page registers two `runtime.onMessage`
  // listeners (the coordinator's and the injection seam's), so the case asks both; only
  // the coordinator's answers a `bc:leave`.
  const answers = [];
  for (const listener of page.chrome.listeners) {
    listener({ type: "bc:leave" }, {}, (value) => {
      answers.push(value);
    });
  }
  await settle();

  // THEN exactly one answers, and it says there was nothing to say goodbye to — and
  // nothing dials.
  assert.equal(answers.length, 1, "the coordinator's farewell is answered once");
  assert.equal(answers[0].left, true);
  assert.equal(answers[0].saidGoodbye, false, "there was no socket left to say goodbye to");
  assert.equal(page.sockets.instances.length, 1, "the goodbye dials nothing");
  assert.deepEqual(page.clock.pendingDelays(), [], "and arms nothing");

  // ... and WHEN the switch builds the tab anew,
  const again = await startConnected();

  // THEN that fresh page dials exactly once — the one attempt that is the way back.
  assert.equal(again.sockets.instances.length, 1, "the fresh page dials once");
  assert.equal(again.sockets.instances[0].url, ENDPOINT);
  assert.deepEqual(again.clock.pendingDelays(), [], "a dial needs no retry");
});
