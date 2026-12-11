---
description: Der zweite von fünf Teilen: Service Worker, gepinnter Brücken-Tab und Optionsseite der Chromium-Erweiterung — der Socket lebt im Tab, nicht im Worker.
status: active
---

# Service Worker, Brücken-Tab und Optionsseite

Zweiter Teil von `docs/72-chromium-erweiterung.md`, entstanden aus der zweiten Teilung
(dritter Block der geteilten Fassung, `CONTRIBUTING.md`, Schritt 4). `docs/72` baut
Manifest, `api.js`, `protocol.js` und die Paritätsprüfung; diese Spec baut darauf den
Socket und die Einstellungen. Die Werkzeuge folgen in
`docs/73-chromium-werkzeuge.md` (Stufen 4–12), die Messung in
`docs/75-chromium-messung.md`, Paket und Doku in `docs/74-chromium-paket.md`.

## Anlass

Der Socket ist in MV3 das schwierigste Stück: Chromium entlädt den Service Worker nach
30 Sekunden Leerlauf. Die Firefox-Fassung hat das gelöst, indem der Socket in einen
gepinnten Tab umzieht (`docs/42`); diese Spec portiert genau das. Dazu kommt die
Optionsseite, ohne die niemand Endpunkt und Token eintragen kann.

## Ziel

1. **Der Worker trägt nichts.** Er öffnet `bridge.html` gepinnt und repariert den Tab,
   wenn der Betreiber ihn schließt, die Seite wegnavigiert oder Chromium sie verwirft.
2. **Der Socket lebt im Tab:** `hello` mit `protocol: 1` und Token, `welcome`,
   `goodbye`, Backoff statt Schleife.
3. **Was keinen Handler hat, wird beantwortet:** `status` gibt es erst in `docs/73`,
   bis dahin antwortet der Client `unsupported_method` statt zu schweigen.
4. **Die Optionsseite hat drei Kästchen** (Passwortfelder, Code-Auswertung, Screenshots);
   der vierte Schalter ist `DEFAULT_BRIDGE_ENABLED`, den der Worker liest.
5. **Die drei Seam-Anker** stehen zeichengleich, damit der E2E aus `docs/75` die
   Testkopie bauen kann.
6. **Kein `browser.*` im Chromium-Ordner.** Der Port ist eine eigene Fassung, kein
   umbenanntes Kopieren: `chrome.*` steht nur in `api.js`, alles andere ruft über
   `BC_API`.

## Der Vertrag

| Feld | Regel |
|---|---|
| Ort | `chromium/background.js`, `chromium/bridge.html`, `chromium/bridge.js`, `chromium/options.html`, `chromium/options.js` |
| Socket | im gepinnten Tab, nie im Worker (`grep -c 'WebSocket' chromium/background.js` ⇒ 0, auch nicht im Kommentar) |
| API-Zugriff | nur über `chromium/api.js` aus `docs/72`; kein `browser.*` in `chromium/**` |
| Ladereihenfolge | klassischer Worker: `importScripts("protocol.js", "api.js")`; `bridge.html` lädt `protocol.js`, `api.js`, `bridge.js`; `options.html` lädt `api.js` vor `options.js` |
| Tab-Suche | `tabs.query({})`, gefiltert auf `tab.url === bridgeUrl()` — ein Voll-URL-Muster in `queryInfo.url` ist in Chromium ungemessen |
| Seiten-Kanal | `bc:leave`, `bc:state?`, `bc:connection`, alle über `runtime.sendMessage`; Antwort im Chromium-Stil `return true` + `sendResponse` |
| Browserkennung | `navigator.userAgentData` (Marke + Version), Rückfall `navigator.userAgent`, dann `unknown` |
| `extensionVersion` | aus `manifest.json` per same-origin `fetch`, Rückfall `""` — `runtime.getManifest` ist synchron und läuft nicht durch `BC_API.call`; die Bridge liest das Feld nicht (`bridge-rs/src/hub.rs:1455`) |
| Speicherschlüssel | dieselben Zeichenketten wie in der Firefox-Fassung: `endpoint`, `token`, `allowPasswordFields`, `allowEval`, `allowScreenshot`, `bridgeEnabled` |
| Seam-Anker | `const DEFAULT_ENDPOINT = "ws://127.0.0.1:8110";`, `      token: asText(stored[TOKEN_KEY]),` (sechs Leerzeichen), `const DEFAULT_BRIDGE_ENABLED = false;` in `bridge.js` **und** `background.js` |
| Symbole | `icons/bridge.png`, `icons/bridge-off.png`, `icons/bridge-offline.png`, `icons/favicon.png` (PNG, `docs/72`) |
| Sprache | sichtbarer Text und Refusals englisch; Konsolenzeilen deutsch (`CONTRIBUTING.md`, §Language) |
| Reihenfolge | `docs/72` zuerst: diese Spec benutzt `api.js` und `protocol.js` |

