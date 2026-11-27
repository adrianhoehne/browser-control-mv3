---
description: Eine eigenständige Chromium-Erweiterung für Edge und Chrome, die dieselben vierzehn Werkzeuge über dieselbe Bridge und dasselbe Protokoll anbietet — eigener Code, eigenes Manifest, eigene Tests, kein Umbau am Server.
status: proposed
---

# Die Chromium-Erweiterung

Roadmap-Zeile 33. Der Betreiber will in Chromium-Browsern steuern. Entscheidung vom
2026-11-23: **komplett eigenständig** — eigener Code, eigenes Manifest, eigene Tests.
Gemeinsam bleiben nur die Bridge und das Protokoll (`bridge-rs/src/protocol.rs`,
`VERSION 1`) sowie die Werkzeugnamen und ihre Antworten.

**Der Server wird dafür nicht geändert.** Das ist die Bedingung, an der sich zeigen
wird, ob die Naht zwischen Browser-Seite und MCP-Seite sauber ist.

**Warum eine Spec und nicht vier.** `docs/ROADMAP.md`, Zeile 33, hält fest, dass das
Vorhaben für eine Spec zu groß ist und beim Zuschnitt geteilt werden soll: Protokoll und
Gerüst, Werkzeugfamilien, Laden und Verteilung, Messung in echtem Chrome und Edge. Diese
Spec folgt der Reihenfolge, aber nicht dem Schnitt — die vier Teile hängen an einer
einzigen Naht (dem Protokoll), und ein Gerüst ohne ein einziges Werkzeug ist nicht
abnehmbar. Der Dev plan liefert dafür vierzehn Stufen, die sich als vier Blöcke lesen
lassen; wenn das Gate die Teilung verlangt, ist der Schnitt damit vorbereitet.

## Anlass

Heute läuft nur Firefox. `README.md` und `INSTALL.md` beschreiben Firefox, der Code
ruft durchgehend `browser.*`, und das Manifest trägt Firefox-Felder
(`browser_specific_settings.gecko`, `data_collection_permissions`, `background.scripts`).
Wer Edge oder Chrome steuern will, hat nichts.

Die Chromium-Wege unterscheiden sich an fünf Stellen, und keine davon liegt im
Protokoll:

| Stelle | Firefox heute | Chromium |
|---|---|---|
| API-Objekt | `browser.*` mit Promises | `chrome.*`; Promises erst ab neueren Versionen, sonst Callbacks |
| Hintergrund | `background.scripts` | `background.service_worker`, wird nach 30 s Leerlauf entladen |
| Injektion | `browser.scripting.executeScript` mit `world: "MAIN"` | `chrome.scripting` mit derselben `world`-Angabe, aber anderem Registrierungsweg |
| Screenshot | `browser.tabs.captureTab` | `chrome.tabs.captureVisibleTab` — **nur der sichtbare Bereich** |
| Signierung | AMO, `unlisted`, kostenlos | Edge Add-ons (kostenlos) oder Chrome Web Store (einmalig 5 US-Dollar) |

Der Screenshot ist der einzige Punkt, an dem „gleiche Funktionalität" nicht durch
Portieren zu erreichen ist: `captureVisibleTab` liefert den sichtbaren Ausschnitt,
nicht den ganzen Tab. Was daraus folgt, steht in `## Open questions`.

## Ziel

1. **Dieselben vierzehn Werkzeuge.** `browser_status`, `browser_navigate`,
   `browser_read`, `browser_click`, `browser_type`, `browser_focus`,
   `browser_inspect`, `browser_open_tab`, `browser_close_tab`, `browser_eval`,
   `browser_screenshot`, `browser_frames`, `browser_transcript`, `browser_help` —
   gleiche Namen, gleiche Argumente, gleiche Antwortfelder.
2. **Dasselbe Protokoll.** `hello`/`welcome` mit `protocol: 1`, `request`/`response`,
   `goodbye`. Die Bridge erkennt keinen Unterschied.
3. **Eigener Code.** Kein gemeinsames Modul mit der Firefox-Fassung. Was doppelt
   aussieht, bleibt doppelt: zwei Clients, ein Protokoll.
4. **Eigene Tests.** Die Fälle der Chromium-Fassung prüfen die Chromium-Fassung, mit
   derselben Sorgfalt wie `test/extension.test.js` und `test/bridge.test.js`.
5. **Der Server bleibt unberührt.** Keine Zeile in `bridge-rs/**`, kein neues Feld im
   Protokoll.
6. **Ein Betriebsmodell, das ohne Store funktioniert.** Die Erweiterung lädt in Edge
   und Chrome als entpackte Erweiterung; ein Store-Eintrag ist eine eigene Entscheidung.
7. **Der Screenshot-Unterschied ist dokumentiert, nicht ausgeglichen.** In Chromium
   liefert `browser_screenshot` den sichtbaren Ausschnitt. Das steht in `README.md`; die
   Beschreibung in `bridge-rs/src/mcp/tools.rs` sagt schon „visible viewport" und bleibt
   unberührt (Entscheidung vom 2026-11-26).

## Der Vertrag

| Feld | Regel |
|---|---|
| Ort | `chromium/` neben `extension/` — eigenes Verzeichnis, eigenes Manifest, eigener Code |
| Manifest | `manifest_version: 3`, `background.service_worker`, `permissions: [tabs, storage, webRequest, scripting]`, `host_permissions: ["<all_urls>"]` |
| API | `chrome.*`; ein eigener Promise-Wrapper im Projekt, **keine** neue Abhängigkeit |
| Protokoll | unverändert: `ws://127.0.0.1:8110`, `protocol: 1`, Token wie bei Firefox |
| Werkzeuge | dieselben vierzehn Namen und Antwortfelder; `test/` prüft die Feldlisten gegen `bridge-rs/src/mcp/tools.rs` |
| Optionen | dieselben vier Schalter, alle aus: Toolbar, Passwortfelder, Code-Auswertung, Screenshots |
| Tunnel | derselbe gepinnte Tab (`bridge.html`) hält den Socket offen, weil der Service Worker nach 30 s entladen wird |
| Verteilung | entpackt laden; kein Store-Eintrag in diesem Increment |
| Sprache | Code und Meldungen englisch, wie das Repo es verlangt |

