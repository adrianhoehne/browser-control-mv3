"use strict";

/**
 * Coordinator of the Chromium extension: keeps exactly one bridge tab alive — if, and
 * only if, the operator switched the extension on.
 *
 * The socket, the settings, the tools and the tab store live in `bridge.js`, which runs
 * inside `bridge.html`. That page can be discarded and reloaded, and either way it comes
 * back on its own; what it cannot do is exist without being opened. That is all this file
 * does: open it once while the switch says `on`, and open it again when it is gone.
 *
 * Under MV3 this worker is unloaded after about 30 seconds of idling, and nothing here
 * is built around that: the state that matters — the socket, the settings, the tab
 * list — belongs to the tab. What the worker keeps is a handful of ids and flags, and
 * every wake starts from the store. Deliberately stateless beyond that: no socket, no
 * backoff, no timer. A worker that reconnected on its own would be the mistake of
 * spec 02 again, only with the reconnect in the wrong context.
 *
 * A classic worker, not a module: the manifest declares no `"type": "module"`, so
 * `importScripts` is the only way to bring `protocol.js` and `api.js` in. Those two run
 * first, on top of this file, because the rest of it reaches the browser only through
 * `BC_API` — the browser API object is named in `api.js` and nowhere else.
 *
 * The URL of the bridge page comes from `location.href` and not from
 * `runtime.getURL`: that call is synchronous, and `BC_API.call` settles only through a
 * callback, so a synchronous method would never answer. `location.href` of this worker
 * is its own script URL, and the page sits next to it.
 */
importScripts("protocol.js", "api.js");