## Non-goals

- **Kein Werkzeug, kein `status`-Handler.** `docs/73`; hier antwortet der Client
  `unsupported_method`.
- **Keine Messung im echten Chromium.** `docs/75`.
- **Kein Paket, keine Doku.** `docs/74`.
- **Keine Änderung an `chromium/manifest.json`, `chromium/api.js`, `chromium/protocol.js`.**
- **Kein `setInterval`, kein Keepalive-Trick** gegen das Entladen des Workers.

## Touch boundary

| Erlaubt | Nicht erlaubt |
|---|---|
| `chromium/background.js`, `chromium/bridge.html`, `chromium/bridge.js`, `chromium/options.html`, `chromium/options.js` | `chromium/manifest.json`, `chromium/api.js`, `chromium/protocol.js` (gehören zu `docs/72`), `chromium/page-agent.js` (`docs/73`) |
| `test/chromium-socket.test.js`, `test/chromium-worker.test.js`, `test/chromium-options.test.js` | `test/chromium-manifest.test.js`, `test/chromium-api.test.js`, `test/chromium-tools.test.js` (`docs/72`), `test/chromium-page-agent.test.js`, `test/chromium-behaviour.test.js` (`docs/73`), `test/chromium-e2e.test.js` (`docs/75`) |
| `docs/76-chromium-socket.md` (Review, Log, Status — Orchestrator), `docs/README.md` (Statuszeile, Orchestrator) | — |
| — | `extension/**`, `bridge-rs/**`, `scripts/**`, `.github/**`, neue Abhängigkeiten |

## Testing

