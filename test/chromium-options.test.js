/**
 * The options page of the Chromium extension (spec 76).
 *
 * `chromium/options.js` is a classic script with no exports, so the page it runs in is
 * modelled here: a `document` whose `getElementById` answers the five fields and the status
 * line, and a `storage.local` in the callback style Chromium documents. The page is loaded
 * exactly as `options.html` lists it — `api.js` first, then `options.js` — and started the
 * way a browser starts it, with `DOMContentLoaded`.
 *
 * What this proves is the state of a fresh profile: the three page switches stand off, the
 * endpoint field shows the address the bridge page would dial without anything stored, and
 * the page reads and writes the same key strings the bridge page reads. The two "true"
 * strings below are the interesting half — a hand-edited store must not look like an
 * unlocked switch.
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
const OPTIONS_SOURCE = await readFile(new URL("../chromium/options.js", import.meta.url), "utf8");

const DEFAULT_ENDPOINT = "ws://127.0.0.1:8110";
// The sentence the page shows after a takeover: English like the rest of the page
// (`CONTRIBUTING.md`, `## Language`). Spelled out here, not read out of options.js.
const REPLACED_LINE = "Taken over by another client — switch the icon off and on to come back";
const STORAGE_KEYS = [
  "endpoint",
  "token",
  "allowPasswordFields",
  "allowEval",
  "allowScreenshot",
];

/* ---------------------------------------------------------------- stubs */

/** The five fields, the status line and the takeover line, created on first look. */
function createDocument() {
  const elements = new Map();
  const listeners = new Map();

  function elementFor(id) {
    if (!elements.has(id)) {
      elements.set(id, {
        id,
        value: "",
        checked: false,
        textContent: "",
        // `options.html` ships the takeover line with the `hidden` attribute; the stub
        // mirrors the markup, so a case can tell "shown" from "never touched".
        hidden: id === "replaced",
        addEventListener: (type, listener) => listeners.set(`${id}:${type}`, listener),
      });
    }
    return elements.get(id);
  }

  return {
    document: {
      getElementById: (id) => elementFor(id),
      addEventListener: (type, listener) => listeners.set(`document:${type}`, listener),
    },
    elementFor,
    // The page's event map, handed to the `chrome` stub as well: the takeover line is fed
    // by `runtime.onMessage`, and that listener has to be reachable from a case.
    listeners,
    listenerFor: (key) => listeners.get(key),
  };
}