(() => {
  const API = globalThis.BC_API;

  const BRIDGE_PAGE = "bridge.html";
  // The operator's switch from spec 44. Off is the state of a fresh profile: an
  // extension that dials the moment it is installed is a surprise, and the toolbar
  // icon is where the operator says yes.
  const BRIDGE_ENABLED_KEY = "bridgeEnabled";
  // The same literal stands in `bridge.js`, which decides about the socket. Two files
  // need it because the coordinator decides before any page exists; the E2E seam
  // patches both and counts them, so the copies cannot drift apart unnoticed.
  const DEFAULT_BRIDGE_ENABLED = false;
  // The three states, one icon each. The PNG names are the Chromium ones; the Firefox
  // icons are SVG files this side cannot draw.
  const ICON_ON = "icons/bridge.png";
  const ICON_OFF = "icons/bridge-off.png";
  const ICON_OFFLINE = "icons/bridge-offline.png";
  const TITLE_ON = "Browser Control — verbunden";
  const TITLE_OFF = "Browser Control — aus";
  const TITLE_OFFLINE = "Browser Control — an, keine Verbindung zur Bridge";
  // The extension-internal channel to the bridge page. Not wire protocol: neither
  // frame ever reaches the bridge.
  const LEAVE_MESSAGE = "bc:leave";
  const CONNECTION_MESSAGE = "bc:connection";
  // The question this page has to ask after every wake, because the page only ever
  // reports *changes* (see `learnConnectionState`).
  const STATE_QUERY_MESSAGE = "bc:state?";
  const NORMAL_WINDOW_TYPE = "normal";
  const BRIDGE_TAB_CREATE_FAILED_LOG_LINE =
    "bc: Brücken-Tab ließ sich nicht anlegen, neuer Versuch in einem neuen Fenster";
  const BRIDGE_TAB_RELOAD_FAILED_LOG_LINE =
    "bc: Brücken-Tab ließ sich nicht neu laden und wird ersetzt";
  const BRIDGE_TAB_FAILED_LOG_LINE = "bc: Brücken-Tab konnte nicht hergestellt werden";
  const STATE_READ_FAILED_LOG_LINE = "bc: Schalterzustand nicht lesbar";
  const STATE_WRITE_FAILED_LOG_LINE = "bc: Schalterzustand nicht gespeichert";
  const TOOLBAR_FAILED_LOG_LINE = "bc: Symbolleiste ließ sich nicht ändern";
  const SWITCH_FAILED_LOG_LINE = "bc: Umschalten fehlgeschlagen";

  // The window the bridge tab was last seen in. The next one goes where the last one
  // was, so the operator finds it where they left it. Null until the first reconcile
  // and after a browser restart — neither is a loss, the fallback below is a window the
  // operator can see.
  let rememberedWindowId = null;
  // The tab this page created or adopted. Two uses: to notice that *our* tab was closed,
  // and to find it again after it was navigated away — the URL query cannot see it any
  // more, and without the id the dead tab would stay.
  let bridgeTabId = null;
  // Single-flight. `query` and `create` are not atomic, so `runtime.onStartup` and
  // `tabs.onRemoved` can arrive together; without this guard each would create its own
  // tab, and two tabs mean two sockets — the second one kicks the first with `4409`.
  // One in-flight reconcile is shared, not queued: a second caller wants the tab that is
  // being made right now, not another one.
  let inFlight = null;
  // The switch as this page knows it, and whether the page reports a socket. Both flags
  // exist for the icon; the truth about the socket stays in the tab.
  let enabled = DEFAULT_BRIDGE_ENABLED;
  let connected = false;
  // Whether `connected` means anything. This worker is unloaded after idle, and what
  // comes back starts at `false` by accident, not by observation — an icon painted from
  // that would show "no connection" next to a perfectly healthy one. A report or the
  // answer to `STATE_QUERY_MESSAGE` is what makes the flag mean something.
  let connectionKnown = false;
  // One question at a time: `runtime.onStartup` and the start at the bottom of this file
  // both arrive on a wake, and two queries for one answer are two chances to be overtaken
  // by a report.
  let stateQuery = null;
  // One switch at a time: two clicks in the same turn would otherwise both read the state
  // from before the first one and repeat its transition.
  let switchTail = Promise.resolve();

  /* ------------------------------------------------------------- the switch */

  /**
   * The URL of the bridge page, from this worker's own script URL.
   *
   * `runtime.getURL` would say the same thing, but it is synchronous and `BC_API.call`
   * answers only through a callback — a promise around it would stay pending forever.
   * `location.href` is this file's address, and `bridge.html` is its neighbour.
   */
  function bridgeUrl() {
    return new URL(BRIDGE_PAGE, globalThis.location.href).href;
  }

  /**
   * The stored switch, default `off`.
   *
   * An unreadable store answers with what this page already believes instead of a guess:
   * `off` on a fresh profile, and whatever the operator last chose otherwise.
   */
  async function readEnabled() {
    try {
      const stored = await API.call("storage.local.get", [BRIDGE_ENABLED_KEY]);
      const storedState = stored?.[BRIDGE_ENABLED_KEY];
      return typeof storedState === "boolean" ? storedState : DEFAULT_BRIDGE_ENABLED;
    } catch (error) {
      console.warn(STATE_READ_FAILED_LOG_LINE, error);
      return enabled;
    }
  }

  async function writeEnabled(value) {
    try {
      await API.call("storage.local.set", { [BRIDGE_ENABLED_KEY]: value });
    } catch (error) {
      // The tab is already gone and the in-memory state already changed; the next start
      // reads the old value and opens the tab again. Worth a warning, not a throw.
      console.warn(STATE_WRITE_FAILED_LOG_LINE, error);
    }
  }

  /**
   * One click, one transition — off becomes on, on becomes off.
   *
   * The state is read fresh on every click and the clicks are chained, so a second click
   * during a running `goodbye` sees the result of the first one instead of repeating it.
   */
  function onToolbarClicked() {
    switchTail = switchTail.then(switchFromCurrentState).catch((error) => {
      console.error(SWITCH_FAILED_LOG_LINE, error);
    });
    return switchTail;
  }

  async function switchFromCurrentState() {
    if (await readEnabled()) {
      await switchOff();
      return;
    }
    await switchOn();
  }

  async function switchOn() {
    enabled = true;
    // The state first: the page reads it on load, and a tab opened before the write
    // would come up believing it is off.
    await writeEnabled(true);
    await ensureBridgeTab();
    await applyToolbar();
  }

  /**
   * Off in the order of spec 44: goodbye, `close 1000`, tab away, then the state.
   *
   * `enabled` flips before the first `await` on purpose — the tab we are closing reports
   * its removal, and a coordinator that still believed in `on` would build a new one in
   * that instant.
   */
  async function switchOff() {
    enabled = false;
    connected = false;
    await tellThePageGoodbye();
    await closeBridgeTab();
    await writeEnabled(false);
    await applyToolbar();
  }

  /**
   * The page's own goodbye, awaited.
   *
   * The tab must not disappear before the page has sent the frame and closed its socket:
   * a closed tab takes both with it, and the bridge would log a dropped connection
   * instead of the end of a session. A page that is not there answers with a rejection,
   * and that is not a failure — there was nothing to say goodbye to.
   */
  async function tellThePageGoodbye() {
    try {
      await API.call("runtime.sendMessage", { type: LEAVE_MESSAGE });
    } catch {
      // No receiver: no page, so no socket, so no goodbye.
    }
  }

  /**
   * Icon and tooltip from the two flags. One call per change, not per second — the bolt
   * hangs on the connection state, and that changes when the socket does.
   */
  async function applyToolbar() {
    const icon = !enabled ? ICON_OFF : connected ? ICON_ON : ICON_OFFLINE;
    const title = !enabled ? TITLE_OFF : connected ? TITLE_ON : TITLE_OFFLINE;
    try {
      await API.call("action.setIcon", { path: icon });
      await API.call("action.setTitle", { title });
    } catch (error) {
      // An icon that cannot be set is a nuisance; a bridge that does not run is a
      // failure. So: warn, keep going.
      console.warn(TOOLBAR_FAILED_LOG_LINE, error);
    }
  }

  /**
   * The socket state as the page last told it, asked once per wake.
   *
   * Cheap when a report already arrived: a `bc:connection` message is newer news than any
   * question, so a known state is neither asked about nor overwritten.
   */
  function learnConnectionState() {
    if (connectionKnown) return Promise.resolve();
    if (stateQuery === null) {
      stateQuery = adoptConnectionState().finally(() => {
        stateQuery = null;
      });
    }
    return stateQuery;
  }

  async function adoptConnectionState() {
    const answered = await askThePageForTheState();
    // A report that landed while the question was in flight is newer than the answer it
    // set out to replace. Letting the answer win would paint the bolt over a connection
    // that came up during the question.
    if (connectionKnown) return;
    connected = answered;
    connectionKnown = true;
  }

  /**
   * The one question this page asks: does your socket stand?
   *
   * The same extension-internal channel the page reports on, and not
   * `tabs.sendMessage`: that call is documented for content scripts, and whether it also
   * reaches an extension page inside a tab is one assumption this increment does not
   * need. One channel, one pattern — the bridge page is the only context that answers
   * this type, and the options page has no listener at all.
   *
   * Every way of failing answers `false`: no page means no socket, and a page that did
   * not answer is no evidence of one. Silent on purpose — a tab that is still loading
   * answers this question on every wake, and a warning per wake would be noise next to a
   * bridge that is fine.
   */
  async function askThePageForTheState() {
    try {
      const answer = await API.call("runtime.sendMessage", { type: STATE_QUERY_MESSAGE });
      return answer?.connected === true;
    } catch {
      return false;
    }
  }

  /** The state on startup: read, then either build the tab or make sure there is none. */
  async function start() {
    enabled = (await readEnabled()) === true;
    if (enabled) {
      await ensureBridgeTab();
      // Before the icon, always: the tab holds the only truth about the socket and a wake
      // has forgotten it. Asking first means one paint — not a bolt that gets corrected a
      // moment later.
      await learnConnectionState();
    } else {
      // A tab can outlive the switch that opened it (an extension reload while the store
      // was reset). Off means off, so it goes.
      await closeBridgeTab();
    }
    await applyToolbar();
  }

  /* ------------------------------------------------------------ the tab */

  /**
   * Makes sure a bridge tab exists — the one entry point of this file.
   *
   * A switch that is off answers an already-settled promise: the listeners below are
   * woken by events that say nothing about the operator's wish.
   *
   * Answers a promise that never rejects: the callers are event listeners, and an
   * unhandled rejection in a worker is a console nobody reads.
   */
  function ensureBridgeTab() {
    if (!enabled) return Promise.resolve();
    if (inFlight === null) {
      inFlight = reconcileAndReport().finally(() => {
        inFlight = null;
      });
    }
    return inFlight;
  }

  async function reconcileAndReport() {
    try {
      await reconcile();
    } catch (error) {
      console.error(BRIDGE_TAB_FAILED_LOG_LINE, error);
    }
  }

  async function reconcile() {
    const open = asArray(await API.call("tabs.query", {})).find((tab) => tab.url === bridgeUrl());
    const found = open ?? (await replaceTabThatLeftTheBridge());
    if (found === null || found === undefined) {
      await createBridgeTab();
      return;
    }
    adopt(found);
  }

  function adopt(tab) {
    bridgeTabId = tab.id;
    if (Number.isInteger(tab.windowId)) rememberedWindowId = tab.windowId;
  }

  /**
   * The tab we made last, if it is still around under a foreign URL.
   *
   * Three answers from one look: `null` when there is nothing to work with, the tab
   * itself when it is on `bridge.html` after all (a reload that finished between the
   * query and this line — adopting it beats a second tab), and otherwise it is closed
   * and `null` answered. A pinned tab the operator navigated away from is dead weight
   * next to the new one, and it stays visible forever.
   */
  async function replaceTabThatLeftTheBridge() {
    if (bridgeTabId === null) return null;
    const previousId = bridgeTabId;
    bridgeTabId = null;
    const tab = await tabOrNull(previousId);
    if (tab === null) return null;
    if (tab.url === bridgeUrl()) return tab;
    await closeQuietly(previousId);
    return null;
  }

  async function tabOrNull(tabId) {
    try {
      return await API.call("tabs.get", tabId);
    } catch {
      // Tab ids do not survive a browser restart, and the operator may have closed it a
      // moment ago. Either way: nothing to adopt, nothing to close.
      return null;
    }
  }

  async function closeQuietly(tabId) {
    try {
      await API.call("tabs.remove", tabId);
    } catch {
      // Already gone — the operator was faster, and that is a fine end state.
    }
  }

  /**
   * Closes every tab this coordinator would adopt.
   *
   * Both sources of truth, because they see different tabs: the URL filter finds one this
   * page did not create (a previous run of the extension), the remembered id finds one
   * that was navigated away — the URL cannot see that one any more.
   */
  async function closeBridgeTab() {
    const tabIds = new Set();
    for (const tab of asArray(await API.call("tabs.query", {}))) {
      if (tab.url === bridgeUrl()) tabIds.add(tab.id);
    }
    if (bridgeTabId !== null) tabIds.add(bridgeTabId);
    bridgeTabId = null;
    for (const tabId of tabIds) {
      await closeQuietly(tabId);
    }
  }

  async function createBridgeTab() {
    let target = await targetWindow();
    let tab;
    try {
      tab = await createPinnedBridgeTab(target.id);
    } catch (error) {
      // A window can close between `windows.get` and `tabs.create`. One retry in a fresh
      // window beats a bridge that stays away until the next tab removal.
      console.warn(BRIDGE_TAB_CREATE_FAILED_LOG_LINE, error);
      target = await newWindow();
      tab = await createPinnedBridgeTab(target.id);
    }
    adopt(tab);
    // `windows.create` opens with a blank tab; a fresh window should cost one tab.
    if (target.blankTabId !== null && target.blankTabId !== tab.id) {
      await closeQuietly(target.blankTabId);
    }
  }

  /**
   * One `tabs.create`, `pinned` in the same call.
   *
   * Creating unpinned and pinning afterwards would be two visible steps with a tab the
   * operator can close in between — and the pin is the whole point: a pinned tab stays
   * visible and is less likely to be discarded.
   */
  function createPinnedBridgeTab(windowId) {
    return API.call("tabs.create", { url: bridgeUrl(), pinned: true, windowId });
  }

  /**
   * The window the bridge tab belongs in, as `{ id, blankTabId }`.
   *
   * `blankTabId` is the leftover of a window this call had to invent, and `null` for a
   * window that already existed. Passed along instead of returned separately because only
   * the caller knows whether its `tabs.create` succeeded.
   */
  async function targetWindow() {
    const remembered = await rememberedWindowOrNull();
    if (remembered !== null) return { id: remembered, blankTabId: null };
    // No remembered window (first start, browser restart) or the window is gone: take one
    // the operator can see, and only invent a window when there is none.
    const visible = await lastFocusedNormalWindowId();
    if (visible !== null) return { id: visible, blankTabId: null };
    return newWindow();
  }

  /**
   * The remembered window, if it is still there and not a private one.
   *
   * A private window is not an address: the bridge tab in it would be invisible to the
   * agent's own window list. It counts as gone.
   */
  async function rememberedWindowOrNull() {
    if (rememberedWindowId === null) return null;
    const remembered = rememberedWindowId;
    let window;
    try {
      window = await API.call("windows.get", remembered);
    } catch {
      return null;
    }
    return window !== null && !window.incognito ? remembered : null;
  }

  /** The focused normal window, else the first normal window, else `null`. */
  async function lastFocusedNormalWindowId() {
    const normal = asArray(await API.call("windows.getAll")).filter(isNormalWindow);
    const window = normal.find((candidate) => candidate.focused === true) ?? normal[0];
    return window?.id ?? null;
  }

  function isNormalWindow(window) {
    // Private windows are `type: "normal"` here too and only differ by `incognito` — the
    // same check the bridge page makes for its status answer.
    return window.type === NORMAL_WINDOW_TYPE && !window.incognito;
  }

  /**
   * A brand-new window, plus the blank tab it opens with.
   *
   * The bridge tab is *not* created here: it still comes from `tabs.create` with
   * `pinned`, never from `windows.create({url})` plus an update — see
   * `createPinnedBridgeTab`. That leaves one blank tab behind for the caller to close,
   * which is the price of a tab that is never visible unpinned.
   */
  async function newWindow() {
    const window = await API.call("windows.create");
    const blankTabId = window?.tabs?.[0]?.id;
    return { id: window.id, blankTabId: Number.isInteger(blankTabId) ? blankTabId : null };
  }

  function asArray(value) {
    return Array.isArray(value) ? value : [];
  }

  async function reloadBridgeTab(tabId) {
    try {
      await API.call("tabs.reload", tabId);
    } catch (error) {
      // A tab that refuses to come back is not a tab we can use. Closing it lets
      // `tabs.onRemoved` build a new one instead of leaving a dead pinned tab.
      console.warn(BRIDGE_TAB_RELOAD_FAILED_LOG_LINE, error);
      await closeQuietly(tabId);
    }
  }

  /* --------------------------------------------------------- the listeners */

  API.listen("tabs.onRemoved", (tabId) => {
    // Only *our* tab is a decision. Any other tab closing says nothing about the bridge,
    // and a query per closed tab would be a lot of nothing.
    if (tabId !== bridgeTabId) return;
    bridgeTabId = null;
    // The socket lived in that tab, so it is gone with it. Saying so keeps the icon
    // honest while the successor loads — and `ensureBridgeTab` stays quiet when the
    // operator is the one who closed the tab on purpose.
    connected = false;
    void applyToolbar();
    void ensureBridgeTab();
  });

  API.listen("tabs.onUpdated", (tabId, changeInfo) => {
    if (tabId !== bridgeTabId) return;
    if (changeInfo?.discarded === true) {
      // Discarded means unloaded, socket gone. The reload re-runs `bridge.js`, and its
      // reconnect belongs to that page, not to this one.
      if (!enabled) return;
      void reloadBridgeTab(tabId);
      return;
    }
    if (typeof changeInfo?.url === "string" && changeInfo.url !== bridgeUrl()) {
      // Navigated away: the tab is no longer findable by URL. `reconcile` closes it and
      // opens the successor.
      void ensureBridgeTab();
    }
  });

  /**
   * The bridge page's report about its socket, which is what the bolt in the toolbar is
   * for. Everything else on this channel is ignored — the injection seam of spec 45 has
   * its own listener in the page itself.
   */
  API.listen("runtime.onMessage", (message) => {
    if (message?.type !== CONNECTION_MESSAGE) return undefined;
    // A report settles the question, including when it repeats the value this page
    // already had: from here on, `connected` is observed and not a default.
    connectionKnown = true;
    const next = message.connected === true;
    if (next === connected) return undefined;
    connected = next;
    void applyToolbar();
    return undefined;
  });

  API.listen("action.onClicked", () => {
    void onToolbarClicked();
  });

  API.listen("runtime.onStartup", () => {
    void start();
  });

  // The first need: an extension that was just installed or reloaded gets no
  // `onStartup`, and a coordinator that only waits for events would leave the operator
  // without a tab until the next browser restart.
  void start();
})();