| Datei | Fall | Was er beweist |
|---|---|---|
| `test/chromium-worker.test.js` | `chromiumWorker_shouldOpenExactlyOnePinnedBridgeTab` | genau ein gepinnter Brücken-Tab, `pinned: true` im selben `tabs.create` |
| `test/chromium-worker.test.js` | `chromiumWorker_shouldRebuildTheTabAfterTheOperatorClosedIt` | `tabs.onRemoved` des eigenen Tabs baut genau einen neuen |
| `test/chromium-worker.test.js` | `chromiumWorker_shouldReloadTheTabAfterItWasDiscarded` | `changeInfo.discarded` ⇒ `tabs.reload`, kein zweiter Tab |
| `test/chromium-worker.test.js` | `chromiumWorker_shouldReplaceTheTabThatWasNavigatedAway` | fremde URL ⇒ der alte Tab wird geschlossen, der neue angelegt |
| `test/chromium-worker.test.js` | `chromiumWorker_shouldRebuildTheTabOnStartup` | `runtime.onStartup` ergibt einen Tab, nicht zwei |
| `test/chromium-worker.test.js` | `chromiumWorker_shouldSayGoodbyeBeforeTheTabGoesAway` | `action.onClicked` im Zustand „an" schickt `bc:leave`, wartet die Antwort ab, schließt dann den Tab und schreibt `bridgeEnabled: false` — in dieser Reihenfolge |
| `test/chromium-socket.test.js` | `chromiumSocket_shouldSendHelloWithProtocolOne` | `hello` trägt `protocol: 1`, das Token, `extensionVersion` aus `manifest.json` und die Browserkennung aus `navigator.userAgentData` samt Rückfall auf den User-Agent |
| `test/chromium-socket.test.js` | `chromiumSocket_shouldAnswerStatusWithUnsupportedMethod` | ein `request` mit `status` bekommt einen `response`-Frame `ok: false`, `code: "unsupported_method"`; dasselbe für einen erfundenen Methodennamen. `docs/73` schreibt den Fall beim Bau von Stufe 4 um |
| `test/chromium-socket.test.js` | `chromiumSocket_shouldNotReconnectAfterTheBridgeReplacedIt` | ein `close` mit Code `4409` führt zu genau einer auf dem Timer geplanten Wiederholung (Verzögerung `RECONNECT_BASE_MS` + Jitter), nicht zu einem sofortigen Dial und nicht zu einer Schleife |
| `test/chromium-options.test.js` | `chromiumOptions_shouldDefaultTheThreePageSwitchesToOff` | mit leerem `storage.local` stehen die drei Kästchen aus (`checked === false`), das Endpunktfeld zeigt den Standard, und gelesen werden genau die fünf Schlüssel; ein gespeicherter String `"true"` tickt kein Kästchen, und das Absenden schreibt dieselben fünf Schlüssel getrimmt zurück |

## Acceptance criteria

Nach `docs/72` und `docs/78` (dort gemessen: 638 → 646): `npm test` ⇒ `# pass 646`, `# fail 0`.
`# fail 0`.

1. **Der Worker hält keinen Socket:**

   ```
   grep -c 'WebSocket' chromium/background.js   # ⇒ 0, auch nicht im Kommentar
   ```
2. **Die Fälle sind belegt** (ein Lauf, dann greppen):

   ```
   npm test > /tmp/bc-test.log 2>&1; echo $?                   # ⇒ 0
   grep -cE '^ok [0-9]+ - chromiumWorker_'  /tmp/bc-test.log   # ⇒ 6
   grep -cE '^ok [0-9]+ - chromiumSocket_'  /tmp/bc-test.log   # ⇒ 3
   grep -cE '^ok [0-9]+ - chromiumOptions_' /tmp/bc-test.log   # ⇒ 1
   ```
3. **Die drei Seam-Anker stehen zeichengleich** (gemessen wie in
   `scripts/e2e/build-test-extension.mjs`, `SEAMS`; `docs/75` baut dieselben Anker in
   `scripts/e2e/chromium-extension.mjs`, die Datei hier bleibt unberührt). Der Zähler
   läuft **je Datei**: `options.js` trägt denselben Endpunkt-Anker, ein Ordnerzähler
   meldete 2.

   ```
   grep -cF 'const DEFAULT_ENDPOINT = "ws://127.0.0.1:8110";' chromium/bridge.js     # ⇒ 1
   grep -cF '      token: asText(stored[TOKEN_KEY]),'        chromium/bridge.js     # ⇒ 1
   grep -cF 'const DEFAULT_BRIDGE_ENABLED = false;' chromium/bridge.js         # ⇒ 1
   grep -cF 'const DEFAULT_BRIDGE_ENABLED = false;' chromium/background.js     # ⇒ 1
   ```
4. **Kein `browser.*`, alles über `BC_API`** — der Grep, der einen kopierten Port
   fängt, mit Gegenprobe; die `chrome.`-Regel aus `docs/72`, Kriterium 3, bleibt
   zusätzlich grün:

   ```
   grep -rnE --include='*.js' --include='*.html' '\bbrowser\s*\.' chromium/ \
     | grep -vE '^chromium/(api|page-agent)\.js:'                   # ⇒ keine Ausgabe
   grep -cE 'API\.(call|listen)\(' chromium/bridge.js              # ⇒ mindestens 1
   grep -cE 'API\.(call|listen)\(' chromium/background.js          # ⇒ mindestens 1
   grep -rnE --include='*.js' --include='*.html' '\bchrome\b\s*[.\[]|\.chrome\b' chromium/ \
     | grep -vE '^chromium/(api|page-agent)\.js:'                   # ⇒ keine Ausgabe
   ```