## Non-goals

- **Kein Store-Eintrag.** Edge Add-ons und Chrome Web Store sind eigene Vorgänge mit
  eigenen Prüfungen; sie brauchen eine eigene Spec und eigene Texte.
- **Keine gemeinsame Codebasis.** Kein Umbau der Firefox-Erweiterung zu einer
  Bibliothek, kein Bündeln, kein Transpiler.
- **Keine Änderung an `bridge-rs/**`.** Auch nicht am Protokoll.
- **Keine zweite Bridge.** Eine Bridge, zwei Clients.
- **Kein Safari, kein Firefox-Android.**
- **Kein Manifest V2.** Chromium hat MV2 ab Chrome 127 in Stable abgeschaltet (die
  Enterprise-Ausnahme endete 2025); die Kurzform von `web_accessible_resources` und
  `background.scripts` lädt dort nicht mehr. Diese Erweiterung ist MV3, wie die
  Firefox-Fassung seit `docs/43` — Betreiberentscheidung vom 2026-11-26.
- **Keine Versprechen zur Gleichheit der Pixel.** Der Screenshot ist der eine Punkt,
  an dem Chromium weniger liefert; siehe `## Open questions`.

## Touch boundary

| Erlaubt | Nicht erlaubt |
|---|---|
| `chromium/**` (neu) | `extension/**`, `bridge-rs/**` |
| `test/chromium-*.test.js` (neu), `test/bundle/bundle.test.js` (zweites Paket) | `test/extension.test.js`, `test/bridge.test.js` |
| `scripts/e2e/chromium-run.mjs`, `scripts/e2e/chromium-extension.mjs` (neu), `scripts/e2e/beacon.mjs` (additiv) | `scripts/e2e/run.mjs`, `scripts/e2e/build-test-extension.mjs` |
| `.github/workflows/test.yml` (ein Job `e2e-chromium`, additiv), `test/ci/workflow.test.js` (ein Fall für diesen Job) | die bestehenden Jobs und Fälle |
| `package.json` (`test`-Sammelmuster, `test:bundle`), `scripts/bundle.sh`, `test/chromium-options.test.js` | neue Abhängigkeiten |
| `README.md`, `INSTALL.md`, `CONTRIBUTING.md` (eine Zahl), `docs/README.md`, `docs/ROADMAP.md` | `scripts/parity/**`, `scripts/sign.sh` |

## Testing

Ein Name, eine Stelle: die Fallnamen hier sind dieselben, die die Kriterien und die
Stufen nennen.

| Datei | Fall | Was er beweist |
|---|---|---|
| `test/chromium-manifest.test.js` | `chromiumManifest_shouldDeclareTheSamePermissionsAsFirefox` | dieselben vier Berechtigungen, `<all_urls>` als Host-Berechtigung, `service_worker` statt `scripts` |
| `test/chromium-manifest.test.js` | `chromiumManifest_shouldCarryNoFirefoxOnlyKeys` | kein `browser_specific_settings`, kein `data_collection_permissions` |
| `test/chromium-manifest.test.js` | `chromiumManifest_shouldUseTheObjectFormOfWebAccessibleResources` | `web_accessible_resources[0].resources` ist ein Feld — die Kurzform `["page-agent.js"]` lässt Chromium die Erweiterung ablehnen (gemessen an Chromium 157) |
| `test/chromium-tools.test.js` | `chromiumToolNames_shouldNameTheFourteenToolsOfTheBridge` | die vierzehn Namen aus `bridge-rs/src/mcp/tools.rs` sind im Chromium-Client belegt; der Fall prüft **13 bzw. 14 nicht-leer** |
| `test/chromium-tools.test.js` | `chromiumMethods_shouldBeTheThirteenWireMethodsOfTheBridge` | die dreizehn Methoden aus `bridge-rs/src/protocol.rs`; ebenfalls nicht-leer |
| `test/chromium-tools.test.js` | `chromiumAnswerFields_browser_<name>_shouldMatchTheRustFieldList` (14 Fälle) | je Werkzeug dieselben Antwortfelder, gelesen aus `EXPECTED_RETURNS`/`MEASURED_RETURNS` in `bridge-rs/tests/help_contract.rs` |
| `test/chromium-api.test.js` | `chromiumApi_shouldAnswerOnTheCallbackPathWhenChromeHasNoPromises` | der Promise-Wrapper trägt Callback und Thenable |
| `test/chromium-socket.test.js` | `chromiumSocket_shouldSendHelloWithProtocolOne` | `hello` trägt `protocol: 1` und das Token |
| `test/chromium-worker.test.js` | `chromiumWorker_shouldOpenExactlyOnePinnedBridgeTab` | der Worker öffnet genau einen gepinnten Brücken-Tab |
| `test/chromium-worker.test.js` | `chromiumWorker_shouldRebuildTheTabAfterTheOperatorClosedIt` | der Tab wird nach dem Schließen wieder aufgebaut |
| `test/chromium-page-agent.test.js` | `chromiumInjection_shouldInjectThePageAgentFileIntoTheIsolatedWorld` | Injektion eines Files, nicht einer Funktion, in die isolierte Welt |
| `test/chromium-page-agent.test.js` | `chromiumInjection_shouldWaitForOneAnswerPerFrame` | je Frame genau eine Antwort, gezählt über den Rückweg |
| `test/chromium-behaviour.test.js` | `chromiumNavigate_shouldAnswerTheFieldsOfTheRustList`, `chromiumOpenTab_shouldAnswerTheFieldsOfTheRustList`, `chromiumCloseTab_shouldAnswerTheFieldsOfTheRustList`, `chromiumFocus_shouldAnswerTheFieldsOfTheRustList` (4) | Stufe 6: die vier Tab-Werkzeuge |
| `test/chromium-behaviour.test.js` | `chromiumRead_shouldAnswerOffsetCharsAndTotalChars` (1) | Stufe 7 |
| `test/chromium-behaviour.test.js` | `chromiumClick_shouldRefuseAmbiguousTextWithCandidates`, `chromiumType_shouldRefuseAPasswordFieldWhileTheSwitchIsOff` (2) | Stufe 8 |
| `test/chromium-behaviour.test.js` | `chromiumInspect_shouldCarryOffscreenForEveryElement` (1) | Stufe 9 |
| `test/chromium-behaviour.test.js` | `chromiumEval_shouldInjectWithWorldMain` (1) | Stufe 10 |
| `test/chromium-behaviour.test.js` | `chromiumScreenshot_shouldActivateTheTabBeforeTheCapture`, `chromiumScreenshot_shouldNotActivateATabThatIsAlreadyInFront`, `chromiumScreenshot_shouldNeverPassATabToCaptureVisibleTab` (3) | Stufe 11 |
| `test/chromium-behaviour.test.js` | `chromiumTranscript_shouldReadTheModelInTheMainWorld` (1) | Stufe 12 |
| `test/chromium-options.test.js` | `chromiumOptions_shouldDefaultAllFourSwitchesToOff` | Endpunkt, Token und die vier Schalter, alle aus |
| `test/chromium-e2e.test.js` | `chromiumE2E_shouldRunBrowserFree` | der E2E-Test startet **keinen** Browser; er prüft nur die Naht-Dateien (Anker, Pfade). Sonst wäre `npm test` auf jeder Maschine ohne Chromium rot |
| `test/ci/workflow.test.js` | `workflow_chromiumE2eJob_shouldRunOnLinuxWithTheLinuxBinary` | der Job `e2e-chromium` hat Runner, `needs: unit`, Artefakt-Hop und `E2E_BINARY` — dieselben Zeilen, die `docs/40` für den Firefox-Job festhält |
| `scripts/e2e/chromium-run.mjs` | voller Lauf | der Agent öffnet eine Seite, liest sie, klickt, und der Klick ist **von der Seite** belegt (`hits: 2`) — im echten Chromium (Entscheidung vom 2026-11-26) |