function createChrome({ storage = {}, listeners = new Map() } = {}) {
  const calls = [];
  const store = { ...storage };
  return {
    calls,
    store,
    chrome: {
      runtime: {
        lastError: undefined,
        // `BC_API.listen("runtime.onMessage", …)` needs a real event object, and the
        // options page answers the bridge page's report here (`docs/78`).
        onMessage: { addListener: (listener) => listeners.set("runtime.onMessage", listener) },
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
    },
  };
}

/**
 * Loads the page as `options.html` does and fires `DOMContentLoaded`.
 *
 * `protocol.js` runs first only because `api.js` is loaded beside it in the real folder;
 * the options page itself reads neither global.
 */
async function startOptionsPage({ storage = {} } = {}) {
  // The page first: its listener map is the one the `chrome` stub writes the
  // `runtime.onMessage` listener into.
  const page = createDocument();
  const chrome = createChrome({ storage, listeners: page.listeners });
  const consoleLines = [];
  const sandbox = {
    chrome: chrome.chrome,
    document: page.document,
    console: {
      log: () => {},
      warn: (...args) => consoleLines.push(args.join(" ")),
      error: (...args) => consoleLines.push(args.join(" ")),
      info: () => {},
    },
  };
  const context = vm.createContext(sandbox);
  vm.runInContext(PROTOCOL_SOURCE, context, { filename: "chromium/protocol.js" });
  vm.runInContext(API_SOURCE, context, { filename: "chromium/api.js" });
  vm.runInContext(OPTIONS_SOURCE, context, { filename: "chromium/options.js" });

  const ready = page.listenerFor("document:DOMContentLoaded");
  assert.equal(typeof ready, "function", "options.js registered no DOMContentLoaded listener");
  ready();
  await settle();

  return { calls: chrome.calls, consoleLines, page, store: chrome.store };
}

async function settle(rounds = 6) {
  for (let round = 0; round < rounds; round += 1) {
    await new Promise((resolve) => {
      setImmediate(resolve);
    });
  }
}

/* ---------------------------------------------------------------- case */

test("chromiumOptions_shouldDefaultTheThreePageSwitchesToOff", async () => {
  const started = await startOptionsPage();

  // The three switches stand off — checked, not merely mentioned.
  for (const id of ["allowPasswordFields", "allowEval", "allowScreenshot"]) {
    assert.equal(
      started.page.elementFor(id).checked,
      false,
      `${id} must stand off on a fresh profile`,
    );
  }
  // The endpoint shows what the bridge page would dial, the token is empty.
  assert.equal(started.page.elementFor("endpoint").value, DEFAULT_ENDPOINT);
  assert.equal(started.page.elementFor("token").value, "");
  assert.equal(started.page.elementFor("status").textContent, "", "nothing to report, no error");

  // The same five keys the bridge page reads — one set of spellings for both files.
  const read = started.calls.filter((call) => call.kind === "storage.get");
  assert.equal(read.length, 1);
  // Copied into this realm: the array was built inside the VM, and the strict comparison
  // compares the prototype as well.
  assert.deepEqual([...read[0].keys], STORAGE_KEYS);

  // A hand-edited store: the strings are what the Firefox options page would call "not a
  // decision", and only the boolean ticks a box.
  const edited = await startOptionsPage({
    storage: {
      allowPasswordFields: "true",
      allowEval: true,
      allowScreenshot: "yes",
      endpoint: "  wss://bridge.example.org/  ",
      token: "  a-token  ",
    },
  });
  assert.equal(edited.page.elementFor("allowPasswordFields").checked, false);
  assert.equal(edited.page.elementFor("allowEval").checked, true);
  assert.equal(edited.page.elementFor("allowScreenshot").checked, false);
  assert.equal(edited.page.elementFor("endpoint").value, "wss://bridge.example.org/");
  assert.equal(edited.page.elementFor("token").value, "a-token");

  // Saving writes the same keys back, trimmed, with the boxes as booleans.
  edited.page.elementFor("token").value = "  a-new-token  ";
  edited.page.elementFor("allowScreenshot").checked = true;
  const submit = edited.page.listenerFor("settings-form:submit");
  assert.equal(typeof submit, "function", "options.js registered no submit handler");
  submit({ preventDefault: () => {} });
  await settle();

  const written = edited.calls.filter((call) => call.kind === "storage.set");
  assert.equal(written.length, 1);
  assert.deepEqual({ ...written[0].values }, {
    endpoint: "wss://bridge.example.org/",
    token: "a-new-token",
    allowPasswordFields: false,
    allowEval: true,
    allowScreenshot: true,
  });
  assert.equal(edited.page.elementFor("status").textContent, "Saved.");
  assert.equal(edited.store.token, "a-new-token", "the store is what the bridge page reads");
  assert.deepEqual(edited.consoleLines, [], "no error on the operator's console");
});

/**
 * The takeover line of `docs/78`: the page shows it for a replacement report and hides it
 * again as soon as a connection is reported — that is the way back through the toolbar
 * switch, which builds the tab anew and connects.
 *
 * The rule, not the wording alone: a page that showed the line for every lost connection
 * would tell the operator to switch the icon off and on after every network hiccup.
 */
test("chromiumOptions_onAReplacement_shouldShowTheLineAndHideItAgain", async () => {
  // GIVEN an open options page,
  const started = await startOptionsPage();
  const line = started.page.elementFor("replaced");
  assert.equal(line.hidden, true, "the takeover line ships hidden");

  const onMessage = started.page.listenerFor("runtime.onMessage");
  assert.equal(
    typeof onMessage,
    "function",
    "options.js registered no listener for the bridge page's report",
  );

  // WHEN the bridge page reports a takeover,
  onMessage({ type: "bc:connection", connected: false, replaced: true }, {}, () => {});
  await settle();

  // THEN the line stands and names the way back:
  assert.equal(line.hidden, false, "a takeover must be shown");
  assert.equal(line.textContent, REPLACED_LINE);

  // ... and WHEN the fresh page of the rebuilt tab connects,
  onMessage({ type: "bc:connection", connected: true }, {}, () => {});
  await settle();

  // THEN the line is gone again — and leaves no text behind.
  assert.equal(line.hidden, true, "a connection hides the line again");
  assert.equal(line.textContent, "");

  // A plain drop is not a takeover: no `replaced` marker, no line.
  onMessage({ type: "bc:connection", connected: false }, {}, () => {});
  await settle();
  assert.equal(line.hidden, true, "a lost connection must not be called a takeover");

  // And a message that is not a connection report leaves the line alone.
  onMessage({ type: "bc:leave" }, {}, () => {});
  await settle();
  assert.equal(line.hidden, true, "a farewell is not a connection report");
});