5. **Der Server ist unberührt:**
   `git status --porcelain -- bridge-rs/ extension/` ⇒ keine Ausgabe, und
   `git log --oneline 2f53ba7..HEAD -- bridge-rs/ extension/` ⇒ keine Ausgabe.
6. **Der Unit-Lauf bleibt grün:** `npm test` ⇒ `# fail 0` und `# pass 646` (nach `docs/79`: `648`; nach `docs/80`: `652`; nach `docs/83`: `653`; nach `docs/84`: `658`; nach `docs/81`: `663`; nach `docs/85`: `667`; nach `docs/86`: `669` — alle gebaut)
   (593 nach `docs/72` plus die zehn Fälle dieser Spec).

## Dev plan

3. **Service Worker und gepinnter Tab.** `chromium/background.js` (Port von
   `extension/background.js` ohne Container), `chromium/bridge.html`, `chromium/bridge.js`
   (Einstellungen, `connect`, `sendHello`, `welcome`, `goodbye`, Backoff,
   `reportConnection`, `leave`, `listenForTheCoordinator`, `bc:state?`);
   `test/chromium-worker.test.js`, `test/chromium-socket.test.js`.
   Der Worker beginnt mit `importScripts("protocol.js", "api.js")` — ein klassischer
   Worker, das Manifest bleibt unberührt —, hält keinen Socket und keinen Zustand über
   einen Weckruf hinaus: er öffnet `bridge.html` `pinned`, hängt `action.onClicked` an
   den Toolbar-Schalter (`docs/44`) und repariert den Tab bei `tabs.onRemoved`,
   `onUpdated` (`discarded`, fremde URL) und `runtime.onStartup`, Liste der Listener auf
   oberster Ebene (MV3-Pflicht). `getBrowserInfo` fehlt in Chromium: die Kennung kommt
   aus `navigator.userAgentData`, Rückfall User-Agent, dann `unknown`. `bridgeTabId` ist
   ein Hinweis; die Wahrheit liefert `tabs.query({})` gefiltert auf
   `tab.url === bridgeUrl()` — bewusst kein `queryInfo.url`, weil ein
   `chrome-extension://`-Muster dort ungemessen ist. Die URL selbst kommt aus
   `new URL("bridge.html", location.href)`: `runtime.getURL` ist synchron und läuft
   nicht durch `BC_API.call`. Die drei Symbolpfade werden die PNG-Namen
   (`icons/bridge.png`, `icons/bridge-off.png`, `icons/bridge-offline.png`);
   `bridge.html` verlinkt `icons/favicon.png`. Der Antwortstil des Seiten-Kanals ist
   Chromium: `return true` plus `sendResponse`, nicht das Promise der Firefox-Fassung.
   `readSettings` wird **nicht** umformatiert — die `token:`-Zeile mit sechs
   Leerzeichen ist der Seam-Anker.
   **Bauauflage für die Testkopie** (dieselben Anker wie in
   `scripts/e2e/build-test-extension.mjs`, `SEAMS`): drei Anker müssen zeichengleich
   stehen, sonst scheitert Stufe 13 an „seam moved":

   ```
   const DEFAULT_ENDPOINT = "ws://127.0.0.1:8110";
         token: asText(stored[TOKEN_KEY]),          # genau sechs Leerzeichen
   const DEFAULT_BRIDGE_ENABLED = false;            # in bridge.js UND background.js
   ```

   Proof: `^ok [0-9]+ - chromiumWorker_shouldOpenExactlyOnePinnedBridgeTab`,
   `^ok [0-9]+ - chromiumWorker_shouldRebuildTheTabAfterTheOperatorClosedIt`,
   `^ok [0-9]+ - chromiumWorker_shouldReloadTheTabAfterItWasDiscarded`,
   `^ok [0-9]+ - chromiumWorker_shouldReplaceTheTabThatWasNavigatedAway`,
   `^ok [0-9]+ - chromiumWorker_shouldRebuildTheTabOnStartup`,
   `^ok [0-9]+ - chromiumWorker_shouldSayGoodbyeBeforeTheTabGoesAway`,
   `^ok [0-9]+ - chromiumSocket_shouldSendHelloWithProtocolOne`,
   `^ok [0-9]+ - chromiumSocket_shouldAnswerStatusWithUnsupportedMethod`,
   `^ok [0-9]+ - chromiumSocket_shouldNotReconnectAfterTheBridgeReplacedIt`.

   Die Testrealms liefern **nur** `chrome` (über `BC_API`), `navigator`, `location`,
   `URL`, `fetch`, `WebSocket`, `setTimeout`/`clearTimeout`, `console` und ein `Math` mit
   festgelegtem Zufall — ein steckengebliebenes `browser.*` scheitert damit laut statt
   still.