`scripts/parity.sh` bleibt unverändert und ist **kein** Beweis für den Chromium-Client:
er misst die Bridge mit `test/fixtures/fake-extension.mjs`.

## Acceptance criteria

Heute gemessen: `npm test` ⇒ `586 pass`, `# fail 0`; `scripts/parity.sh --impl rust
--check` ⇒ `7/7 wie erwartet`; `git diff --stat -- bridge-rs/` ⇒ leer.

1. **Die Antwortfelder sind je Werkzeug belegt, gegen die Chromium-Seite** — die
   Vergleichsseite ist `Object.keys(answer.result)` aus einem VM-Lauf von
   `chromium/bridge.js` mit Stubs (dieselbe Technik wie `test/extension.test.js`), also
   rot, solange das Werkzeug nicht antwortet:

   ```
   npm test 2>&1 | grep -cE '^ok [0-9]+ - chromiumAnswerFields_browser_'   # ⇒ 14 (13 Werkzeuge + help-Wächter)
   npm test 2>&1 | grep -cE '^ok [0-9]+ - chromiumMethods_shouldBeTheThirteenWireMethodsOfTheBridge'  # ⇒ 1
   ```

   Der Methodenfall liest `chromium/protocol.js` gegen `bridge-rs/src/protocol.rs`. Die
   Werkzeugnamen sind kein Client-Inventar — vierzehn Namen stehen in
   `bridge-rs/src/mcp/tools.rs`, die Feldlisten in `bridge-rs/tests/help_contract.rs`.

   **Vergleichsregel:** verschachtelte Felder werden auf ihre nackten Namen geflacht, wie
   `help_contract.rs` es tut (`type` eines Fensters, `href`/`top` eines Frames, die zwölf
   Namen eines `elements`-Eintrags). `status`, `inspect` und `frames` werden geflacht
   verglichen, sonst stünden vier Namen gegen dreizehn.

   **Der `browser_help`-Fall ist ein Wächter:** er prüft, dass `chromium/protocol.js`
   **keine** `help`-Methode führt (die Bridge beantwortet `browser_help` selbst,
   `help_contract.rs:246` führt dafür eine leere Soll-Menge). Er ist damit von Anfang an
   grün und zählt nicht zu den dreizehn echten Feldprüfungen; Kriterium 1 pinnt deshalb
   `13` echte Fälle plus diesen Wächter.

2. **Das Manifest ist Chromium-konform** (die Objektform ist Pflicht — die Kurzform
   lehnt Chromium ab, gemessen an 157):

   ```
   node -p "JSON.parse(require('fs').readFileSync('chromium/manifest.json')).background"
   # ⇒ { service_worker: 'background.js' }
   node -p "JSON.parse(require('fs').readFileSync('chromium/manifest.json')).web_accessible_resources[0].resources"
   # ⇒ [ 'page-agent.js' ]
   grep -c 'browser_specific_settings' chromium/manifest.json   # ⇒ 0
   ```
3. **Die Berechtigungen sind dieselben:**

   ```
   diff <(node -p "JSON.parse(require('fs').readFileSync('chromium/manifest.json')).permissions.sort().join(' ')") \
        <(node -p "JSON.parse(require('fs').readFileSync('extension/manifest.json')).permissions.sort().join(' ')")
   # ⇒ keine Ausgabe
   ```
4. **Der Server ist unberührt** (Wächter, kein Schnittstellenbeweis):
   `git diff --stat -- bridge-rs/` ⇒ keine Ausgabe, und
   `bash scripts/parity.sh --impl rust --check` ⇒ `7/7 wie erwartet`.
5. **Die Chromium-Tests laufen mit:** `npm test` ⇒ `# fail 0` und `# pass 626`
   (586 + 40 neue Fälle: 27 aus der Testing-Tabelle ohne den CI-Fall, der in `test:ci`
   läuft, plus 13 Verhaltensfälle).
6. **Ein E2E-Ablauf lädt die Erweiterung, verbindet den Socket und bedient sie:**
   `node scripts/e2e/chromium-run.mjs` ⇒ `extension connected`, `e2e: ok`, `e2e: hits=2`.
   Der Ablauf folgt `docs/40` und geht darüber hinaus: `browser_open_tab` auf `/page`,
   `browser_read` (`text` enthält `beacon`), `browser_click` auf `#again`, dann meldet
   `/state` `hits: 2` — der Klick ist von der Seite belegt. Dazu `browser_screenshot`:
   der Lauf prüft, dass ein Bild zurückkommt (`bytes` > 0, `activated` als Feld) — der
   einzige zugestandene Verhaltensunterschied bekommt damit einen Live-Beleg. `scripts/e2e/run.mjs` hat
   weder `read` noch `click`; „derselbe Ablauf" wäre eine falsche Beschreibung.
