---
description: Der erste von vier Teilen einer eigenständigen Chromium-Erweiterung für Edge und Chrome — Manifest (MV3), Promise-Wrapper um chrome.*, Service Worker, gepinnter Brücken-Tab, Optionsseite; null Werkzeuge, die baut docs/73.
status: proposed
---

# Die Chromium-Erweiterung

Roadmap-Zeile 33. Der Betreiber will in Chromium-Browsern steuern. Entscheidung vom
2026-11-23: **komplett eigenständig** — eigener Code, eigenes Manifest, eigene Tests.
Gemeinsam bleiben nur die Bridge und das Protokoll (`bridge-rs/src/protocol.rs`,
`VERSION 1`) sowie die Werkzeugnamen und ihre Antworten.

**Der Server wird dafür nicht geändert.** Das ist die Bedingung, an der sich zeigen
wird, ob die Naht zwischen Browser-Seite und MCP-Seite sauber ist.

**Warum geteilt.** Die frühere Fassung deckte vierzehn Stufen ab und blockte dreimal im
Review; `CONTRIBUTING.md`, Schritt 4, und `docs/ROADMAP.md`, Zeile 33, verlangen dann die
Teilung. Diese Spec behält das Gerüst und den Socket (Stufen 1, 2, 3, 3b).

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

**Die vier Teile.** `docs/72` (diese Spec) baut Gerüst und Socket, `docs/73` die dreizehn
Werkzeuge, `docs/75` den E2E in echtem Chromium, `docs/74` Paket und Doku — das Paket
zuletzt, weil es den Doku-Satz setzt. Jede der vier hat ihre eigenen Kriterien.

1. **Dasselbe Gerüst wie die Firefox-Fassung:** Manifest, `api.js` als einziger Ort mit
   `chrome.`, Service Worker, gepinnter Brücken-Tab, Optionsseite mit drei Kästchen; der
   vierte Schalter (Toolbar) ist `DEFAULT_BRIDGE_ENABLED` in `bridge.js` und `background.js`.
   Die dreizehn Werkzeuge baut `docs/73-chromium-werkzeuge.md`.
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
| Werkzeuge | dieselben vierzehn Namen und Antwortfelder; die Feldlisten stehen in `bridge-rs/tests/help_contract.rs`, die Namen in `bridge-rs/src/mcp/tools.rs` |
| Optionen | dieselben vier Schalter, alle aus: Toolbar (`DEFAULT_BRIDGE_ENABLED`, Stufe 3), Passwortfelder, Code-Auswertung, Screenshots (drei Kästchen auf der Seite) |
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
- **Keine Werkzeuge.** `docs/73`; hier entsteht nur, was den Socket und die Einstellungen trägt.
- **Kein Paket, keine Doku.** `docs/74`.
- **Keine Messung im echten Chromium.** `docs/75`.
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
| `chromium/manifest.json`, `chromium/api.js`, `chromium/protocol.js`, `chromium/background.js`, `chromium/bridge.html`, `chromium/bridge.js` (Gerüst, Einstellungen, Socket), `chromium/options.html`, `chromium/options.js`, `chromium/icons/*.png` (neu) | `chromium/page-agent.js` und die Werkzeug-Handler (`docs/73`), `extension/**`, `bridge-rs/**` |
| `test/chromium-manifest.test.js`, `test/chromium-api.test.js`, `test/chromium-socket.test.js`, `test/chromium-worker.test.js`, `test/chromium-options.test.js`, `test/chromium-tools.test.js` (neu) | `test/extension.test.js`, `test/bridge.test.js`, `test/bundle/bundle.test.js` (gehört zu `docs/74`) |
| — | `scripts/bundle.sh`, `README.md`, `INSTALL.md`, `CONTRIBUTING.md`, `package.json` (gehören zu `docs/74`) |
| — | `scripts/e2e/**`, `.github/workflows/**` (gehören zu `docs/75`); Stufe 3 nennt ihre Anker nur als Bauauflage |
| `docs/README.md`, `docs/ROADMAP.md` (Statuszeilen, Orchestrator) | `scripts/parity/**`, `scripts/sign.sh`, neue Abhängigkeiten |

## Testing

