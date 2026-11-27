/**
 * `chromium/api.js` is the only file of the Chromium extension that names `chrome.*`
 * (spec 72, criterion 3). These two cases hold the two promises that make that
 * arrangement worth anything.
 *
 * The file is a classic script — no `import`, no `export` — exactly like
 * `protocol.js`, because the MV3 service worker is not a module. It is therefore
 * loaded into a `node:vm` context here, with a stub standing in for `chrome`. Every
 * `chrome.*` call the rest of the extension will make has to fit through this stub;
 * what it does not offer fails loudly, which is the point.
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const API_SOURCE = await readFile(new URL("../chromium/api.js", import.meta.url), "utf8");

/**
 * Runs `api.js` against a stub and returns the surface it published.
 *
 * `chrome` becomes a property of the sandbox object, which is what `globalThis.chrome`
 * inside the file resolves to. Nothing else is put in: no timers, no `document`, no
 * `browser` — an accidental dependency on any of them fails here instead of in
 * Chromium.
 */
function loadApi(chrome) {
  const context = vm.createContext({ chrome });
  vm.runInContext(API_SOURCE, context, { filename: "chromium/api.js" });
  return context.BC_API;
}

test("chromiumApi_shouldAnswerOnTheCallbackPathWhenChromeHasNoPromises", async () => {
  // GIVEN a Chromium whose methods take a callback and return nothing — the shape every
  // version has, and the only shape the oldest still-supported ones have,
  const calls = [];
  const chrome = {
    runtime: { lastError: undefined },
    tabs: {
      query(queryInfo, callback) {
        calls.push(queryInfo);
        callback([{ id: 7 }]);
      },
      // A failure in the Chromium idiom: `lastError` is set for the duration of the
      // callback and the callback is still called, with no result.
      remove(tabId, callback) {
        chrome.runtime.lastError = { message: "No tab with id: 9" };
        callback();
        chrome.runtime.lastError = undefined;
      },
      // A newer Chromium: the same method returns a promise and never calls the
      // callback. `api.js` has to take that answer too, per method and per version.
      get(tabId) {
        return Promise.resolve({ id: tabId });
      },
      // Both at once. Chromium does this in the transition releases; one answer has to
      // win, and it has to be the first one that arrives.
      update(tabId, props, callback) {
        callback({ id: tabId, ...props, source: "callback" });
        return Promise.resolve({ id: tabId, ...props, source: "promise" });
      },
    },
  };

  // WHEN we call through the wrapper,
  const api = loadApi(chrome);

  // THEN the callback's result is the answer, unwrapped (one result argument is the
  // value, not a list of arguments),
  assert.deepStrictEqual(await api.call("tabs.query", { active: true }), [{ id: 7 }]);
  assert.deepStrictEqual(calls, [{ active: true }], "the arguments have to reach chrome");

  // ... a `lastError` becomes a rejection carrying Chromium's message. This is the
  // whole reason the wrapper exists: without it the call would resolve `undefined`
  // and every caller would read that as "the tab is gone" or "there is nothing there",
  await assert.rejects(
    () => api.call("tabs.remove", 9),
    /No tab with id: 9/,
    "lastError must reject, not resolve undefined",
  );

  // ... a returned thenable is taken when the method offers one and no callback
  // arrives,
  assert.deepStrictEqual(await api.call("tabs.get", 4), { id: 4 });

  // ... and when both answer, the first one wins — the value cannot flip after the
  // promise lands:
  assert.equal((await api.call("tabs.update", 4, { pinned: true })).source, "callback");
});

test("chromiumApi_shouldReachChromeOnlyThroughAPath", async () => {
  // GIVEN a stub that records the path and every argument it is handed,
  const log = [];
  const handler = () => {};
  const chrome = {
    tabs: {
      captureVisibleTab(windowId, options) {
        log.push(["tabs.captureVisibleTab", windowId, options]);
        return Promise.resolve("data:image/png;base64,AA");
      },
      sendMessage(tabId, message, options) {
        log.push(["tabs.sendMessage", tabId, message, options]);
        return Promise.resolve({ ok: true });
      },
    },
    webRequest: {
      onBeforeRequest: {
        addListener(...args) {
          log.push(["webRequest.onBeforeRequest", ...args]);
        },
      },
    },
  };
  const api = loadApi(chrome);

  // WHEN we reach two- and three-argument methods and an event through the wrapper,
  // THEN the surface is exactly `call` and `listen` — two functions, both path-based,
  assert.deepStrictEqual(Object.keys(api).sort(), ["call", "listen"]);

  // ... the two-argument screenshot call arrives with its arguments in order. Porting
  // Firefox code to `call(path, a, b)` loses the second argument the moment the
  // wrapper has a fixed arity, and that failure shows up as a screenshot of the wrong
  // window — not as an exception:
  await api.call("tabs.captureVisibleTab", 7, { format: "png" });
  assert.deepStrictEqual(log[0], ["tabs.captureVisibleTab", 7, { format: "png" }]);

  // ... the three-argument message call does the same,
  await api.call("tabs.sendMessage", 12, { type: "bc:ping" }, { frameId: 3 });
  assert.deepStrictEqual(log[1], ["tabs.sendMessage", 12, { type: "bc:ping" }, { frameId: 3 }]);

  // ... `listen` passes the handler and the filter through and names the event by path,
  // so the call site never holds a `chrome.*` object of its own,
  const filter = { urls: ["<all_urls>"] };
  api.listen("webRequest.onBeforeRequest", handler, filter);
  assert.deepStrictEqual(log[2], ["webRequest.onBeforeRequest", handler, filter]);

  // ... an unknown path is refused instead of quietly doing nothing: rejected for
  // `call` (a path may also be wrong at runtime) and thrown for `listen` (the event is
  // decided at load),
  await assert.rejects(() => api.call("tabs.qeury", {}), /chrome has no tabs\.qeury/);
  await assert.rejects(() => api.call("nothing.at.all", 1), /chrome has no nothing/);
  assert.throws(() => api.listen("runtime.onNope", handler), /chrome has no runtime\.onNope/);
  // ... and a handler that is not callable is refused before the event is even looked
  // up. Matched by message, not by constructor: the `TypeError` is built in the vm
  // realm, where the test's own `TypeError` is a different class.
  assert.throws(
    () => api.listen("runtime.onMessage", "not a function"),
    /needs a function to call/,
  );
});