3b. **Optionsseite.** `chromium/options.html`, `chromium/options.js` (Port von
   `extension/options.html` und `options.js`): Endpunkt, Token, die drei Kästchen, der
   Hinweis auf den sichtbaren Ausschnitt beim Screenshot und der Hinweis, dass der
   Toolbar-Schalter die vierte Einstellung ist; `options.html` lädt `api.js` vor
   `options.js`. `test/chromium-options.test.js` fährt `options.js` in einem VM mit
   `document`-Stub (`getElementById` liefert `{ value, checked, textContent }`,
   `addEventListener` merkt sich `DOMContentLoaded`) und leerem `storage.local`; der
   Fall prüft `checked === false` für `allowPasswordFields`, `allowEval` und
   `allowScreenshot`, den Standard im Endpunktfeld, die Liste der gelesenen Schlüssel und
   dass ein gespeicherter String `"true"` kein Kästchen tickt; danach das Absenden, das
   dieselben fünf Schlüssel getrimmt zurückschreibt. Endpunkt und Token sind als
   Voreinstellung nicht Teil dieses Falls.
   Beweis: `^ok [0-9]+ - chromiumOptions_shouldDefaultTheThreePageSwitchesToOff`.

### What could go wrong

- **Der Worker wird entladen.** Socket, Einstellungen und Tab-Liste liegen deshalb im
  Tab; im Worker steht kein `setInterval`, kein Keepalive-Trick. Eine Nachricht der
  Seite weckt den Worker, und sein oberster Code baut den Zustand neu auf.
- **`getBrowserInfo` fehlt in Chromium.** Die Kennung kommt aus `navigator.userAgentData`,
  Rückfall User-Agent, dann `unknown`.
- **`bridgeTabId` ist nur ein Hinweis.** Die Wahrheit liefert die gefilterte
  `tabs.query({})`.
- **`runtime.getManifest` und `runtime.getURL` sind synchron** und laufen nicht durch
  `BC_API.call` (es gibt immer einen Callback und nimmt nur ein Thenable an). Deshalb
  `location.href` für die URL und `fetch("manifest.json")` für die Version.
- **`tabs.query({url: …})` ist ein Match-Muster.** Ob ein `chrome-extension://`-Muster
  dort gilt, ist ungemessen; der Filter über alle Tabs kostet einen Aufruf und diese
  Annahme.

### Ordering and dependencies

3 vor 3b (die Optionsseite schreibt in denselben Speicher, den der Worker liest). Diese
Spec setzt `docs/72` voraus; `docs/73` setzt sie voraus.

## Bekannte Lücken

- **Die automatische `status`-Anfrage der Bridge bleibt bis `docs/73` Stufe 4 ohne
  Antwort.** `hub.rs:471` schickt direkt nach `welcome` ein `status`; der Client
  antwortet `unsupported_method`, die Bridge verwirft es still. Das ist Absicht.
