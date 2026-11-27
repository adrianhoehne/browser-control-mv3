/**
 * The one place in the Chromium extension that touches a `chrome.*` object
 * (spec 72).
 *
 * Two reasons, and only the second one is about Firefox.
 *
 * 1. Chromium has no `browser.*`. It has `chrome.*`, and depending on the method and
 *    the Chromium version that object either takes a Node-style callback or returns a
 *    promise — often both, sometimes only the callback. Rather than pick a side per
 *    call site, everything goes through `call()`: it always passes a callback, always
 *    turns `chrome.runtime.lastError` into a rejection, and additionally takes a
 *    returned thenable if the method offers one. First answer wins, so a method that
 *    does both cannot resolve twice.
 *
 * 2. `chrome.` must not appear outside this file. That is a grep the spec pins
 *    (criterion 3), and it is what makes the rest of the extension testable in
 *    `node:vm` without a browser: a caller names a *path* ("tabs.query"), never a
 *    function, so the stub can be a plain object.
 *
 * Classic script, like `protocol.js`: a MV3 service worker here is not an ES module,
 * so there is no `import`/`export`. The surface is published on `globalThis`:
 *
 *     BC_API.call("tabs.query", { active: true })            -> Promise
 *     BC_API.call("tabs.captureVisibleTab", windowId, { format: "png" })
 *     BC_API.listen("webRequest.onBeforeRequest", handler, { urls: ["<all_urls>"] })
 *
 * `call` takes rest arguments on purpose: `tabs.captureVisibleTab(windowId, options)`
 * has two, `tabs.sendMessage(tabId, message, options)` has three, and the listener
 * filter of `addListener` is a second argument — a fixed `(path, arg)` signature
 * would force the caller to hand in a function again, which is exactly the leak this
 * file exists to prevent.
 *
 * Errors: an unknown path and a missing method are rejected/raised with a message
 * naming the path, so a typo shows up as `bc: chrome has no tabs.qeury` instead of
 * `Cannot read properties of undefined`.
 */
(() => {
  "use strict";

  /**
   * The extension API root.
   *
   * Read through `globalThis` and on every access rather than captured at load: the
   * service worker is torn down and restarted, and a captured object from a dead
   * worker would keep the next call silent. The error is loud, because a missing
   * `chrome` means this file was loaded outside an extension, where nothing works.
   */
  function api() {
    const root = globalThis.chrome;
    if (root === undefined || root === null) {
      throw new Error("bc: chrome APIs are not available in this context");
    }
    return root;
  }

  /**
   * The node a dotted path points at, or `undefined` when the path runs into nothing.
   *
   * Deliberately tolerant (`?.`): the caller decides whether a `undefined` is an
   * error. `call` rejects, `listen` throws, and both name the path.
   */
  function nodeAt(path) {
    const segments = String(path).split(".");
    let node = api();
    for (const segment of segments) {
      if (node === undefined || node === null) return undefined;
      node = node[segment];
    }
    return node;
  }

  /**
   * The function a dotted path names, plus the object to call it on.
   *
   * `owner` matters: Chromium's API methods read their own object (`this`) —
   * `tabs.query` detached from `tabs` fails. Resolving the parent and calling with
   * `apply` keeps that intact without the caller ever seeing a function.
   */
  function functionAt(path) {
    const segments = String(path).split(".");
    if (segments.length < 2) {
      throw new Error(`bc: "${path}" is not a path into chrome`);
    }
    const owner = nodeAt(segments.slice(0, -1).join("."));
    if (owner === undefined || owner === null) {
      throw new Error(`bc: chrome has no ${path}`);
    }
    const name = segments[segments.length - 1];
    const fn = owner[name];
    // A missing member and a member that is not callable are two different typos, and
    // the message says which one it is: `tabs.qeury` is a name nobody has, `tabs` is a
    // namespace that is simply not a function.
    if (fn === undefined || fn === null) {
      throw new Error(`bc: chrome has no ${path}`);
    }
    if (typeof fn !== "function") {
      throw new Error(`bc: chrome.${path} is not a function`);
    }
    return { owner, fn };
  }

  /**
   * `chrome.runtime.lastError`, or `undefined`.
   *
   * Only meaningful *inside* a callback: Chromium sets it for the duration of the
   * callback and clears it afterwards. Reading it outside would always say "fine",
   * which is how a wrapper ends up resolving `undefined` for a failed call — the bug
   * this function exists to make impossible.
   */
  function lastErrorOf() {
    const runtime = nodeAt("runtime");
    if (runtime === undefined || runtime === null) return undefined;
    return runtime.lastError ?? undefined;
  }

  /**
   * The single callback of a `chrome.*` method, shared by every path.
   *
   * `settle` is once-only: a method that invokes the callback and also returns a
   * promise answers the first time and is ignored afterwards, so neither side can
   * overwrite the other's value or resurrect a rejection.
   */
  function call(path, ...args) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const settle = (finish) => (value) => {
        if (settled) return;
        settled = true;
        finish(value);
      };
      const succeed = settle(resolve);
      const fail = settle(reject);

      // Resolved inside the executor so that a bad path *rejects* instead of throwing
      // synchronously: `await BC_API.call(...)` has to be the only shape callers need.
      const { owner, fn } = functionAt(path);

      const callback = (...results) => {
        const lastError = lastErrorOf();
        if (lastError !== undefined) {
          fail(new Error(`bc: chrome.${path} failed: ${lastError.message ?? lastError}`));
          return;
        }
        // Chromium's convention: one result argument for most methods, none for a
        // few (`tabs.remove`), several for a handful (`storage.local.get`). Resolving
        // with `undefined`, the single value, or the array keeps all three readable
        // without a per-method table.
        if (results.length === 0) succeed(undefined);
        else if (results.length === 1) succeed(results[0]);
        else succeed(results);
      };

      let returned;
      try {
        returned = fn.apply(owner, [...args, callback]);
      } catch (error) {
        fail(error);
        return;
      }

      // Newer Chromium returns a promise from the same method. Taken only when one
      // comes back, and only as the *second* source of truth: the callback usually
      // wins the race, and `settle` makes that final.
      if (returned !== undefined && returned !== null && typeof returned.then === "function") {
        returned.then(succeed, fail);
      }
    });
  }

  /**
   * `addListener` on a dotted event path, with every extra argument passed through.
   *
   * Covers the six events the rest of the extension uses:
   * `runtime.onMessage`, `runtime.onStartup`, `tabs.onRemoved`, `tabs.onUpdated`,
   * `webRequest.onBeforeRequest`, `action.onClicked`. The filter of
   * `webRequest.onBeforeRequest` is the `...extra` in practice.
   *
   * Returns a function that removes the listener again. It is a no-op when the event
   * has no `removeListener` — the caller does not have to ask.
   */
  function listen(path, handler, ...extra) {
    if (typeof handler !== "function") {
      throw new TypeError(`bc: listen("${path}") needs a function to call`);
    }
    const event = nodeAt(path);
    if (event === undefined || event === null) {
      throw new Error(`bc: chrome has no ${path}`);
    }
    if (typeof event.addListener !== "function") {
      throw new Error(`bc: chrome.${path} is not an event`);
    }
    event.addListener(handler, ...extra);
    return () => {
      if (typeof event.removeListener === "function") event.removeListener(handler);
    };
  }

  globalThis.BC_API = Object.freeze({ call, listen });
})();