| Datei | Fall | Was er beweist |
|---|---|---|
| `test/chromium-manifest.test.js` | `chromiumManifest_shouldDeclareTheSamePermissionsAsFirefox` | dieselben vier Berechtigungen, `<all_urls>` als Host-Berechtigung, `service_worker` statt `scripts` |
| `test/chromium-manifest.test.js` | `chromiumManifest_shouldCarryNoFirefoxOnlyKeys` | kein `browser_specific_settings`, kein `data_collection_permissions` |
| `test/chromium-manifest.test.js` | `chromiumManifest_shouldUseTheObjectFormOfWebAccessibleResources` | `web_accessible_resources[0].resources` ist ein Feld — die Kurzform lehnt Chromium ab (gemessen an 157) |
| `test/chromium-api.test.js` | `chromiumApi_shouldAnswerOnTheCallbackPathWhenChromeHasNoPromises` | der Promise-Wrapper trägt Callback und Thenable |
| `test/chromium-tools.test.js` | `chromiumToolNames_shouldNameTheFourteenToolsOfTheBridge` | die vierzehn Namen aus `tools.rs` (Wächter: grün, sobald die Datei existiert) |
| `test/chromium-tools.test.js` | `chromiumMethods_shouldBeTheThirteenWireMethodsOfTheBridge` | `chromium/protocol.js` gegen die dreizehn Methoden in `protocol.rs` |
| `test/chromium-socket.test.js` | `chromiumSocket_shouldSendHelloWithProtocolOne` | `hello` trägt `protocol: 1` und das Token |
| `test/chromium-socket.test.js` | `chromiumSocket_shouldAnswerStatusWithUnsupportedMethod` | solange `status` keinen Handler hat (`docs/73`, Stufe 4): der Client antwortet `unsupported_method` (`protocol.rs`), statt die Anfrage zu verschlucken. **`docs/73` schreibt diesen Fall beim Bau von Stufe 4 um** — er steht dort in der Boundary |
| `test/chromium-socket.test.js` | `chromiumSocket_shouldBackOffInsteadOfLoopingAfterA4409` | `4409` (REPLACED) führt zu Backoff, nicht zu einer Wiederholschleife |
| `test/chromium-worker.test.js` | `chromiumWorker_shouldOpenExactlyOnePinnedBridgeTab` | genau ein gepinnter Brücken-Tab |
| `test/chromium-worker.test.js` | `chromiumWorker_shouldRebuildTheTabAfterTheOperatorClosedIt` | der Tab wird nach dem Schließen wieder aufgebaut |
| `test/chromium-options.test.js` | `chromiumOptions_shouldDefaultTheThreePageSwitchesToOff` | die drei Kästchen der Optionsseite (Passwortfelder, Code-Auswertung, Screenshots) stehen aus; der vierte Schalter ist `DEFAULT_BRIDGE_ENABLED` aus Stufe 3 |

Die Antwortfelder je Werkzeug und ihr Verhalten prüft `docs/73-chromium-werkzeuge.md`
(14 Feldlisten, 13 Verhaltensfälle, 2 Naht-Fälle). Paket und Doku: `docs/74`. Der E2E
in echtem Chromium: `docs/75`.

## Acceptance criteria

Heute gemessen: `npm test` ⇒ `586 pass`, `# fail 0`; `scripts/parity.sh --impl rust
--check` ⇒ `7/7 wie erwartet`; `git diff --stat -- bridge-rs/` ⇒ leer.

1. **Das Manifest ist Chromium-konform** (die Objektform ist Pflicht — die Kurzform lehnt
   Chromium ab, gemessen an 157):

   ```
   node -p "JSON.parse(require('fs').readFileSync('chromium/manifest.json')).background.service_worker"
   # ⇒ background.js   (kein Objekt: 'type': 'module' bleibt erlaubt)
   node -p "JSON.parse(require('fs').readFileSync('chromium/manifest.json')).web_accessible_resources[0].resources"
   # ⇒ [ 'page-agent.js' ]
   node -p "require('./chromium/manifest.json').version === require('./extension/manifest.json').version"
   # ⇒ true
   node -p "JSON.stringify(require('./chromium/manifest.json').content_security_policy) === JSON.stringify(require('./extension/manifest.json').content_security_policy)"
   # ⇒ true
   node -e "const m=require('./chromium/manifest.json'),fs=require('fs');const i=Object.values(m.icons??{});if(!i.length)process.exit(1);process.exit(i.every(p=>{const f='chromium/'+p;if(!p.endsWith('.png')||!fs.existsSync(f))return false;const b=fs.readFileSync(f);return b.length>8&&b.subarray(1,4).toString()==='PNG'})?0:1)"
   # ⇒ Exit 0; scheitert ohne icons-Block, bei fehlendem Pfad und bei einer leeren Datei
   grep -c 'browser_specific_settings' chromium/manifest.json   # ⇒ 0
   ```

   Nebenbei: `extension/manifest.json` hat gar keinen `icons`-Block, nur
   `action.default_icon` auf ein SVG. Ein Manifest, das einen Icon-Pfad nennt, der nicht
   existiert oder den Chromium nicht zeichnet, verhindert das Laden.
