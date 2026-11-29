---
description: Der erste von fünf Teilen einer eigenständigen Chromium-Erweiterung — Manifest (MV3), api.js als einziger chrome.-Ort, protocol.js, PNG-Symbole und die Paritätsprüfung (14 Werkzeugnamen, 13 Draht-Methoden); Socket und Optionsseite baut docs/76.
status: active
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
Teilung. Diese Spec behält Manifest, `api.js`, `protocol.js`, die Symbole und die
Paritätsprüfung (Stufen 1 und 2). Der Socket steht in `docs/76-chromium-socket.md`.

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

**Die fünf Teile, in dieser Reihenfolge:** `docs/72` (diese Spec) Manifest, `api.js`,
`protocol.js`, Symbole und Parität → `docs/76` Service Worker, gepinnter Tab,
Optionsseite → `docs/73` die dreizehn Werkzeuge → `docs/75` E2E in echtem Chromium →
`docs/74` Paket und Doku. Der zweite Schnitt teilt den ersten Block der Roadmap-Zeile 33
(„Protokoll und Gerüst"); deshalb sind es fünf Teile und nicht vier.
1. **Das Manifest und der Zugang zur API:** MV3 mit `service_worker`, dieselben vier
   Berechtigungen, `api.js` als einziger Ort mit `chrome.`, PNG-Symbole im `icons`-Block.
   Die dreizehn Werkzeuge baut `docs/73-chromium-werkzeuge.md`.
2. **Dasselbe Protokoll.** `hello`/`welcome` mit `protocol: 1`, `request`/`response`,
   `goodbye`. Die Bridge erkennt keinen Unterschied.
3. **Eigener Code.** Kein gemeinsames Modul mit der Firefox-Fassung. Was doppelt
   aussieht, bleibt doppelt: zwei Clients, ein Protokoll.
4. **Eigene Tests.** Die Fälle der Chromium-Fassung prüfen die Chromium-Fassung, mit
   derselben Sorgfalt wie `test/extension.test.js`. `test/bridge.test.js` gibt es seit
`docs/38` nicht mehr.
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
- **Kein Socket, kein Worker, keine Optionsseite.** `docs/76-chromium-socket.md`.
- **Keine Werkzeuge.** `docs/73`.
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
| `chromium/manifest.json`, `chromium/api.js`, `chromium/protocol.js`, `chromium/icons/*.png` (neu) | `chromium/background.js`, `chromium/bridge.*`, `chromium/options.*` (`docs/76`); `chromium/page-agent.js` und die Werkzeug-Handler (`docs/73`); `extension/**`, `bridge-rs/**` |
| `test/chromium-manifest.test.js`, `test/chromium-api.test.js`, `test/chromium-tools.test.js` (neu) | `test/chromium-socket.test.js`, `test/chromium-worker.test.js`, `test/chromium-options.test.js` (`docs/76`); `test/extension.test.js` (unberührt, keinem Teil zugeteilt), `test/bundle/bundle.test.js` (`docs/74`) |
| — | `scripts/bundle.sh`, `README.md`, `INSTALL.md`, `CONTRIBUTING.md`, `package.json` (gehören zu `docs/74`) |
| — | `scripts/e2e/**`, `.github/workflows/**` (gehören zu `docs/75`) |
| `docs/README.md`, `docs/ROADMAP.md` (Statuszeilen, Orchestrator) | `scripts/parity/**`, `scripts/sign.sh`, neue Abhängigkeiten |

## Testing

| Datei | Fall | Was er beweist |
|---|---|---|
| `test/chromium-manifest.test.js` | `chromiumManifest_shouldDeclareTheSamePermissionsAsFirefox` | dieselben vier Berechtigungen, `<all_urls>` als Host-Berechtigung, `service_worker` statt `scripts` |
| `test/chromium-manifest.test.js` | `chromiumManifest_shouldCarryNoFirefoxOnlyKeys` | kein `browser_specific_settings`, kein `data_collection_permissions` |
| `test/chromium-manifest.test.js` | `chromiumManifest_shouldUseTheObjectFormOfWebAccessibleResources` | `web_accessible_resources[0].resources` ist ein Feld — die Kurzform lehnt Chromium ab (gemessen an 157) |
| `test/chromium-api.test.js` | `chromiumApi_shouldAnswerOnTheCallbackPathWhenChromeHasNoPromises` | der Promise-Wrapper trägt Callback und Thenable **und** macht `chrome.runtime.lastError` zur Ablehnung, statt `undefined` zu liefern |
| `test/chromium-api.test.js` | `chromiumApi_shouldReachChromeOnlyThroughAPath` | beide Felder sind pfadbasiert, und **jedes Argument kommt in seiner Reihenfolge an**: der Stub protokolliert `["tabs.captureVisibleTab", 7, {format: "png"}]` für `call("tabs.captureVisibleTab", 7, {format: "png"})` und `["webRequest.onBeforeRequest", handler, {urls: […]} ]` für `listen(...)`; ein unbekannter Pfad wird abgelehnt |
| `test/chromium-tools.test.js` | `chromiumToolNames_shouldNameTheFourteenToolsOfTheBridge` | die Methodenwerte als `browser_<name>` plus `browser_help` gegen die vierzehn Namen aus `tools.rs` |
| `test/chromium-tools.test.js` | `chromiumMethods_shouldBeTheThirteenWireMethodsOfTheBridge` | `chromium/protocol.js` gegen die dreizehn Methoden in `protocol.rs` |

Socket, Worker und Optionsseite prüft `docs/76-chromium-socket.md` (6 Fälle). Werkzeuge:
`docs/73`. Messung: `docs/75`. Paket und Doku: `docs/74`.

## Acceptance criteria

Heute gemessen: `npm test` ⇒ `586 pass`, `# fail 0`; `scripts/parity.sh --impl rust
--check` ⇒ `7/7 wie erwartet`; `git status --porcelain -- bridge-rs/ extension/` ⇒ leer.

1. **Das Manifest ist Chromium-konform** (die Objektform ist Pflicht — die Kurzform lehnt
   Chromium ab, gemessen an 157):

   ```
   node -p "JSON.parse(require('fs').readFileSync('chromium/manifest.json')).manifest_version"   # ⇒ 3
   node -p "JSON.parse(require('fs').readFileSync('chromium/manifest.json')).background.service_worker"
   # ⇒ background.js
   node -p "JSON.parse(require('fs').readFileSync('chromium/manifest.json')).action.default_icon"
   # ⇒ icons/bridge-off.png
   node -p "JSON.parse(require('fs').readFileSync('chromium/manifest.json')).web_accessible_resources[0].resources"
   # ⇒ [ 'page-agent.js' ]
   node -p "require('./chromium/manifest.json').version === require('./extension/manifest.json').version"
   # ⇒ true
   node -p "JSON.stringify(require('./chromium/manifest.json').content_security_policy) === JSON.stringify(require('./extension/manifest.json').content_security_policy)"
   # ⇒ true
   grep -c 'browser_specific_settings' chromium/manifest.json   # ⇒ 0
   node -e "require('./chromium/protocol.js');console.log(globalThis.BC_PROTOCOL.VERSION)"      # ⇒ 1
   node -e "require('./chromium/protocol.js');console.log(globalThis.BC_PROTOCOL.CLOSE.REPLACED)"  # ⇒ 4409
   node -e "require('./chromium/protocol.js');console.log(globalThis.BC_PROTOCOL.INJECTION_REPLY_TIMEOUT_MS)"  # ⇒ 5000
   # require() auf eine ESM-Datei braucht Node >= 22.12 (hier v22.23.1)
   node -e "require('./extension/protocol.js');const a=JSON.stringify(globalThis.BC_PROTOCOL);delete globalThis.BC_PROTOCOL;require('./chromium/protocol.js');console.log(a===JSON.stringify(globalThis.BC_PROTOCOL)?'same':'drift');process.exit(a===JSON.stringify(globalThis.BC_PROTOCOL)?0:1)"  # ⇒ same, Exit 0
   # verglichen wird in derselben Schlüsselreihenfolge wie `extension/protocol.js`
   # (JSON.stringify ist ordnungssensitiv)
   node -p "JSON.parse(require('fs').readFileSync('chromium/manifest.json')).options_ui.page"  # ⇒ options.html
   node -p "Object.keys(JSON.parse(require('fs').readFileSync('chromium/manifest.json')).icons).join(',')"  # ⇒ 16,32,48,128
   node -e "const m=require('./chromium/manifest.json'),fs=require('fs');process.exit(Object.values(m.icons).every(p=>fs.existsSync('chromium/'+p))?0:1)"  # ⇒ Exit 0 (Werte existieren)
   node -p "Object.values(require('./chromium/manifest.json').icons).sort().join(',')"  # ⇒ icons/bridge-off.png,icons/bridge-offline.png,icons/bridge.png,icons/favicon.png
   node -p "JSON.stringify(JSON.parse(require('fs').readFileSync('chromium/manifest.json')).web_accessible_resources[0].matches)"  # ⇒ ["<all_urls>"]
   ```

   Die Symbole prüft ein eigenes Kommando — ein leerer `icons`-Block oder eine leere Datei
   darf nicht durchrutschen:

   ```
   node -e "const fs=require('fs'),zlib=require('zlib');const need=['bridge.png','bridge-off.png','bridge-offline.png','favicon.png'];const ok=f=>{if(!fs.existsSync(f))return false;const b=fs.readFileSync(f);if(b.subarray(1,4).toString()!=='PNG')return false;let o=8,w=0,h=0,d=[];while(o+12<=b.length){const n=b.readUInt32BE(o),t=b.subarray(o+4,o+8).toString();if(t==='IHDR'){w=b.readUInt32BE(o+8);h=b.readUInt32BE(o+12)}if(t==='IDAT')d.push(b.subarray(o+8,o+8+n));if(t==='IEND')break;o+=12+n}if(w<16||h<16||!d.length)return false;try{return zlib.inflateSync(Buffer.concat(d)).length>0}catch{return false}};process.exit(need.every(n=>ok('chromium/icons/'+n))?0:1)"
   # => Exit 0; scheitert bei fehlender Datei, falscher Signatur, unter 16x16 und wenn die
   # Pixel nicht entpackbar sind. Der Durchlauf ist eine Chunk-Schleife, damit `pHYs`,
   # `sRGB` oder ein auf mehrere IDAT verteilter zlib-Strom nicht als Fehler gelten.
   ```
2. **Die Berechtigungen sind dieselben:**

   ```
   node -e "const a=require('./chromium/manifest.json'),b=require('./extension/manifest.json');\
   const s=x=>JSON.stringify([...x.permissions].sort());\
   process.exit(s(a)===s(b)&&JSON.stringify(a.host_permissions)===JSON.stringify(b.host_permissions)?0:1)"
   # ⇒ Exit 0
   ```
3. **Die zwei Kernaussagen des Gerüsts** und die Fälle:

   ```
   grep -cE '\bchrome\b\s*[.\[]|\.chrome\b' chromium/api.js       # ⇒ mindestens 1
   grep -rnE --include='*.js' --include='*.html' '\bchrome\b\s*[.\[]|\.chrome\b' chromium/ \
     | grep -vE '^chromium/(api|page-agent)\.js:'                    # ⇒ keine Ausgabe
   # `chromium/page-agent.js` (zwei Zeilen mit je einem chrome.runtime-Aufruf) entsteht in
   # `docs/73`, Stufe 5 — deshalb steht die Datei in der Ausnahme des `grep -vE` daneben.
   npm test > /tmp/bc-test.log 2>&1; echo $?                          # ⇒ 0
   grep -cE '^ok [0-9]+ - chromiumManifest_' /tmp/bc-test.log         # ⇒ 3
   grep -cE '^ok [0-9]+ - chromiumApi_'      /tmp/bc-test.log         # ⇒ 2
   grep -cE '^ok [0-9]+ - chromiumToolNames_|^ok [0-9]+ - chromiumMethods_' /tmp/bc-test.log  # ⇒ 2
   grep -cE '^ok [0-9]+ - chromiumToolNames_' /tmp/bc-test.log   # ⇒ 1
   grep -cE '^ok [0-9]+ - chromiumMethods_'    /tmp/bc-test.log   # ⇒ 1
   ```
4. **Der Server ist unberührt** — beide Hälften, gegen Arbeitsbaum **und** Basis
   `2f53ba7` (der letzte Commit vor der 0.8.0-Signierung):
   `git status --porcelain -- bridge-rs/ extension/` ⇒ keine Ausgabe,
   `git log --oneline 2f53ba7..HEAD -- bridge-rs/ extension/` ⇒ keine Ausgabe, und
   `bash scripts/parity.sh --impl rust --check` ⇒ `7/7 wie erwartet`.
5. **Der Unit-Lauf bleibt grün:** `npm test` ⇒ `# fail 0` und `# pass 593`
   (586 + sieben Fälle: 3 Manifest, 2 `api`, 2 Parität).

## Dev plan

1. **Manifest, Promise-Wrapper, Protokoll.** `chromium/manifest.json` (MV3,
   `background.service_worker`, dieselben vier Berechtigungen und `<all_urls>`, `action`,
   `options_ui`, `web_accessible_resources: [{ resources: ["page-agent.js"], matches: ["<all_urls>"] }]`
   (die Kurzform `["page-agent.js"]` ist MV2 und lässt Chromium die Erweiterung ablehnen —
   am 2026-11-26 an Chromium 157 gemessen), gleiche Version und
   gleicher CSP-Eintrag wie `extension/manifest.json`), `chromium/protocol.js` trägt den **vollständigen** `BC_PROTOCOL` aus
   `extension/protocol.js`, **in dieser Reihenfolge**: `VERSION` 1, `TYPES` (fünf Werte),
   `METHODS` (dreizehn), `CLOSE` (sechs Codes), `MAX_MESSAGE_BYTES` 5242880,
   `HELLO_TIMEOUT_MS` 5000, `CALL_TIMEOUT_MS` 20000, `INJECTION_REPLY_TIMEOUT_MS` 5000,
   `RECONNECT_BASE_MS` 1000, `RECONNECT_MAX_MS` 30000, `RECONNECT_JITTER_MS` 250. `docs/76` braucht `TYPES` und die drei `RECONNECT`-Werte für
   den Backoff und darf die Datei nicht mehr anfassen. Danach die vier Symbole als **PNG**
   mit festen Namen in `chromium/icons/`: `bridge.png`, `bridge-off.png`,
   `bridge-offline.png`, `favicon.png` (Chromium zeichnet die SVG der Firefox-Fassung
   nicht — am 2026-11-26 gemessen). `icons`-Block im Manifest (`{16, 32, 48, 128}`),
   `action.default_icon: "icons/bridge-off.png"`. Dazu `chromium/api.js`,
   `test/chromium-manifest.test.js`, `test/chromium-api.test.js`. Das Manifest nennt
   Dateien aus `docs/73` und `docs/76` (`background.js`, `options.html`, `page-agent.js`);
   hier entstehen **keine** Platzhalter, geladen wird erst in `docs/75`. `api.js` ist der einzige Ort mit `chrome.`:
   `call(path, args)` ruft mit Callback, liest `chrome.runtime.lastError` im Callback und
   nimmt ein Thenable nur, wenn eines zurückkommt (erste Antwort gewinnt) —
   damit ist die Promise-Frage je Methode und Version erledigt, ohne
   `webextension-polyfill`. Wie `protocol.js` ist `api.js` ein klassisches Skript: es legt
   `globalThis.BC_API = { call, listen }` an. Beide Felder sind **pfadbasiert**:
   `BC_API.call("tabs.query", queryInfo)` und
   `BC_API.listen("webRequest.onBeforeRequest", handler, filter)` — mit Rest-Argumenten:
   `call(path, ...args)` und `listen(path, handler, ...extra)`, damit auch
   `tabs.captureVisibleTab(windowId, {format})` (zwei Argumente),
   `tabs.sendMessage(tabId, msg, {frameId})` (drei) und der `addListener`-Filter
   durchgehen. So benennt der Aufrufer nie eine Funktion selbst, und `chrome.` steht
   nirgends außerhalb von `api.js`. `listen` deckt
   alle `addListener`-Pfade ab, die `docs/73` und `docs/76` brauchen:
   `runtime.onMessage`, `runtime.onStartup`, `tabs.onRemoved`, `tabs.onUpdated`,
   `webRequest.onBeforeRequest`, `action.onClicked` (der Toolbar-Schalter aus `docs/44`,
   den `docs/76` Stufe 3 portiert). Einzige Ausnahme bleibt
   `chromium/page-agent.js`: der Seitenagent braucht seinen eigenen `chrome.runtime`-Rand
   (zwei Zeilen mit je einem Aufruf, `grep -c 'chrome\.' chromium/page-agent.js` ⇒ `2`).
   Proof: `node -p "JSON.parse(require('fs').readFileSync('chromium/manifest.json')).background.service_worker"`
   ⇒ `background.js`; `npm test` ⇒ `^ok [0-9]+ -
   chromiumApi_shouldAnswerOnTheCallbackPathWhenChromeHasNoPromises` ⇒ `1` und
   `^ok [0-9]+ - chromiumManifest_` ⇒ `3`;
   `grep -rn "\.\./extension" chromium/` ⇒ keine Ausgabe.

2. **Der Paritätsmaßstab, bevor ein Werkzeug entsteht.** `test/chromium-tools.test.js`
   liest nur: die vierzehn Namen aus `bridge-rs/src/mcp/tools.rs` und die dreizehn
   Methoden aus der Gruppe `methods` in `bridge-rs/src/protocol.rs` — beide Dateien mit
   `readFileSync` gelesen, nie als abgeschriebene Liste. Die Feldlisten
   (`EXPECTED_RETURNS` 5 + `MEASURED_RETURNS` 9,
   `browser_help` mit `&[]`) prüft `docs/73`, sobald es Werkzeuge gibt. Verglichen wird
   gegen Rust-Text, nicht gegen Firefox-JavaScript — kein gemeinsames Modul.
   Proof: `npm test` ⇒ `^ok [0-9]+ - chromiumToolNames_shouldNameTheFourteenToolsOfTheBridge` ⇒ `1`,
   `^ok [0-9]+ - chromiumMethods_shouldBeTheThirteenWireMethodsOfTheBridge`.

### What could go wrong

- **Die Ladeflags, der entladene Worker und `captureVisibleTab` stehen bei ihren
  Specs:** `--load-extension` und der snap-`/tmp`-Fall in `docs/75`, der Worker in
  `docs/76`, der Screenshot in `docs/73`. Hier wird nichts davon wiederholt.
- **Drei Firefox-Eigenheiten fehlen in Chromium,** die die Tabelle oben nicht nennt:
  `wrappedJSObject` (Stufe 12 in `docs/73`), `cookieStoreId` (Stufe 4 in `docs/73`),
  `getBrowserInfo` (Stufe 3 in `docs/76`,
  Kennung aus `navigator.userAgentData`/User-Agent, Rückfall `unknown`; die Bridge liest
  das Feld nicht, `hub.rs`, `parse_hello`).
- **Zwei Clients, eine Bridge:** Chromium verdrängt Firefox mit `4409`, erwartet. **Seit
  `docs/78` verbindet nur der Gewinner; wer 4409 bekommt, bleibt still** (vorher antworteten
  beide mit Backoff).
- **Kriterium 4 bleibt eine Nicht-Änderung:** `git status --porcelain -- bridge-rs/ extension/`
  und `git log 2f53ba7..HEAD -- bridge-rs/ extension/`;
  `scripts/parity.sh` misst mit `test/fixtures/fake-extension.mjs` und kennt keinen
  Chromium-Client (`scripts/parity/**` ist gesperrt). Beweis für gleiches Verhalten ist
  der E2E aus Stufe 13.

### Ordering and dependencies

Diese Spec hat zwei Stufen: 1 → 2. Danach `docs/76` (3, 3b), `docs/73` (4–12),
`docs/75` (13), `docs/74` (14). Vorwärts, ohne Rückgriff. Die Feldlistfälle aus 2 wachsen mit jeder Stufe — ein Werkzeug ohne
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
- **Die Erweiterung selbst ist nicht an einem laufenden Chromium geprüft** (2026-11-26):
  gemessen sind nur das Laden einer entpackten Erweiterung, die Manifest-Formen und das
  Browserverhalten — nicht die Erweiterung aus `docs/72`.

## Open questions

**Keine offene Frage.** `--load-extension` ist am 2026-11-26 an Chromium 157 (snap)
geprüft: mit `--disable-features=DisableLoadExtensionCommandLineSwitch --load-extension=…`
bootet der Service Worker. Ein headless-Lauf **ohne** den Schalter trug an diesem Tag
ebenso; der Schalter bleibt als Vorsichtsmaßnahme in den Flags, weil er auf anderen
Versionen nötig war. Fällt der Schalter in einer künftigen Version, bleibt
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
| — | 2026-11-26 | **dritter Block** | Befunde eingearbeitet; nach `CONTRIBUTING.md`, Schritt 4, wäre die Teilung fällig gewesen (Vorschlag: `protocol.js`+Parität gegen `manifest.json`+`api.js`+Symbole). **Der Betreiber hat am 2026-11-26 stattdessen eine vierte Runde angeordnet** — eine bewusste Abweichung von der Regel, weil die Befunde Textarbeit waren |
| 1 (geteilt) | 2026-11-26 | `nicht bestanden` | das Argument gegen die eigene Teilung stand noch im Text; `# pass 594` war um zwei zu klein (die zwei Paritätsfälle aus Stufe 2 fehlten); der Socket hatte keinen Laufzeitbeweis für `welcome`/Backoff; die automatische `status`-Anfrage der Bridge war unerklärt; die Touch boundary gab die halbe Nachbarschaft frei; Stufe 4 galt an drei Stellen als hier; die Optionsseite hat drei Kästchen; Kriterium 4 war nach dem Commit blind |
| 2 (geteilt) | 2026-11-26 | `nicht bestanden` | `# pass 599` war um eins zu groß (die Greps zählen 12, nicht 13); die zwei Paritätsfälle fehlten in `## Testing`; die Icon-Prüfung war vakuum-grün; die Boundary gab `test/bundle/bundle.test.js` weiter; Kriterium 4 war für den Implementer vakuum-grün und der Bullet sagte das Gegenteil; der Proof in Stufe 1 pinnte `^ok 1 -` |
| 1 (zweite Teilung) | 2026-11-26 | `nicht bestanden` | die `description` beschrieb den alten Zuschnitt; sechs Stellen zählten den Socket hierher, drei Bullets standen doppelt; `test/bridge.test.js` existiert seit `docs/38` nicht; `protocol.js` war zu dünn für `docs/76`; die Icon-Prüfung war mit einer 1×1-PNG grün |
| 2 (zweite Teilung) | 2026-11-26 | `nicht bestanden` | die drei `protocol.js`-Zeilen waren mit `require` nicht lesbar (klassisches Skript, `globalThis`); die `chrome.`-Prüfung war ohne `chromium/` vakuum-grün und hatte keine Gegenprobe; die Reihenfolge nannte Stufen aus `docs/76`; drei Duplikat-Bullets standen weiter da; Stufe 2 versprach Feldlisten, die `docs/73` prüft; die Icon-Prüfung ließ einen einzelnen Junk-PNG durch; Review/Log der Runde 1 fehlten; `options_ui` und die `api.js`-Fläche waren ungeprüft |
| 3 (zweite Teilung) | 2026-11-26 | `nicht bestanden` | „`api.js` als einziger `chrome.`-Ort" war mit der Fläche `call(fn, …)` nicht baubar (der Aufrufer muss die Funktion benennen); die Icon-Prüfung las das Manifest nicht mehr und ließ ein 25-Byte-Junk-PNG durch; `protocol.js` war auf 3 von 11 Feldern gepinnt, obwohl `docs/76` `TYPES` und die `RECONNECT`-Werte braucht; Kriterium 4 prüfte den Arbeitsbaum nicht, der Bullet nannte ein Kommando, das immer rot ist |
| 4 (zweite Teilung) | 2026-11-26 | `nicht bestanden` | Kriterium 3 verlangte eine Datei aus `docs/73` (`chromium/page-agent.js`); die alte Signatur `call(fn, thisArg, args)` stand drei Zeilen vor der neuen, und kein Kriterium prüfte die Fläche; `listen` war nicht pfadbasiert; der neue `docs/74`-Grep konnte nie `1` liefern (BRE/ERE-Falle); der `BC_PROTOCOL`-Vergleich verlangte unbemerkt dieselbe Schlüsselreihenfolge; „3 von 12" war falsch (11 Felder) |
| 5 (zweite Teilung) | 2026-11-26 | `nicht bestanden` | die `api`-Fläche konnte zwei- und dreistellige `chrome.*`-Aufrufe und den `addListener`-Filter nicht ausdrücken (jetzt `call(path, ...args)`, `listen(path, handler, ...extra)`); `docs/76` stand mit 592/598 gegen die 593; die Icon-Prüfung war mit den ASCII-Buchstaben `IDATIEND` zu täuschen; der Verweis auf „Kriterium 1 in `docs/73`" zeigte ins Leere; die zwei `readFileSync`-Zeilen waren mit einem Kommentar erfüllbar |
| 7 (zweite Teilung) | 2026-11-26 | **`bestanden`** | alle Blocker aus Runde 6 weg: die Icon-Prüfung weist jede Fälschung ab und lässt `pHYs`, `sRGB`, viergeteiltes IDAT und 128×128 durch; der `chrome.`-Sweep fängt `globalThis.chrome`; der `api`-Fall prüft die Argumentweitergabe; `BC_PROTOCOL` endet mit Exit-Code. Nachläufe: `--load-extension`-Halbsatz entschärft (headless trug auch ohne Schalter), `fünf` → `sechs` `addListener`-Pfade, `readFileSync` in Stufe 2, `*.html` im Sweep |
| 6 (zweite Teilung) | 2026-11-26 | `nicht bestanden` | die Icon-Prüfung war mit `IDATIEND` zu täuschen und lehnte zugleich gültige PNGs mit `pHYs` oder geteiltem IDAT ab; der `chrome.`-Sweep ließ `globalThis.chrome` durch; der `api`-Fall prüfte die Argumentweitergabe nicht; der Toolbar-Schalter hatte keinen Besitzer; der `BC_PROTOCOL`-Vergleich meldete `same` mit Exit 0 auch bei `drift` |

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

- **2026-11-26, zweite Teilung.** Nach dem dritten Block der ersten geteilten Fassung hat
  der Betreiber erneut getrennt: Socket, Worker und Optionsseite stehen jetzt in
  `docs/76-chromium-socket.md`. Die `# pass`-Zahlen der Vorfassung (598) gehören zu ihr;
  hier gilt 592 (586 + sechs Fälle).

- **2026-11-26, Runde 1 der zweiten Teilung eingearbeitet.** Zuschnitt im Text vollzogen:
  `description` auf „erster von fünf", sechs Socket-Stellen auf `docs/76` gezogen, drei
  Duplikat-Bullets gestrichen, `test/bridge.test.js` entfernt. `protocol.js` trägt den
  vollständigen `BC_PROTOCOL`; die vier PNG-Namen sind festgelegt, `action.default_icon`
  zeigt auf `icons/bridge-off.png`.
- **2026-11-26, Runde 2 eingearbeitet.** Die drei `protocol.js`-Zeilen lesen jetzt
  `globalThis.BC_PROTOCOL` (die Datei ist ein klassisches Skript, `require` allein liefert
  `undefined`). Die `chrome.`-Prüfung hat eine Gegenprobe (`api.js` enthält mindestens ein
  `chrome.`) und läuft mit `--include='*.js'`. Die Icon-Prüfung geht die vier Namen durch
  und verlangt PNG-Signatur plus mindestens 16×16. `options_ui.page` wird geprüft. `api.js`
  legt `globalThis.BC_API = { call }` an. Die Feldlisten nennt `docs/73`, nicht diese Spec.
  Die Reihenfolge heißt „1 → 2, danach `docs/76`, `docs/73`, `docs/75`, `docs/74`".

- **2026-11-26, Runde 3 eingearbeitet.** Die Fläche von `api.js` ist pfadbasiert
  (`BC_API.call("tabs.query", …)`), damit `chrome.` nirgends außerhalb steht; für
  `onMessage.addListener` gibt es `BC_API.listen`, und der Seitenagent ist als Ausnahme
  benannt (zwei Aufrufe). Kriterium 1 prüft `icons`-Schlüssel (`16,32,48,128`),
  `web_accessible_resources[0].matches` und verlangt im Icon-Kommando zusätzlich `IHDR`.
  Eine Zeile vergleicht den ganzen `BC_PROTOCOL` gegen die Firefox-Fassung (`same`).
  Kriterium 4 nennt `git status --porcelain` und `git log` mit Pfadfilter; der Bullet
  ebenso. Die Paritätsfälle müssen `tools.rs`/`protocol.rs` wirklich lesen (eigene Zeile).
  Die `node -e`-Zeilen nennen Node ≥ 22.12.

- **2026-11-26, Runde 4 eingearbeitet.** Die alte Signatur `call(fn, thisArg, args)` ist
  gestrichen; `BC_API` ist `{ call, listen }`, beide pfadbasiert, und `listen` deckt die
  sechs `addListener`-Pfade ab, die `docs/73` und `docs/76` brauchen. Dafür gibt es einen
  zweiten `api`-Fall (`chromiumApi_shouldReachChromeOnlyThroughAPath`) — `# pass 593`.
  Die `page-agent`-Zeile ist aus Kriterium 3 heraus (die Datei entsteht in `docs/73`,
  die Ausnahme steht dort). Die Paritätsfälle müssen `protocol.rs` und `mcp/tools.rs` per
  `readFileSync` lesen. Kriterium 1 prüft zusätzlich die `icons`-Werte und, dass jedes
  Bild `IHDR`, `IDAT` und `IEND` trägt. Der `BC_PROTOCOL`-Vergleich nennt die
  Schlüsselreihenfolge. „3 von 11 Feldern" statt „3 von 12 Werten".
  Nachbarn: `docs/73` verlangt „alle `chrome.*`-Aufrufe über `api.js`", `docs/74` grept
  mit `-E` und maskiertem `\$\?`, `docs/75` prüft gegen Arbeitsbaum und Basis,
  `docs/76` sagt „drei Kästchen".

- **2026-11-26, Runde 5 eingearbeitet.** `BC_API.call(path, ...args)` und
  `BC_API.listen(path, handler, ...extra)`: erst damit gehen
  `tabs.captureVisibleTab(windowId, {format})`, `tabs.sendMessage(tabId, msg, {frameId})`,
  `windows.update(windowId, {focused})` und der `webRequest`-Filter aus `docs/73` durch.
  `docs/76` rechnet mit 593 und 599. Die Icon-Prüfung verlangt IHDR-Länge 13, `IEND` am
  Ende und eine entpackbare `IDAT`-Nutzlast — eine Attrappe aus Signatur plus den
  Buchstaben `IDATIEND` fällt durch. Die vier `icons`-Werte sind an die vier Dateinamen
  gebunden. Der Verweis auf `docs/73` heißt jetzt „Ausnahme im `grep -vE` daneben". Die
  zwei `readFileSync`-Zeilen sind als Untergrenze benannt. Das `chrome.`-Muster fängt auch
  `globalThis['chrome']`. Die Feldliste von `BC_PROTOCOL` steht in Dateireihenfolge.

- **2026-11-26, Runde 6 eingearbeitet.** Die Icon-Prüfung läuft die Chunks ab (Länge,
  Typ, `IHDR`-Maße, alle `IDAT`-Nutzlasten gesammelt und entpackt) — damit sind `pHYs`,
  `sRGB` und ein auf mehrere Chunks verteilter zlib-Strom in Ordnung, und die Attrappe aus
  Signatur plus `IDATIEND` fällt weiter durch. Der `chrome.`-Sweep grept `chrome\b` und
  fängt damit auch `globalThis.chrome`, `self.chrome` und `window.chrome`. Der `api`-Fall
  prüft, dass jedes Argument in seiner Reihenfolge ankommt (Stub protokolliert den Pfad
  mit seinen Argumenten). `action.onClicked` steht in der `listen`-Liste und in Stufe 3 von
  `docs/76`. Der `BC_PROTOCOL`-Vergleich endet mit `process.exit(0|1)` statt nur mit einer
  Zeile Text. Die Basis heißt „letzter Commit vor der 0.8.0-Signierung". Die zwei
  Paritätszeilen pinnen die Fallnamen statt eines Dateinamens im Kommentar. Die
  Review-Tabelle steht in der Reihenfolge der Runden.

- **2026-11-26, Runde 7: `bestanden`, Gate offen.** Der Prüfer hat die Icon-Prüfung mit zehn
  Dateien traktiert (Attrappen, echte PNGs, `pHYs`, geteiltes IDAT) und den
  `BC_PROTOCOL`-Vergleich mit drei eingebauten Drifts — alle gefangen, `same` mit Exit 0.
  Nachläufe dieser Runde: der `--load-extension`-Halbsatz sagt jetzt, dass ein headless-Lauf
  ohne den Schalter an diesem Tag ebenfalls trug (der Schalter bleibt
  Vorsichtsmaßnahme); „fünf" heißt „sechs" `addListener`-Pfade; Stufe 2 verlangt
  `readFileSync` statt einer abgeschriebenen Liste; der Sweep deckt auch `*.html`.
  **Verfahren:** Runden 4 bis 7 waren Betreiberweisungen gegen `CONTRIBUTING.md`, Schritt 4;
  die erste Teilung hat dieselbe Abweichung als Zeile in der Review-Tabelle. Spec auf
  `active` gesetzt.

- **2026-11-27, gebaut und abgenommen.** Stufen 1 und 2 stehen als
  `chromium/manifest.json`, `chromium/api.js`, `chromium/protocol.js` und vier echte
  128×128-PNG in `chromium/icons/`. Kriterien mit Ist-Wert: Manifest-Zeilen alle grün,
  Berechtigungsvergleich Exit 0, `grep -c 'chrome\b' ` auf `api.js` ⇒ 10 (Gegenprobe),
  Sweep über `chromium/` ohne Ausgabe, `npm test` ⇒ **593 pass**, `# fail 0`,
  `git status --porcelain -- bridge-rs/ extension/` leer, `parity --check` ⇒ 7/7,
  `npm run check` Exit 0 (32 Dateien). Der PNG-Prüfer lässt alle vier Symbole durch,
  `IDAT`-Nutzlast entpackbar.