7. **Der Screenshot-Unterschied ist dokumentiert, und zwar neu:**

   ```
   grep -cF 'In Chromium the screenshot covers the visible area of the tab only' README.md  # ⇒ 1
   ```

   Der Satz, der heute dort steht ("the visible part of the tab"), handelt von Firefox und
   beweist nichts — deshalb pinnt das Kriterium den neuen Satz (heute `0`).
8. **Der CI-Job ist gepinnt:**
   `npm run test:ci 2>&1 | grep -cE '^ok [0-9]+ - workflow_chromiumE2eJob_shouldRunOnLinuxWithTheLinuxBinary'`
   ⇒ `1`.

## Dev plan

1. **Manifest, Promise-Wrapper, Protokoll.** `chromium/manifest.json` (MV3,
   `background.service_worker`, dieselben vier Berechtigungen und `<all_urls>`, `action`,
   `options_ui`, `web_accessible_resources: [{ resources: ["page-agent.js"], matches: ["<all_urls>"] }]`
   (die Kurzform `["page-agent.js"]` ist MV2 und lässt Chromium die Erweiterung ablehnen —
   am 2026-11-26 an Chromium 157 gemessen), gleiche Version und
   gleicher CSP-Eintrag wie `extension/manifest.json`), `chromium/protocol.js` (dreizehn
   `METHODS`, `VERSION 1`, `CLOSE`, `INJECTION_REPLY_TIMEOUT_MS` = 5000), die vier
   Symbole als **PNG** in `chromium/icons/` (Chromium zeichnet die SVG der Firefox-Fassung
   nicht — am 2026-11-26 gemessen), `chromium/api.js`; `test/chromium-manifest.test.js`,
   `test/chromium-api.test.js`. `api.js` ist der einzige Ort mit `chrome.`:
   `call(fn, thisArg, args)` ruft mit Callback, liest `chrome.runtime.lastError` im
   Callback und nimmt ein Thenable nur, wenn eines zurückkommt (erste Antwort gewinnt) —
   damit ist die Promise-Frage je Methode und Version erledigt, ohne
   `webextension-polyfill`.
   Proof: `node -p "JSON.parse(require('fs').readFileSync('chromium/manifest.json')).background"`
   ⇒ `{ service_worker: 'background.js' }`; `npm test` ⇒ `^ok 1 -
   chromiumApi_shouldAnswerOnTheCallbackPathWhenChromeHasNoPromises`;
   `grep -rn "\.\./extension" chromium/` ⇒ keine Ausgabe.
2. **Der Paritätsmaßstab, bevor ein Werkzeug entsteht.** `test/chromium-tools.test.js`
   liest nur: die vierzehn Namen aus `bridge-rs/src/mcp/tools.rs`, die dreizehn Methoden
   aus der Gruppe `methods` in `bridge-rs/src/protocol.rs`, die Feldlisten aus
   `bridge-rs/tests/help_contract.rs` (`EXPECTED_RETURNS` 5 + `MEASURED_RETURNS` 9,
   `browser_help` mit `&[]`). Verglichen wird gegen Rust-Text, nicht gegen
   Firefox-JavaScript — kein gemeinsames Modul.
   Proof: `npm test` ⇒ `^ok [0-9]+ - chromiumToolNames_shouldNameTheFourteenToolsOfTheBridge` ⇒ `1`,
   `^ok [0-9]+ - chromiumMethods_shouldBeTheThirteenWireMethodsOfTheBridge`.
3. **Service Worker und gepinnter Tab.** `chromium/background.js` (Port von
   `extension/background.js` ohne Container), `chromium/bridge.html`, `chromium/bridge.js`
   (Einstellungen, `connect`, `sendHello`, `welcome`, `goodbye`, Backoff,
   `reportConnection`); `test/chromium-worker.test.js`, `test/chromium-socket.test.js`.
   Der Worker hält keinen Socket und keinen Zustand über einen Weckruf hinaus: er öffnet
   `bridge.html` `pinned` und repariert es bei `tabs.onRemoved`, `onUpdated`
   (`discarded`, fremde URL) und `runtime.onStartup`, Liste der Listener auf oberster
   Ebene (MV3-Pflicht). `getBrowserInfo` fehlt in Chromium: die Kennung kommt aus
   `navigator.userAgentData`, Rückfall User-Agent, dann `unknown`. `bridgeTabId` ist ein
   Hinweis, die Wahrheit liefert
   `tabs.query({url: bridgeUrl()})`. Entlädt Chromium den Worker nach 30 s, verliert das
   nichts — der Socket lebt im Tab (`docs/42`).
   **Bauauflage für die Testkopie** (`scripts/e2e/build-test-extension.mjs`, `SEAMS`):
   drei Anker müssen zeichengleich stehen, sonst scheitert Stufe 13 an „seam moved":

   ```
   const DEFAULT_ENDPOINT = "ws://127.0.0.1:8110";
         token: asText(stored[TOKEN_KEY]),
   const DEFAULT_BRIDGE_ENABLED = false;      // in bridge.js UND background.js
   ```

   Proof: `^ok [0-9]+ - chromiumWorker_shouldOpenExactlyOnePinnedBridgeTab`,
   `^ok [0-9]+ - chromiumWorker_shouldRebuildTheTabAfterTheOperatorClosedIt`,
   `^ok [0-9]+ - chromiumSocket_shouldSendHelloWithProtocolOne`.
3b. **Optionsseite.** `chromium/options.html`, `chromium/options.js` (Port von
   `extension/options.html` und `options.js`): Endpunkt, Token, die vier Schalter, der
   Hinweis auf den sichtbaren Ausschnitt beim Screenshot; `test/chromium-options.test.js`.
   Beweis: `^ok [0-9]+ - chromiumOptions_shouldDefaultAllFourSwitchesToOff`.