2. **Die Berechtigungen sind dieselben** (ein `node`-Befehl, keine Prozesssubstitution —
   `docs/29` hat `npm run check` aus demselben Grund auf ein Skript umgestellt):

   ```
   node -e "const a=require('./chromium/manifest.json'),b=require('./extension/manifest.json');\
   const s=x=>JSON.stringify([...x.permissions].sort());\
   process.exit(s(a)===s(b)&&JSON.stringify(a.host_permissions)===JSON.stringify(b.host_permissions)?0:1)"
   # ⇒ Exit 0
   ```
3. **Gerüst, Protokoll, Socket und Einstellungen sind belegt** (ein Lauf, dann greppen —
   ein Lauf statt sechs):

   ```
   npm test > /tmp/bc-test.log 2>&1; echo $?    # ⇒ 0
   grep -cE '^ok [0-9]+ - chromiumManifest_' /tmp/bc-test.log   # ⇒ 3
   grep -cE '^ok [0-9]+ - chromiumApi_'      /tmp/bc-test.log   # ⇒ 1
   grep -cE '^ok [0-9]+ - chromiumSocket_'   /tmp/bc-test.log   # ⇒ 3
   grep -cE '^ok [0-9]+ - chromiumWorker_'   /tmp/bc-test.log   # ⇒ 2
   grep -cE '^ok [0-9]+ - chromiumOptions_'  /tmp/bc-test.log   # ⇒ 1
   grep -cE '^ok [0-9]+ - chromiumToolNames_|^ok [0-9]+ - chromiumMethods_' /tmp/bc-test.log  # ⇒ 2
   ```

   **Die zwei Kernaussagen des Gerüsts**, ohne die Kriterium 3 die halbe Spec nicht prüft:

   ```
   grep -rn 'chrome\.' chromium/*.js | grep -v '^chromium/api.js:'    # ⇒ keine Ausgabe
   grep -c 'WebSocket' chromium/background.js                          # ⇒ 0
   ```

   Das erste ist Stufe 1 wörtlich („`api.js` ist der einzige Ort mit `chrome.`"), das zweite
   Stufe 3 („der Worker hält keinen Socket").
4. **Der Server ist unberührt** (gegen den Arbeitsbaum und gegen die Basis `2f53ba7`, den
   Commit vor der Chromium-Arbeit; `git diff` gegen den Index wäre nach dem Commit blind):
   `git status --porcelain -- bridge-rs/ extension/` ⇒ keine Ausgabe,
   `git log --oneline 2f53ba7..HEAD -- bridge-rs/ extension/` ⇒ keine Ausgabe, und
   `bash scripts/parity.sh --impl rust --check` ⇒ `7/7 wie erwartet`.
5. **Der Unit-Lauf bleibt grün:** `npm test` ⇒ `# fail 0` und `# pass 598`
   (586 + 12 Fälle: 10 Zeilen aus `## Testing` — 3 Manifest, 1 `api`, 3 Socket, 2 Worker,
   1 Options — plus die 2 Paritätsfälle aus Stufe 2).

## Dev plan

1. **Manifest, Promise-Wrapper, Protokoll.** `chromium/manifest.json` (MV3,
   `background.service_worker`, dieselben vier Berechtigungen und `<all_urls>`, `action`,
   `options_ui`, `web_accessible_resources: [{ resources: ["page-agent.js"], matches: ["<all_urls>"] }]`
   (die Kurzform `["page-agent.js"]` ist MV2 und lässt Chromium die Erweiterung ablehnen —
   am 2026-11-26 an Chromium 157 gemessen), gleiche Version und
   gleicher CSP-Eintrag wie `extension/manifest.json`), `chromium/protocol.js` (dreizehn
   `METHODS`, `VERSION 1`, `CLOSE`, `INJECTION_REPLY_TIMEOUT_MS` = 5000), die vier
   Symbole als **PNG** in `chromium/icons/` (Chromium zeichnet die SVG der Firefox-Fassung
   nicht — am 2026-11-26 gemessen) samt `icons`-Block im Manifest
   (`{16, 32, 48, 128}`), `chromium/api.js`; `test/chromium-manifest.test.js`,
   `test/chromium-api.test.js`. `api.js` ist der einzige Ort mit `chrome.`:
   `call(fn, thisArg, args)` ruft mit Callback, liest `chrome.runtime.lastError` im
   Callback und nimmt ein Thenable nur, wenn eines zurückkommt (erste Antwort gewinnt) —
   damit ist die Promise-Frage je Methode und Version erledigt, ohne
   `webextension-polyfill`.
   Proof: `node -p "JSON.parse(require('fs').readFileSync('chromium/manifest.json')).background"`
   ⇒ `{ service_worker: 'background.js' }`; `npm test` ⇒ `^ok [0-9]+ -
   chromiumApi_shouldAnswerOnTheCallbackPathWhenChromeHasNoPromises` ⇒ `1`;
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
   **Bauauflage für die Testkopie:** dieselben drei Anker wie in
   `scripts/e2e/build-test-extension.mjs` (`SEAMS`, Zeile 54–75) müssen zeichengleich
   stehen, sonst scheitert der E2E aus `docs/75` an „seam moved". Diese Datei fasst
   dieser Increment nicht an:

   ```
   const DEFAULT_ENDPOINT = "ws://127.0.0.1:8110";
         token: asText(stored[TOKEN_KEY]),
   const DEFAULT_BRIDGE_ENABLED = false;
   ```

   Der dritte Anker steht in **zwei** Dateien: `bridge.js` und `background.js`.

   Proof: `^ok [0-9]+ - chromiumWorker_shouldOpenExactlyOnePinnedBridgeTab`,
   `^ok [0-9]+ - chromiumWorker_shouldRebuildTheTabAfterTheOperatorClosedIt` ⇒ `1`,
   `^ok [0-9]+ - chromiumSocket_shouldSendHelloWithProtocolOne` ⇒ `1` — diese eine Datei
   schreibt beim Bau von `docs/73` Stufe 4 auch den `status`-Fall um (siehe Boundary dort).
   `^ok [0-9]+ - chromiumSocket_shouldSendHelloWithProtocolOne`.

3b. **Optionsseite.** `chromium/options.html`, `chromium/options.js` (Port von
   `extension/options.html` und `options.js`): Endpunkt, Token, die drei Kästchen, der
   Hinweis auf den sichtbaren Ausschnitt beim Screenshot; `test/chromium-options.test.js`.
   Drei Kästchen, nicht vier: der Toolbar-Schalter (`DEFAULT_BRIDGE_ENABLED = false`) lebt
   in `bridge.js` und `background.js` (Stufe 3, `docs/44`).
   Beweis: `^ok [0-9]+ - chromiumOptions_shouldDefaultTheThreePageSwitchesToOff` ⇒ `1`.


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
  `wrappedJSObject` (Stufe 12 in `docs/73`), `cookieStoreId` (Stufe 4 in `docs/73`),
  `getBrowserInfo` (Stufe 3,
  Kennung aus `navigator.userAgentData`/User-Agent, Rückfall `unknown`; die Bridge liest
  das Feld nicht, `hub.rs`, `parse_hello`).
- **Zwei Clients, eine Bridge:** Chromium verdrängt Firefox mit `4409`, erwartet; beide
  antworten mit Backoff, nicht mit einer Schleife.
- **Kriterium 4 bleibt eine Nicht-Änderung:** `git status --porcelain` und `git log 2f53ba7..HEAD -- bridge-rs/ extension/`;
  `scripts/parity.sh` misst mit `test/fixtures/fake-extension.mjs` und kennt keinen
  Chromium-Client (`scripts/parity/**` ist gesperrt). Beweis für gleiches Verhalten ist
  der E2E aus Stufe 13.

### Ordering and dependencies

1 → 2 → 3 → 3b ist die feste Kette dieser Spec. Die Stufen ab 4 (`status`) stehen in
`docs/73-chromium-werkzeuge.md`: dort zuerst `status`, dann die Naht (5), dann die
Werkzeuge. Danach `docs/75` (E2E) und `docs/74` (Paket) — das Paket zuletzt, weil es den
Doku-Satz aus `README.md` setzt. Die Feldlistfälle aus 2 wachsen mit jeder Stufe — ein Werkzeug ohne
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
- **Die automatische `status`-Anfrage der Bridge bleibt unbeantwortet.** `hub.rs:471`
  schickt direkt nach `welcome` ein `status`. Diesen Increment gibt es `status` noch nicht
  (Stufe 4 liegt in `docs/73`); der Client antwortet `unsupported_method`, und die Bridge
  verwirft die Ablehnung still. Das ist Absicht, kein Fehler.
- **Der Screenshot ist kleiner.** `captureVisibleTab` liefert den sichtbaren Ausschnitt;
  Chromium und Firefox antworten damit unterschiedlich groß (Entscheidung vom
  2026-11-26: dokumentieren, nicht ausgleichen). Der Satz in `README.md` entsteht in
  `docs/74`.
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
| 4 | 2026-11-26 | **dritter Block** | Befunde eingearbeitet; nach `CONTRIBUTING.md`, Schritt 4, geteilt statt weiter durchgerungen |
| 1 (geteilt) | 2026-11-26 | `nicht bestanden` | das Argument gegen die eigene Teilung stand noch im Text; `# pass 594` war um zwei zu klein (die zwei Paritätsfälle aus Stufe 2 fehlten); der Socket hatte keinen Laufzeitbeweis für `welcome`/Backoff; die automatische `status`-Anfrage der Bridge war unerklärt; die Touch boundary gab die halbe Nachbarschaft frei; Stufe 4 galt an drei Stellen als hier; die Optionsseite hat drei Kästchen; Kriterium 4 war nach dem Commit blind |
| 2 (geteilt) | 2026-11-26 | `nicht bestanden` | `# pass 599` war um eins zu groß (die Greps zählen 12, nicht 13); die zwei Paritätsfälle fehlten in `## Testing`; die Icon-Prüfung war vakuum-grün; die Boundary gab `test/bundle/bundle.test.js` weiter; Kriterium 4 war für den Implementer vakuum-grün und der Bullet sagte das Gegenteil; der Proof in Stufe 1 pinnte `^ok 1 -` |
| — | 2026-11-26 | **geteilt** | `docs/72` behält Gerüst und Socket (Stufen 1, 2, 3, 3b); Werkzeuge → `docs/73`, Messung → `docs/75`, Paket und Doku → `docs/74` |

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

- **2026-11-26, geteilt.** `CONTRIBUTING.md`, Schritt 4, nach dem dritten Block, und
  `docs/ROADMAP.md`, Zeile 33, mit demselben Auftrag. Diese Spec behält, was den Socket
  und die Einstellungen trägt (Stufen 1, 2, 3, 3b). Die Werkzeugfamilien stehen in
  `docs/73-chromium-werkzeuge.md` (Stufen 4 bis 12), Paket und Doku in
  `docs/74-chromium-paket.md` (Stufe 14), die Messung in `docs/75-chromium-messung.md`
  (Stufe 13). Die Stufentexte sind wörtlich die des Architekten.

- **2026-11-26, Runde 2 der geteilten Fassung eingearbeitet.** `# pass 598` (586 + 12:
  zehn Zeilen aus `## Testing` plus die zwei Paritätsfälle). Die zwei Werkzeugfälle stehen
  jetzt auch in `## Testing` — sie entstehen in Stufe 2, nicht in `docs/73`. Die
  Icon-Prüfung scheitert, solange kein `icons`-Block da ist oder ein Pfad fehlt (vorher
  war `every` auf einem leeren Objekt `true`). `test/bundle/bundle.test.js` ist aus der
  Boundary gestrichen; sie gehört `docs/74`. Kriterium 4 prüft `git status --porcelain`
  **und** `git log 2f53ba7..HEAD` gegen Arbeitsbaum und Basis, weil `git diff` gegen den
  Index nach dem Commit blind ist; der Bullet unter „What could go wrong" sagt dasselbe.
  Der Proof in Stufe 1 pinnt `^ok [0-9]+ -` statt `^ok 1 -`. Der Socket-Fall prüft
  `status` (im Protokoll, hier ohne Handler) statt einer erfundenen Methode. Die
  Seam-Anker sind als Verweis auf `build-test-extension.mjs` formuliert, ohne die Datei
  anzufassen; der Kommentar aus dem Zaun ist herausgezogen. Die Nummerierung heißt überall
  „Stufen 1, 2, 3, 3b"; `docs/73` umfasst 4 bis 12. Die Review-Tabelle trägt die Runden 1
  und 2 der geteilten Fassung, die frühere Fassung steht darüber.