- **Nichts davon läuft gegen ein echtes Chromium**, bis `docs/75` gebaut ist.
  Ungemessen bleiben damit: `tabs.query` ohne Muster, `changeInfo.discarded` in
  `onUpdated`, `runtime.sendMessage` in beiden Richtungen (Bericht der Seite, Frage des
  Workers, Goodbye) und `fetch("manifest.json")` aus der Brückenseite. Deshalb läuft der
  ganze Seiten-Kanal über `runtime.sendMessage` und nicht über `tabs.sendMessage`, das für
  Inhaltsskripte dokumentiert ist und dessen Reichweite zu Erweiterungsseiten eine
  Annahme wäre.
- **`extensionVersion` und `browser` im `hello` liest die Bridge nicht**
  (`bridge-rs/src/hub.rs:1455`); ein fehlgeschlagener `fetch` kostet deshalb nur das
  Feld, nicht die Verbindung.
- **Die Optionsseite prüft nur die Voreinstellungen**, nicht das Eintragen von Endpunkt
  und Token im echten Browser.
- **Offen für den Orchestrator (nicht diese Spec):** `docs/72`, `## Log` nennt Stufe 3b
  als gebaut; Stufe 3b ist die Optionsseite dieser Spec. `docs/README.md` listet `76`
  vor `73`.

## Open questions

**Keine.** Die drei Fragen der Review-Runde 1 sind entschieden: `tabs.query` filtert
über alle Tabs statt über ein Muster, der Seiten-Kanal antwortet im Chromium-Stil
(`return true` + `sendResponse`), und die Browserkennung wird im `hello`-Fall
mitgeprüft statt in einem eigenen Fall.

## Review

| Runde | Datum | Urteil | Kernpunkte |
|---|---|---|---|
| 1 | 2026-11-26 | `nicht bestanden` (`🔧`) | vier Blocker: kein Kriterium fing ein steckengebliebenes `browser.*` (M1); `importScripts` und die Ladereihenfolge der drei Seiten fehlten (M2); Stufe 3 versprach vier Reparaturwege und einen Schalter, `## Testing` belegte einen (M3); der Optionsfall hatte keinen Mechanismus und wäre vakuum-grün gewesen (M4). Dazu zwölf kleinere: `586` statt `593`, `echo $?` ohne Zahl, Kommentarfalle bei `WebSocket`, SVG-Symbolnamen im Port, 4409-Fall überversprochen, `unsupported_method` ohne Frame-Zusicherung, Seam-Fence mit neun Leerzeichen, eigene Spec nicht in der Touch boundary, Nachbardateien nicht gesperrt, `## Bekannte Lücken` mit drei ungemessenen Chromium-Annahmen als Tatsachen |

## Log

