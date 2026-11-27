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
const STORAGE_KEYS = [
  "endpoint",
  "token",
  "allowPasswordFields",
  "allowEval",
  "allowScreenshot",
];

/* ---------------------------------------------------------------- stubs */

/** The five fields and the status line, created on first look. */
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
    listenerFor: (key) => listeners.get(key),
  };
}

function createChrome({ storage = {} } = {}) {
  const calls = [];
  const store = { ...storage };
  return {
    calls,
    store,
    chrome: {
      runtime: { lastError: undefined },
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
  const chrome = createChrome({ storage });
  const page = createDocument();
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