4. **`status`.** `collectStatus`, Tab-Speicher (`agentTabIds` in `storage.local`),
   `toTabSummary`; die Filterung nach `cookieStoreId` entfällt (Chromium hat das Feld
   nicht), an ihre Stelle tritt `!tab.incognito`. Felder unverändert.
   Proof: `^ok [0-9]+ - chromiumAnswerFields_browser_status_shouldMatchTheRustFieldList` ⇒ `1`.
5. **Injection-Naht und Seitenagent** (muss vor jedem Werkzeug stehen, das die Seite
   befragt — `navigate` wartet über `settleAgentTab` auf den Seitenagenten, `read` fragt
   ihn für den Seitentext): `chromium/page-agent.js` (Port der DOM-Ops aus
   `extension/page-agent.js`), in `chromium/bridge.js`: `injectScript`, `askPageAgent`,
   `createReplyCollection`, `sendPageMessage`; `test/chromium-page-agent.test.js`.
   Chromium: `chrome.scripting.executeScript({target: {tabId, allFrames: true} oder
   {tabId, frameIds: [0]}, files: ["page-agent.js"]})`. Die Frame-Id kommt aus dem
   **Rückweg** (`chrome.runtime.sendMessage` → `sender.frameId`); auf dem Hinweg ist
   `sender.frameId` `undefined` (2026-11-26 an Chromium 157 gemessen). Zustellung mit
   `chrome.tabs.sendMessage(tabId, msg, {frameId: 0})`; `world` bleibt weg, der Agent
   gehört in die isolierte Welt.
   Proof: `^ok [0-9]+ - chromiumInjection_shouldInjectThePageAgentFileIntoTheIsolatedWorld` ⇒ `1`,
   `^ok [0-9]+ - chromiumInjection_shouldWaitForOneAnswerPerFrame` ⇒ `1`.
6. **`navigate`, `open_tab`, `close_tab`, `focus`.** Port von `startNavigation`,
   `waitForTabComplete`, `navigationResult`, `openAgentTab`, `createTabBelowTheLimit`
   (`AGENT_TAB_LIMIT` 5), `closeAgentTab`, `focusAgentTab`, `pageSlots` je Tab; alle
   `tabs`/`windows`-Aufrufe über `api.js`.
   Proof: je Werkzeug ein Verhaltensfall plus
   `^ok [0-9]+ - chromiumAnswerFields_browser_navigate_shouldMatchTheRustFieldList` ⇒ `1`
   (dasselbe für die drei anderen).
7. **`read`.** `readAgentTabPage`, `readRequestParams` (`offset`, `maxChars`, `mode`),
   `settleAgentTab`, `pageResultOf`, `offsetOutOfRangeMessageFor`.
   Proof: `^ok [0-9]+ - chromiumRead_shouldAnswerOffsetCharsAndTotalChars` ⇒ `1` plus Feldlistfall.
8. **`click` und `type`.** `clickAgentTab`, `clickResult`, `clickOutcomeOf`,
   `textAmbiguousMessageFor`, `noMatchMessageFor`, `typeAgentTab`, `typeResult`,
   `passwordFieldsAllowed`.
   Proof: `^ok [0-9]+ - chromiumClick_shouldRefuseAmbiguousTextWithCandidates` ⇒ `1`,
   `^ok [0-9]+ - chromiumType_shouldRefuseAPasswordFieldWhileTheSwitchIsOff`.
9. **`inspect`.** `inspectAgentTab`, `inspectResultOf`, `inspectPageRequest`; die
   `>>>`-Regel bleibt im Seitenagent.
   Proof: `^ok [0-9]+ - chromiumInspect_shouldCarryOffscreenForEveryElement` ⇒ `1` plus Feldlistfall.
9b. **`frames`.** `framesAgentTab`, `framesResultOf` (Port aus `extension/bridge.js`);
   `test/chromium-behaviour.test.js` bekommt
   `chromiumFrames_shouldAnswerTabIdUrlCountAndTheFrameList`. Ohne diese Stufe fehlt ein
   Werkzeug: die dreizehn Wire-Methoden enthalten `frames`.
   Proof: `^ok [0-9]+ - chromiumFrames_shouldAnswerTabIdUrlCountAndTheFrameList` ⇒ `1`.
10. **`eval` in der Seitenwelt.** `evalInPage`, `evalAgentTab`, `evalResultOf`, injiziert
    als `chrome.scripting.executeScript({target, world: "MAIN", args: [code, limits,
    want], func: evalInPage})`. Geprüft in der Chrome-Doku zu `scripting`:
    `ScriptInjection.world` mit `ExecutionWorld.MAIN` seit Chrome 95 — derselbe Name wie
    in Firefox. Ersatzweg taugt nicht: eine Datei in die MAIN-Welt zu injizieren hilft
    nicht, weil `chrome.runtime` dort fehlt; dann bleibt nur der Verzicht auf `eval` mit
    einem Eintrag unter `## Bekannte Lücken`.
    Proof: `^ok [0-9]+ - chromiumEval_shouldInjectWithWorldMain` ⇒ `1` plus Feldlistfall.
11. **`screenshot`.** `captureTabOnce` → `chrome.tabs.captureVisibleTab(tab.windowId,
    {format: "png"})`. `captureAgentTab` aktiviert den Tab **nur, wenn er nicht schon
    aktiv ist** (`tab.active !== true`), und setzt `activated` genauso wie Firefox: `true`
    nur nach einem echten Wechsel, `false` wenn der Tab schon vorn war (`docs/20`,
    `docs/21`). Scheitert die Aufnahme trotz aktivem Tab, ist der nächste Griff
    `windows.update(windowId, { focused: true })` — dieselbe Bewegung, die `browser_focus`
    macht; ob er erlaubt ist, entscheidet der Betreiber, weil er das Fenster nach vorn
    holt. Die Schrumpf-Leiter bleibt. Grenze:
    `captureVisibleTab` nimmt keine `tabId`, liefert nur den sichtbaren Ausschnitt des
    aktiven Tabs und ist auf zwei Aufrufe je Sekunde begrenzt
    (`tabs.MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND`).
    Proof: `^ok [0-9]+ - chromiumScreenshot_shouldActivateTheTabBeforeTheCapture` ⇒ `1`,
    `^ok [0-9]+ - chromiumScreenshot_shouldNeverPassATabToCaptureVisibleTab`.