- **2026-11-26, Runde 1 eingearbeitet.**
  - **M1 (Blocker) genommen.** Neues Kriterium 4: `browser.*`-Sweep über `chromium/**`
    mit Gegenprobe `grep -cE 'API\.(call|listen)\('` in `bridge.js` und `background.js`
    (ein `BC_API`-Vorkommen allein bewiese nur, dass die Datei den Wrapper liest); die
    `chrome.`-Regel aus `docs/72` steht daneben. Die Testrealms liefern nur `chrome`
    (Stage 3).
  - **M2 (Blocker) genommen.** Vertragszeile „Ladereihenfolge" und der Satz in Stufe 3:
    `importScripts("protocol.js", "api.js")`, `bridge.html` lädt drei Dateien,
    `options.html` lädt `api.js` vor `options.js`.
  - **M3 (Blocker) genommen.** Vier weitere Worker-Fälle (verworfen, wegnavigiert,
    `onStartup`, Goodbye vor dem Schließen) — zehn neue Fälle, `# pass 646`.
  - **M4 (Blocker) genommen.** Stage 3b nennt das VM-Harness (`document`-Stub, leeres
    `storage.local`) und die Zusicherung `checked === false`; dazu kommen der
    Endpunkt-Standard, die gelesene Schlüsselliste, ein gespeicherter String `"true"`
    (der kein Kästchen tickt) und das Absenden. Der Fall prüft damit Verhalten, nicht
    Quelltext.
  - **Kleinere genommen:** die `586`-Klammer heißt jetzt „586 → 593"; der `npm test`-Zeile
    fehlt keine Zahl mehr; Kriterium 1 sagt „auch nicht im Kommentar"; die Symbolpfade
    sind PNG-Namen, `favicon.png` eingeschlossen; der 4409-Fall sagt, was er prüft (eine
    geplante Wiederholung, kein sofortiger Dial); `unsupported_method` prüft den Frame,
    nicht die Stille, und einen zweiten Methodennamen; die Seam-Fence trägt
    `# genau sechs Leerzeichen` und `readSettings` wird nicht umformatiert; diese Spec
    steht in ihrer eigenen Touch boundary; die Testdateien von `docs/73`/`docs/75` sind
    gesperrt; „dieselben Anker wie in" statt „Bauauflage für die Testkopie", weil
    `build-test-extension.mjs` unverändert bleibt; der Ordnerzähler-Hinweis steht bei
    Kriterium 3.
  - **Nicht in diese Spec übernommen (Orchestrator):** der Satz in `docs/72`, `## Log`,
    der Stufe 3b als gebaut nennt, und die Reihenfolge in `docs/README.md` — beide
    Dateien liegen außerhalb der Touch boundary. Sie stehen unter `## Bekannte Lücken`.
  - **Offene Fragen der Runde 1 beantwortet** statt offen gelassen: `tabs.query({})` mit
    Filter auf die genaue URL (kein ungemessenes Match-Muster), Seiten-Kanal mit
    `return true` + `sendResponse`, Browserkennung im `hello`-Fall mitgeprüft. Die
    verbleibenden Annahmen stehen unter `## Bekannte Lücken`, nicht im Indikativ.
  - **Klarstellungen:** Konsolenzeilen deutsch, sichtbarer Text englisch
    (`CONTRIBUTING.md`, §Language) — das ist die Auflösung des Widerspruchs zu `docs/72`;
    die Speicherschlüssel sind zeichengleich mit der Firefox-Fassung (Vertragszeile);
    der Ausschaltweg (Goodbye → Tab weg → `bridgeEnabled: false`) gehört in diese Spec
    und hat mit `chromiumWorker_shouldSayGoodbyeBeforeTheTabGoesAway` seinen Fall.
- **2026-11-26, angelegt.** Zweite Teilung: `docs/72` hatte nach dem Zusammenschluss
  dreimal geblockt (Manifest, `api.js`, Parität, Socket, Optionsseite in einer Datei).
  Diese Spec trägt Worker, Socket und Einstellungen; `docs/72` behält Manifest, `api.js`,
  `protocol.js` und die Paritätsprüfung. Die Stufentexte sind wörtlich die des Architekten.

- **2026-11-27, gebaut und abgenommen.** Worker (554 Zeilen), Brücke (509 Zeilen),
  `bridge.html`, `options.html`, `options.js`; sechs Worker-, drei Socket- und ein
  Optionsfall. `grep -c 'WebSocket' chromium/background.js` ⇒ 0, die vier Seam-Anker je
  `1`, `browser.*`-Sweep ohne Ausgabe, `npm test` ⇒ **603 pass**, `# fail 0`, `parity
  --check` 7/7, `npm run check` Exit 0 (38 Dateien), `build-test-extension.mjs
  --self-check --source chromium` ⇒ `seams ok`. Die vier zusätzlichen Reparaturfälle
  (geschlossen, wegnavigiert, `onStartup`, `goodbye` vor dem Schließen) kamen mit
  Block 1 des Reviews; deshalb 603 statt 599.
