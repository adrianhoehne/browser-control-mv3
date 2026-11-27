"use strict";

/**
 * The bridge page of the Chromium extension: dials the bridge, answers `unsupported_method`
 * until the tools exist, and retries with exponential backoff.
 *
 * This is the half of the Firefox bridge page that carries the transport (spec 76). The
 * socket lives here and not in the service worker, because Chromium unloads a MV3 worker
 * after about 30 seconds of idling and a tab is not unloaded (spec 42). `background.js`
 * is the coordinator that keeps exactly one such tab alive.
 *
 * A classic script, not a module: `bridge.html` loads `protocol.js`, `api.js` and then
 * this file, so `globalThis.BC_PROTOCOL` and `globalThis.BC_API` are there before the
 * first line runs. There is no `main()`: the page is started by loading the file, so the
 * last lines of this file are the entry point. The tab can be discarded and reloaded at
 * any time, which is why nothing here depends on state left over from an earlier run.
 *
 * Everything the browser is asked goes through `BC_API`; the browser API object itself is
 * named in `api.js` only.
 */
(() => {
  const PROTOCOL = globalThis.BC_PROTOCOL;
  if (PROTOCOL === undefined) {
    // The load order guarantees the constants; failing loudly beats a page that silently
    // never connects and cannot say why.
    throw new Error("bc: protocol.js did not load before bridge.js");
  }
  const API = globalThis.BC_API;
  if (API === undefined) {
    throw new Error("bc: api.js did not load before bridge.js");
  }

  const ENDPOINT_KEY = "endpoint";
  const TOKEN_KEY = "token";
  // What a local install has to type: nothing but the token. The bridge listens on
  // `DEFAULT_BIND` from `bridge/config.mjs` unless the operator says otherwise, and the
  // options page pre-fills the same value for the same reason. Filling it here as well
  // means an early `storage.local` without the key connects instead of staying silent
  // (spec 36); a stored endpoint always wins, only `""` is replaced.
  const DEFAULT_ENDPOINT = "ws://127.0.0.1:8110";

  // The operator's switch from spec 44: the icon in the toolbar. Read on load and on every
  // retry, because `off` means "no socket" and not merely "no new socket".
  const BRIDGE_ENABLED_KEY = "bridgeEnabled";
  // The state of a fresh profile: off until the operator clicks the icon. The same literal
  // stands in `background.js`, which has to decide about the tab before this page exists;
  // the E2E seam patches the line in both files and counts them, so the two copies cannot
  // drift apart in silence.
  const DEFAULT_BRIDGE_ENABLED = false;
  // RFC 6455's normal closure, and the whole point of it here: "we meant to". The bridge
  // logs the reason, and a goodbye followed by `1006` would look like a crash.
  const FAREWELL_CLOSE_CODE = 1000;
  // The extension-internal channel between this page and `background.js`. Not wire
  // protocol: neither frame ever reaches the bridge, so neither belongs in
  // `BC_PROTOCOL` (which the Rust side mirrors).
  const LEAVE_MESSAGE = "bc:leave";
  const CONNECTION_MESSAGE = "bc:connection";
  // The coordinator's question after a wake, when its own memory of the socket is gone.
  const STATE_QUERY_MESSAGE = "bc:state?";

  const WEBSOCKET_OPEN = 1;
  // Until `docs/73` builds the tools, every request is answered with this code. The
  // bridge's own `status` right after `welcome` is the first caller (see `answerRequest`).
  const UNSUPPORTED_METHOD_CODE = "unsupported_method";

  const STARTUP_LOG_LINE = "bc: Brückenseite gestartet";
  const MISSING_SETTINGS_LOG_LINE =
    "bc: Endpunkt oder Token fehlt in den Optionen — es wird keine Verbindung aufgebaut";
  const SETTINGS_READ_FAILED_LOG_LINE = "bc: Einstellungen nicht lesbar, neuer Versuch mit Backoff";
  const STATE_READ_FAILED_LOG_LINE =
    "bc: Schalterzustand nicht lesbar — die Erweiterung bleibt aus";
  const INVALID_ENDPOINT_LOG_PREFIX = "bc: Endpunkt ungültig:";
  const RECONNECT_LOG_PREFIX = "bc: neuer Verbindungsversuch in";
  // What a plain `ws://` dial to another machine is told instead of a socket. The endpoint
  // itself is *not* in the line: a hand-typed URL can carry a hostname with credentials in
  // it, and this message is the one the operator reads.
  const INSECURE_ENDPOINT_LOG_LINE =
    "bc: ws:// ist nur für 127.0.0.1 erlaubt — für andere Rechner wss:// verwenden oder einen SSH-Tunnel auf 127.0.0.1 legen";
  // The hosts that count as "this machine". `new URL` hands back the IPv6 literal with its
  // brackets, so `[::1]` is the spelling to compare, not `::1`.
  const LOOPBACK_HOSTS = ["127.0.0.1", "[::1]", "localhost"];
  // A close with this code means another client took the connection (spec 44, `docs/42`).
  // It is logged and otherwise treated like any other drop: the retry waits on the timer,
  // because two clients that answer a replacement immediately would take the slot from
  // each other in a loop.
  const REPLACED_CLOSE_LOG_LINE = "bc: Verbindung wurde von einem anderen Client übernommen";

  let socket = null;
  // Consecutive failed attempts. Reset to 0 by `welcome`, so a reload of the tab reconnects
  // in about a second instead of the last backoff step.
  let reconnectAttempt = 0;
  // Read by `status` once `docs/73` builds it; set by `welcome` and cleared with the
  // socket. The extension's clock is the only one that knows when the handshake finished.
  let connectedAt = null;
  // The retry waiting to happen, kept so a switch-off can call it off. Without the id a
  // page in backoff would dial once more after the operator said "off" — the loop this
  // switch exists to end.
  let reconnectTimer = null;
  // Set by `leave`: the close that follows is ours, not a lost connection. Without it the
  // close event would read as "bridge gone" and start the backoff again.
  let leaving = false;
  // Only the operator matters here: one message about the missing settings, not one per
  // reconnect.
  let missingSettingsLogged = false;
  // Same idea for the refused `ws://` dial: a misconfiguration is reported once, not once
  // per attempt — and there is no attempt to repeat anyway (see `connect`).
  let insecureEndpointLogged = false;

  /* ------------------------------------------------------------- settings */

  function asText(value) {
    return typeof value === "string" ? value.trim() : "";
  }

  async function readSettings() {
    const stored = await API.call("storage.local.get", [ENDPOINT_KEY, TOKEN_KEY]);
    return {
      endpoint: asText(stored[ENDPOINT_KEY]),
      token: asText(stored[TOKEN_KEY]),
    };
  }

  /**
   * Whether the operator switched the extension on — default `off`.
   *
   * Only the boolean `true` opens: a storage that cannot be read answers "off". Here that
   * is not a matter of taste — the permissive answer would dial a socket the operator
   * believes is closed.
   */
  async function bridgeEnabled() {
    try {
      // Array form like `readSettings`, so the stub and the real store answer the same
      // shape.
      const stored = await API.call("storage.local.get", [BRIDGE_ENABLED_KEY]);
      const storedState = stored?.[BRIDGE_ENABLED_KEY];
      return typeof storedState === "boolean" ? storedState : DEFAULT_BRIDGE_ENABLED;
    } catch (error) {
      console.warn(STATE_READ_FAILED_LOG_LINE, error);
      return DEFAULT_BRIDGE_ENABLED;
    }
  }

  /* -------------------------------------------------------------- dialing */

  async function connect() {
    // Before the settings, because it is the cheaper and the wider answer: `off` means no
    // socket at all, not a socket that fails quietly.
    if (!(await bridgeEnabled())) return;

    let settings;
    try {
      settings = await readSettings();
    } catch (error) {
      // The settings live in `storage.local`, which is not supposed to fail; if it does,
      // retrying is still better than going silent forever.
      console.error(SETTINGS_READ_FAILED_LOG_LINE, error);
      scheduleReconnect(reconnectAttempt + 1);
      return;
    }

    // Not in `readSettings`: the endpoint that is dialled is the fallback, not a stored
    // value, and nothing may write it back to the operator's settings.
    if (settings.endpoint === "") settings.endpoint = DEFAULT_ENDPOINT;

    if (settings.endpoint === "" || settings.token === "") {
      if (!missingSettingsLogged) {
        missingSettingsLogged = true;
        console.warn(MISSING_SETTINGS_LOG_LINE);
      }
      return;
    }

    // Before the dial: an unencrypted connection to another machine is a
    // misconfiguration, not a network error — the operator has to change the endpoint, and
    // no retry can do that for them.
    if (isUnencryptedRemoteEndpoint(settings.endpoint)) {
      if (!insecureEndpointLogged) {
        insecureEndpointLogged = true;
        console.warn(INSECURE_ENDPOINT_LOG_LINE);
      }
      return;
    }

    try {
      openSocket(settings);
    } catch {
      // Not a failed dial but a rejected endpoint: `new WebSocket(...)` parses the URL
      // synchronously and throws a `SyntaxError` for anything that is no `ws:`/`wss:` URL,
      // so no `close` event ever arrives. Without this catch the retry loop ends here and
      // the page stays silent until it is reloaded. The error object is not logged: it is
      // not needed to fix a typo, and `settings` next to it carries the token.
      console.error(INVALID_ENDPOINT_LOG_PREFIX, settings.endpoint);
      scheduleReconnect(reconnectAttempt + 1);
    }
  }

  /**
   * Whether the endpoint is a plain `ws://` dial to a machine that is not this one.
   *
   * Only the scheme on a non-loopback host is refused: `wss://` is fine anywhere (TLS over
   * loopback included), and a path after the host changes nothing about who terminates the
   * encryption. An address that is no URL at all answers `false` here — `openSocket`
   * reports that typo as an invalid endpoint, and a second message about the same mistake
   * would only bury the first.
   */
  function isUnencryptedRemoteEndpoint(endpoint) {
    let parsed;
    try {
      parsed = new URL(endpoint);
    } catch {
      return false;
    }
    if (parsed.protocol !== "ws:") return false;
    return !LOOPBACK_HOSTS.includes(parsed.hostname);
  }

  function openSocket(settings) {
    const nextSocket = new WebSocket(settings.endpoint);
    socket = nextSocket;

    nextSocket.addEventListener("open", () => {
      reportConnection(true);
      void sendHello(nextSocket, settings);
    });
    nextSocket.addEventListener("message", (event) => {
      void onMessage(nextSocket, event.data);
    });
    // Without a listener a failed dial shows up as an unhandled error; the `close` event
    // that always follows it is what schedules the retry.
    nextSocket.addEventListener("error", () => {});
    nextSocket.addEventListener("close", (event) => onSocketClosed(nextSocket, event?.code));
  }

  async function sendHello(target, settings) {
    send(target, {
      type: PROTOCOL.TYPES.HELLO,
      protocol: PROTOCOL.VERSION,
      extensionVersion: await readExtensionVersion(),
      browser: await readBrowserIdentity(),
      token: settings.token,
    });
  }

  /**
   * The extension's version, read from `manifest.json` next to this page.
   *
   * `runtime.getManifest` would be the direct way, but it is synchronous and
   * `BC_API.call` settles only through a callback — a promise around it would stay pending
   * forever. A same-origin `fetch` is allowed by the CSP (`connect-src 'self'`) and costs
   * one cached request per connection. The bridge does not read the field, so a failed read
   * costs the field and not the handshake.
   */
  async function readExtensionVersion() {
    try {
      const response = await fetch(new URL("manifest.json", globalThis.location.href).href);
      if (response?.ok !== true) return "";
      const manifest = await response.json();
      return asText(manifest?.version);
    } catch {
      return "";
    }
  }

  /**
   * The browser's name and version, in the shape `extension/bridge.js` sends it.
   *
   * Chromium has no `runtime.getBrowserInfo` (spec 76). `navigator.userAgentData` carries
   * the brands and their versions; when it is missing (Firefox, older engines) the
   * user-agent string is the fallback, and a browser that says neither is `unknown`.
   */
  async function readBrowserIdentity() {
    const data = globalThis.navigator?.userAgentData;
    const brands = Array.isArray(data?.brands) ? data.brands : [];
    // The brand list carries a deliberately fake entry ("Not A Brand"), which is not the
    // browser the operator runs.
    const real = brands.find(
      (entry) => typeof entry?.brand === "string" && !/Not.?A.?Brand/i.test(entry.brand),
    );
    if (real !== undefined) {
      return { name: asText(real.brand), version: asText(real.version) };
    }
    return identityFromUserAgent(asText(globalThis.navigator?.userAgent));
  }

  // Most specific first: `HeadlessChrome/…` would otherwise match `Chrome/…` one character
  // later, and `Safari/537.36` is a compatibility token rather than the brand.
  const USER_AGENT_BRANDS = ["HeadlessChrome", "Chromium", "Chrome", "Edg", "Firefox"];

  function identityFromUserAgent(agent) {
    for (const brand of USER_AGENT_BRANDS) {
      const match = new RegExp(`\\b${brand}/([0-9][0-9.]*)`).exec(agent);
      if (match !== null) return { name: brand, version: match[1] };
    }
    const products = [...agent.matchAll(/([A-Za-z][A-Za-z0-9-]*)\/([0-9][0-9.]*)/g)];
    const last = products.at(-1);
    if (last === undefined) return { name: "unknown", version: "" };
    return { name: last[1], version: last[2] };
  }

  function send(target, message) {
    // A close can race with a pending answer; sending on a closing socket throws.
    if (target.readyState !== WEBSOCKET_OPEN) return;
    target.send(JSON.stringify(message));
  }

  /* ------------------------------------------------------------ the wire */

  async function onMessage(target, raw) {
    const message = parseJsonObject(raw);
    if (message === null) return;

    if (message.type === PROTOCOL.TYPES.WELCOME) {
      onWelcome();
      return;
    }
    if (message.type === PROTOCOL.TYPES.REQUEST) {
      await answerRequest(target, message);
      return;
    }
    // Unknown types stay unanswered on purpose: a newer bridge may send types this version
    // does not know, and inventing a reply is worse than silence. `goodbye` from the bridge
    // is one of them — the sender of that frame is this side, not the server.
  }

  function onWelcome() {
    // The extension's clock is the only one that knows when the handshake finished; the
    // bridge takes `connectedAt` from the status result once `docs/73` builds it.
    connectedAt = new Date().toISOString();
    reconnectAttempt = 0;
  }

  /**
   * One `request` in, one `response` out.
   *
   * No method has a handler yet: the thirteen tools are `docs/73`, stages 4–12. Until then
   * every call — `status` included — is answered with `unsupported_method` instead of
   * silence, because the bridge sends a `status` right after `welcome` and waits for an
   * answer (`bridge-rs/src/hub.rs`). `docs/73` puts its handlers above this fallback and
   * rewrites the case that pins it.
   */
  async function answerRequest(target, request) {
    if (!Number.isInteger(request.id)) return;
    sendResponse(target, request.id, {
      ok: false,
      error: {
        code: UNSUPPORTED_METHOD_CODE,
        message: `unsupported method: ${String(request.method)}`,
      },
    });
  }

  function sendResponse(target, id, payload) {
    send(target, { type: PROTOCOL.TYPES.RESPONSE, id, ...payload });
  }

  function parseJsonObject(raw) {
    if (typeof raw !== "string") return null;

    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return null;
    }
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed;
  }

  /* ------------------------------------------------------- closing, retry */

  function onSocketClosed(closedSocket, code) {
    // A socket that was already replaced must not schedule its own retry, otherwise every
    // reconnect doubles the number of open attempts.
    if (closedSocket !== socket) return;

    socket = null;
    // `connectedAt` describes the current connection; a stale value would make a later
    // status claim a connection time that never happened.
    connectedAt = null;
    reportConnection(false);

    // Our own farewell closed this socket, and the tab is about to disappear with it. A
    // retry from here would reconnect the moment the operator switched off.
    if (leaving) return;

    if (code === PROTOCOL.CLOSE.REPLACED) console.warn(REPLACED_CLOSE_LOG_LINE);
    void reconnectWhenEnabled(reconnectAttempt + 1);
  }

  /**
   * Schedules the next attempt only while the switch says yes.
   *
   * The state is re-read here and not remembered from the last `connect`: the operator can
   * switch off at any time, and an extension that keeps dialling after that is visible only
   * in the bridge log.
   */
  async function reconnectWhenEnabled(attempt) {
    if (!(await bridgeEnabled())) return;
    scheduleReconnect(attempt);
  }

  /**
   * Says goodbye, then closes the socket — in that order, and in one function because the
   * order *is* the contract: a close ends both directions of the connection, and a frame
   * handed to it afterwards never leaves.
   *
   * Answers the coordinator, which waits for this promise before it closes the tab.
   * Without a socket there is nothing to say and nothing to close, and the answer says so
   * instead of pretending.
   */
  async function leave() {
    // Before anything else: a retry that fires in the middle of this would dial the bridge
    // the operator just left.
    leaving = true;
    cancelReconnect();

    const farewellSocket = socket;
    if (farewellSocket === null) return { left: true, saidGoodbye: false };

    send(farewellSocket, { type: PROTOCOL.TYPES.GOODBYE });
    farewellSocket.close(FAREWELL_CLOSE_CODE);
    // Cleared by hand: the `close` event is dispatched asynchronously, and a caller that
    // reads `socket` before it lands would still see a connection that no longer exists.
    socket = null;
    connectedAt = null;
    reportConnection(false);
    return { left: true, saidGoodbye: true };
  }

  /**
   * Tells the coordinator whether the socket stands — the bolt in the toolbar is the only
   * reader.
   *
   * Fire and forget on purpose: a coordinator that is not listening (an extension that was
   * reloaded under this page) must not turn a working connection into a failed call.
   */
  function reportConnection(connected) {
    void tellCoordinator({ type: CONNECTION_MESSAGE, connected });
  }

  async function tellCoordinator(message) {
    try {
      await API.call("runtime.sendMessage", message);
    } catch {
      // No receiver. The icon is a convenience; the socket is the product.
    }
  }

  /**
   * The coordinator's word to this page, on the extension-internal channel.
   *
   * A second listener beside the `callId` listeners of the injection seam (spec 45, built
   * in `docs/73`), and not part of them: that one matches by `callId`, this one by `type`.
   *
   * The answer style is Chromium's, not Firefox's: `return true` keeps the channel open
   * and `sendResponse` answers when the work is done. Returning a promise (the Firefox
   * form) is not what Chromium documents, and the goodbye is exactly the case that has to
   * arrive *after* the farewell frame.
   */
  function listenForTheCoordinator() {
    API.listen("runtime.onMessage", (message, sender, sendResponse) => {
      if (message?.type === STATE_QUERY_MESSAGE) {
        // The coordinator woke up blind: the socket is this page's, so this page is the
        // only one that can answer. `socket` is set from the first dial on, which is
        // exactly what the toolbar's third state means: on, and not yet given up.
        sendResponse({ connected: socket !== null });
        return true;
      }
      if (message?.type !== LEAVE_MESSAGE) return undefined;
      leave().then(sendResponse, () => sendResponse({ left: false, saidGoodbye: false }));
      return true;
    });
  }

  /**
   * `min(30 s, 1 s · 2^(n−1))` plus 0–250 ms jitter. The jitter keeps two extensions that
   * lost the same bridge from retrying in lockstep.
   */
  function scheduleReconnect(attempt) {
    reconnectAttempt = attempt;
    const delayMs = reconnectDelayMs(attempt);
    console.log(`${RECONNECT_LOG_PREFIX} ${delayMs} ms`);
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      void connect();
    }, delayMs);
  }

  function cancelReconnect() {
    if (reconnectTimer === null) return;
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }

  function reconnectDelayMs(attempt) {
    const exponentialMs = PROTOCOL.RECONNECT_BASE_MS * 2 ** (attempt - 1);
    const cappedMs = Math.min(PROTOCOL.RECONNECT_MAX_MS, exponentialMs);
    return cappedMs + jitterMs();
  }

  function jitterMs() {
    return Math.floor(Math.random() * (PROTOCOL.RECONNECT_JITTER_MS + 1));
  }

  console.log(STARTUP_LOG_LINE);
  // Before the dial, or a click in the first second would have nobody to say goodbye to.
  listenForTheCoordinator();
  void connect();
})();