12. **`transcript`.** `watchTranscriptCaptionWire` (`chrome.webRequest.onBeforeRequest`,
    Filter `*://*.youtube.com/api/timedtext*`, nur beobachtend),
    `transcriptCaptionWireOf`, die Wartefunktionen, `transcriptAgentTab`,
    `restoreTranscriptPlayer`. Ein Unterschied, den die Tabelle oben nicht nennt: der
    Firefox-Agent liest das Playermodell über `window.wrappedJSObject`
    (`extension/page-agent.js:1776`); das Feld gibt es in Chromium nicht, und die
    isolierte Welt sieht die Seitenvariablen nicht. Ersatz: die Modell-Lesung läuft als
    eigene `func`-Injection in die Seitenwelt (`world: "MAIN"`) und gibt nur Spuren,
    `audioTracks` und Namen zurück.
    Proof: `^ok [0-9]+ - chromiumTranscript_shouldReadTheModelInTheMainWorld` ⇒ `1` plus
    Feldlistfall.
13. **Der E2E gegen Chromium und sein CI-Job.** Neu `scripts/e2e/chromium-run.mjs` und
    `scripts/e2e/chromium-extension.mjs` (dieselben drei Anker wie
    `build-test-extension.mjs`, `grep -Fc` ⇒ 1 je Datei), additiv ein Knopf `#again` in
    `scripts/e2e/beacon.mjs`, `test/chromium-e2e.test.js`, ein Job `e2e-chromium` in
    `.github/workflows/test.yml`; `run.mjs` und `build-test-extension.mjs` bleiben
    unverändert. Ablauf wie `docs/40`: Binary, Token, Testkopie, Bridge auf 18810/18811,
    Beacon 18990, Browser starten, auf `extension connected` warten, über MCP
    `browser_open_tab` auf `/page` (Treffer 1), `browser_read` (`text` enthält `beacon`),
    `browser_click` auf `#again` (`clicked: true`), warten bis `/state` `hits: 2` meldet,
   dazu `browser_screenshot` (Bild kommt zurück) —
    der Klick ist von der Seite belegt, nicht nur von der Antwort. Browser:
    `E2E_CHROMIUM`, sonst `chromium`, `chromium-browser`, `google-chrome`,
    `microsoft-edge`. **Arbeitsverzeichnis unter `$HOME`, nicht unter `/tmp`:** ein
    snap-Chromium sieht `/tmp` nicht und meldet „Manifest-Datei fehlt" (am 2026-11-26
    gemessen); `E2E_CHROMIUM_WORK` darf es überschreiben. Flags
    `--user-data-dir=<work> --no-first-run
    --disable-features=DisableLoadExtensionCommandLineSwitch
    --disable-extensions-except=<dir> --load-extension=<dir> --headless=new`; Aufräumen
    nach PID, nie nach Muster.
    Proof: `node scripts/e2e/chromium-run.mjs --self-check` ⇒ `seams ok: endpoint=1
    token=1 state=1` (kein Port, kein Browser); voller Lauf ⇒ `e2e: ok`, `e2e: hits=2`.
14. **Paket und Doku.** `scripts/bundle.sh` baut zusätzlich
    `dist/browser-control-<version>-chromium.zip` aus `chromium/` (die portablen Zip
    bleiben bei ihren 7 Einträgen), ein Fall in `test/bundle/bundle.test.js`, der englische Satz
    über den sichtbaren Ausschnitt in `README.md`, ein Abschnitt „Chromium (Chrome, Edge)"
    in `INSTALL.md`.
    Proof: `bash scripts/bundle.sh; echo $?` ⇒ 0; `unzip -Z1 dist/*-chromium.zip | grep -c .`
    ⇒ Anzahl der Dateien in `chromium/`; `npm run test:bundle; echo $?` ⇒ 0, mit 10
    Fällen (vorher 9); `CONTRIBUTING.md`, Zeile 92, wird dabei von 9 auf 10 gezogen. Status,
    `docs/ROADMAP.md` und `docs/PROJECT-STATE.md` zieht der Orchestrator nach
    (`CONTRIBUTING.md`, Schritt 7).

### What could go wrong

- **`--load-extension` braucht den Schalter.** Am 2026-11-26 an Chromium 157 gemessen:
  lädt mit `--disable-features=DisableLoadExtensionCommandLineSwitch`, ohne ihn nicht.
  Den Schalter immer mitgeben, unbranded Chromium bevorzugen, bei Fehlschlag `--version`
  des Browsers drucken. Ersatzweg:
  `Extensions.loadUnpacked` über das DevTools-Protokoll (`--remote-debugging-pipe`,
  `--enable-unsafe-extension-debugging`), rund 100 Zeilen CDP ohne Abhängigkeit — eine
  Betreiberentscheidung, keine stille Annahme.
- **Der Service Worker ist die größte Unbekannte, und er trägt nichts:** Socket,
  Einstellungen und Tab-Speicher liegen in `bridge.html` (`docs/42`). Kein
  `setInterval`, kein Keepalive-Trick.
- **`captureVisibleTab` hat Nebenwirkungen:** keine `tabId`, aktiver Tab nötig, Quote
  2/s; `activated` sagt das dem Agenten. Eine Aufnahme eines Fensters im Hintergrund ist
  ungemessen — der E2E deckt genau eine ab.
- **Drei Firefox-Eigenheiten fehlen in Chromium,** die die Tabelle oben nicht nennt:
  `wrappedJSObject` (Stufe 12), `cookieStoreId` (Stufe 4), `getBrowserInfo` (Stufe 3,
  Kennung aus `navigator.userAgentData`/User-Agent, Rückfall `unknown`; die Bridge liest
  das Feld nicht, `hub.rs`, `parse_hello`).
- **Zwei Clients, eine Bridge:** Chromium verdrängt Firefox mit `4409`, erwartet; beide
  antworten mit Backoff, nicht mit einer Schleife.
- **Kriterium 4 bleibt eine Nicht-Änderung:** `git diff --stat -- bridge-rs/`;
  `scripts/parity.sh` misst mit `test/fixtures/fake-extension.mjs` und kennt keinen
  Chromium-Client (`scripts/parity/**` ist gesperrt). Beweis für gleiches Verhalten ist
  der E2E aus Stufe 13.

### Ordering and dependencies

1 → 2 → 3 → 3b → 4 ist die feste Kette bis zum ersten Werkzeug. Danach hängt keine Stufe
von einer späteren ab: **5 (Naht) vor allem**, was die Seite befragt — also 6 bis 12;
6 vor 7, 8 und 9; 12 setzt 5, 6 und 10 voraus; 13 setzt alle dreizehn Methoden voraus,
14 nicht. Die Feldlistfälle aus 2 wachsen mit jeder Stufe — ein Werkzeug ohne
seinen `chromiumAnswerFields_*`-Fall gilt als nicht gebaut.

### What the next increment inherits

- **Zeilenabdeckung für `chromium/**`** (`scripts/coverage.mjs` misst weiter nur
  `extension/**`).
- **Store-Eintrag** (Edge Add-ons, Chrome Web Store) samt Signierung und Texten.
- **`browser_help` bleibt Bridge-Sache** — kein Client bekommt einen vierzehnten Handler.
- **Rückstellung des vorherigen Tabs nach einem Screenshot** ist nicht entschieden.
- **Ein Windows-Lauf des Chromium-E2E** (der Firefox-E2E läuft auf `windows-latest`).

## Bekannte Lücken

- **Kein Store, also keine Signatur.** Entpackt laden heißt: der Betreiber bestätigt
  den Entwicklermodus. In Edge und Chrome verschwindet die Erweiterung nicht, sie
  verlangt nur bei jedem Start eine Bestätigung, je nach Einstellung.
- **Der Screenshot ist kleiner.** `captureVisibleTab` liefert den sichtbaren Ausschnitt;
  Chromium und Firefox antworten damit unterschiedlich groß (Entscheidung vom
  2026-11-26: dokumentieren, nicht ausgleichen).
- **Keine Übersetzung.** Die Chromium-Fassung spricht Englisch wie die Firefox-Fassung.
- **Der Betreiber hat die Chromium-Seite nicht gemessen.** Alles hier ist aus dem
  Firefox-Code und der Chromium-Dokumentation abgeleitet, nicht an einem laufenden
  Edge oder Chrome geprüft.

## Open questions

**Keine offene Frage.** `--load-extension` ist am 2026-11-26 gemessen: Chromium 157 (snap)
lädt eine entpackte Erweiterung mit
`--disable-features=DisableLoadExtensionCommandLineSwitch --load-extension=…`, der Service
Worker bootet. Fällt der Schalter in einer künftigen Version, bleibt
`Extensions.loadUnpacked` über das DevTools-Protokoll (rund 100 Zeilen ohne Abhängigkeit);
das wäre dann eine eigene Spec.

Betreiberentscheidungen vom 2026-11-26 stehen fest: der Screenshot wird nur dokumentiert
(kein Zusammensetzen, kein eigenes Antwortfeld); die zweite Verbindung ersetzt die erste,
wie heute (`4409`, `REPLACED`), also muss Roadmap-Zeile 34 nicht vorher gebaut werden; die
Prüfung umfasst einen E2E-Ablauf gegen Chromium.

## Review

| Runde | Datum | Urteil | Kernpunkte |
|---|---|---|---|
| 1 | 2026-11-26 | `nicht bestanden` | 24 Befunde; die schweren: Stufe 5 hing an Stufe 6; Kriterium 1 war ohne Chromium-Code grün; Kriterium 5 sagte „steigt" statt einer Zahl; `test/e2e` und `test/bundle.test.js` gibt es nicht; `web_accessible_resources` in der MV2-Kurzform lässt Chromium die Erweiterung ablehnen (gemessen); Optionsseite fehlte im Plan; die Seam-Anker der Testkopie waren nicht vorgegeben; snap-Chromium sieht `/tmp` nicht (gemessen) |
| 2 | 2026-11-26 | `nicht bestanden` | Kriterium 1 war mit zwei Zeilen Testcode grün, ohne `chromium/`; `# pass 610` widersprach dem eigenen Plan (39 neue Fälle ⇒ 625); der Abhängigkeitsabsatz ließ Stufe 5 weiter an 6 hängen; der Dev-Plan-Vorspann zitierte überholte Kriterien; drei Testdateien und zwölf Verhaltensfälle fehlten in `## Testing`; Kriterium 6 hatte kein Kommando; Stufe 14 nannte weiter `test/bundle.test.js` |
| 3 | 2026-11-26 | `nicht bestanden` | `browser_frames` hatte keine Stufe (zwölf von dreizehn Methoden gebaut); `# pass 625` war um eins zu klein (40 neue Fälle ⇒ 626); Kriterium 7 war heute schon grün und unterschied „README nachgezogen" nicht von „unberührt"; die Vergleichsregel für verschachtelte Felder fehlte (geflacht gegen 13 Namen); der `browser_help`-Fall hatte nichts zu vergleichen; SVG-Symbole trotz gegenteiliger Messung; drei Fallnamen nur abgekürzt; `--load-extension`-Bullet widersprach der geschlossenen Frage |
| 4 | 2026-11-26 | **dritter Block** | Befunde eingearbeitet; nach `CONTRIBUTING.md`, Schritt 4, wird die Spec jetzt geteilt statt weiter durchgerungen |

## Log

- **2026-11-26, angelegt.** Roadmap-Zeile 33, Betreiberentscheid vom 2026-11-23
  (eigenständig) und vom 2026-11-26 („gleiche Funktionalität wie Firefox"). Die fünf
  Unterschiede zwischen den Browser-Familien sind oben aufgeführt; vier davon sind
  Portierarbeit, einer — der Screenshot — ist eine Entscheidung.
- **2026-11-26, Dev plan vom Architekten und drei Korrekturen am Spec-Text.** Der Plan
  hat vierzehn Stufen. Er zeigte zwei Fehler in den Kriterien: Kriterium 1 suchte die
  Werkzeugnamen im Firefox-Client (dort stehen sie nicht — die Quelle ist
  `bridge-rs/src/mcp/tools.rs`, und `browser_help` beantwortet die Bridge selbst), und
  Kriterium 8 suchte einen deutschen Satz in einem englischen `README.md`. Beide sind
  korrigiert. Die Touch boundary nennt jetzt `scripts/e2e/**` und den CI-Job, ohne die
  Kriterium 7 nicht prüfbar ist.

- **2026-11-26, Runde 1 eingearbeitet.** Erledigt: Die Injection-Naht steht als Stufe 5
  **vor** `navigate` (das über `settleAgentTab` auf sie wartet). Kriterium 1 beweist jetzt
  etwas: 14 Antwortfeld-Fälle, die Methoden- und Namensfälle mit „nicht leer" statt eines
  Quellzählers, der schon vor dem Bau grün war. Kriterium 5 nennt eine Zahl statt „steigt"
  (586 + 24 = 610). `scripts/e2e/run.mjs` statt `test/e2e`; `test/bundle/bundle.test.js`
  statt `test/bundle.test.js` (der falsche Pfad wäre in den `test/*.test.js`-Glob gefallen
  und hätte `npm test` auf jeder Maschine ohne Zips rot gemacht). `web_accessible_resources`
  steht in der Objektform — die Kurzform lässt Chromium die Erweiterung ablehnen, an 157
  gemessen — und Kriterium 2 prüft sie. Die Optionsseite ist Stufe 3b mit eigenem Fall. Die
  drei Seam-Anker der Testkopie stehen wörtlich in Stufe 3. `activated` folgt der
  Firefox-Bedeutung (nur bei echtem Tabwechsel `true`); der Fensterfokus ist als nächster
  Griff genannt. Der CI-Job `e2e-chromium` hat Runner, `needs`, Artefakt und einen Fall in
  `test/ci/workflow.test.js`. Der E2E legt sein Arbeitsverzeichnis unter `$HOME` an, weil
  snap-Chromium `/tmp` nicht sieht (gemessen). `--load-extension` ist als **gemessen**
  beschrieben (Chromium 157 mit Schalter) statt aus Sekundärquellen; der CDP-Ersatzweg
  steht als offene Betreiberfrage. `test/chromium-e2e.test.js` startet keinen Browser.
  Ziel 7 zeigt nicht mehr auf die gesperrte `tools.rs`. Die parity-Zeile sagt, dass sie
  **kein** Beweis für den Chromium-Client ist. Dazu ein Absatz zum Roadmap-Zuschnitt
  („warum eine Spec und nicht vier"). Offen bleiben als Nachlauf: PNG-Symbole (SVG zeichnet
  Chromium nicht, gemessen), die gemeinsamen E2E-Ports 18810/18811/18990 und die
  Zeilenabdeckung für `chromium/**`.

- **2026-11-26, Runde 2 eingearbeitet.** Kriterium 1 hat eine benannte Vergleichsseite
  (`Object.keys(answer.result)` aus einem VM-Lauf von `chromium/bridge.js` mit Stubs) und
  ist damit rot, bis die Werkzeuge antworten; der Namensfall ist gestrichen, der
  Methodenfall liest `chromium/protocol.js` gegen `protocol.rs`. Kriterium 5 pinnt `# pass
  625` (39 neue Fälle: 24 aus der Tabelle ohne den CI-Fall plus 16 Verhaltensfälle) und
  verliert den Satz, der sich dem Ist anpasste. Der Abhängigkeitsabsatz nennt jetzt
  „5 vor 6 bis 12, 6 vor 7 bis 9, 12 setzt 5, 6 und 10 voraus". Der Vorspann unter
  `## Dev plan`, der die alten Kriterien zitierte, ist gelöscht. `## Testing` führt
  `chromium-worker`, `chromium-page-agent` und die dreizehn Verhaltensfälle. Kriterium 6 ging
  in Kriterium 7 auf (es ist derselbe Beleg) und nennt `extension connected`, `e2e: ok`,
  `e2e: hits=2` sowie den Screenshot-Live-Beleg; die falsche Klammer „derselbe Ablauf wie
  `run.mjs`" ist weg, weil `run.mjs` weder `read` noch `click` hat. Stufe 14 nennt
  `test/bundle/bundle.test.js` und die Zahl 10 für `test:bundle`; `CONTRIBUTING.md`
  (Zeile 92) steht dafür in der Touch boundary. Die Frame-Id in Stufe 5 kommt aus dem
  Rückweg (auf dem Hinweg ist `sender.frameId` `undefined`, gemessen). Kriterium 7 pinnt
  `visible (area|part)`, weil `README.md` heute „the visible part of the tab" sagt. Die
  offene Frage zu `--load-extension` ist geschlossen (Messung steht), damit `active`
  zulässig bleibt.

- **2026-11-26, Runde 3 eingearbeitet — und der dritte Block ist erreicht.** Erledigt:
  `# pass 626` (586 + 40: 27 aus der Tabelle ohne CI-Fall plus 13 Verhaltensfälle; die
  Rechnung 24 + 16 war falsch); Kriterium 7 pinnt einen Satz, den erst der Bau erzeugt
  („In Chromium the screenshot covers the visible area of the tab only", heute `0`) statt
  eines Satzes, der schon dasteht und von Firefox handelt; die Vergleichsregel für
  verschachtelte Felder steht in Kriterium 1 (geflacht wie `help_contract.rs`); der
  `browser_help`-Fall ist als Wächter benannt (er prüft, dass `chromium/protocol.js` keine
  `help`-Methode führt); `browser_frames` hat eine Stufe (9b) und einen Fall; die Symbole
  sind **PNG** (Chromium zeichnet die SVG nicht, gemessen); `getBrowserInfo`-Rückfall steht
  in Stufe 3 statt in der Risikoliste; die Zeilennummer heißt `1776`; der
  `--load-extension`-Bullet widerspricht nicht mehr der geschlossenen Frage; die
  Touch boundary nennt `test:bundle`; die vier Verhaltensfall-Namen sind ausgeschrieben;
  der Log zählt dreizehn statt zwölf.

  **Damit ist der dritte Block erreicht.** `CONTRIBUTING.md`, Schritt 4, verlangt die
  Teilung; `docs/ROADMAP.md`, Zeile 33, sagt dasselbe. Der Schnitt ist im Abschnitt
  „Warum eine Spec und nicht vier" vorbereitet. Er wird als eigener Akt vollzogen, nicht
  durch eine weitere Runde ersetzt.
