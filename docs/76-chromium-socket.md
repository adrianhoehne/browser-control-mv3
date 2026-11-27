---
description: Der zweite von fünf Teilen: Service Worker, gepinnter Brücken-Tab und Optionsseite der Chromium-Erweiterung — der Socket lebt im Tab, nicht im Worker.
status: proposed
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
   wenn der Betreiber ihn schließt oder die Seite wegnavigiert.
2. **Der Socket lebt im Tab:** `hello` mit `protocol: 1` und Token, `welcome`,
   `goodbye`, Backoff statt Schleife.
3. **Was keinen Handler hat, wird beantwortet:** `status` gibt es erst in `docs/73`,
   bis dahin antwortet der Client `unsupported_method` statt zu schweigen.
4. **Die Optionsseite hat drei Kästchen** (Passwortfelder, Code-Auswertung, Screenshots);
   der vierte Schalter ist `DEFAULT_BRIDGE_ENABLED`, den der Worker liest.
5. **Die drei Seam-Anker** stehen zeichengleich, damit der E2E aus `docs/75` die
   Testkopie bauen kann.

## Der Vertrag

| Feld | Regel |
|---|---|
| Ort | `chromium/background.js`, `chromium/bridge.html`, `chromium/bridge.js`, `chromium/options.html`, `chromium/options.js` |
| Socket | im gepinnten Tab, nie im Worker (`grep -c 'WebSocket' chromium/background.js` ⇒ 0) |
| API-Zugriff | nur über `chromium/api.js` aus `docs/72` |
| Seam-Anker | `const DEFAULT_ENDPOINT = "ws://127.0.0.1:8110";`, `      token: asText(stored[TOKEN_KEY]),` (sechs Leerzeichen), `const DEFAULT_BRIDGE_ENABLED = false;` in `bridge.js` **und** `background.js` |
| Reihenfolge | `docs/72` zuerst: diese Spec benutzt `api.js` und `protocol.js` |

## Non-goals

- **Kein Werkzeug.** `docs/73`.
- **Keine Messung im echten Chromium.** `docs/75`.
- **Kein Paket, keine Doku.** `docs/74`.
- **Keine Änderung an `chromium/manifest.json`, `chromium/api.js`, `chromium/protocol.js`.**

## Touch boundary

| Erlaubt | Nicht erlaubt |
|---|---|
| `chromium/background.js`, `chromium/bridge.html`, `chromium/bridge.js`, `chromium/options.html`, `chromium/options.js` | `chromium/manifest.json`, `chromium/api.js`, `chromium/protocol.js` (gehören zu `docs/72`), `chromium/page-agent.js` (`docs/73`) |
| `test/chromium-socket.test.js`, `test/chromium-worker.test.js`, `test/chromium-options.test.js` | `test/chromium-manifest.test.js`, `test/chromium-api.test.js`, `test/chromium-tools.test.js` (`docs/72`) |
| — | `extension/**`, `bridge-rs/**`, `scripts/**`, `.github/**`, neue Abhängigkeiten |

## Testing

| Datei | Fall | Was er beweist |
|---|---|---|
| `test/chromium-worker.test.js` | `chromiumWorker_shouldOpenExactlyOnePinnedBridgeTab` | genau ein gepinnter Brücken-Tab |
| `test/chromium-worker.test.js` | `chromiumWorker_shouldRebuildTheTabAfterTheOperatorClosedIt` | der Tab wird nach dem Schließen wieder aufgebaut |
| `test/chromium-socket.test.js` | `chromiumSocket_shouldSendHelloWithProtocolOne` | `hello` trägt `protocol: 1` und das Token |
| `test/chromium-socket.test.js` | `chromiumSocket_shouldAnswerStatusWithUnsupportedMethod` | solange `status` keinen Handler hat (`docs/73`, Stufe 4) antwortet der Client `unsupported_method`. `docs/73` schreibt den Fall beim Bau von Stufe 4 um |
| `test/chromium-socket.test.js` | `chromiumSocket_shouldBackOffInsteadOfLoopingAfterA4409` | `4409` (REPLACED) führt zu Backoff, nicht zu einer Wiederholschleife |
| `test/chromium-options.test.js` | `chromiumOptions_shouldDefaultTheThreePageSwitchesToOff` | die drei Kästchen stehen aus |

## Acceptance criteria

Nach `docs/72` (dort gemessen: heute 586): `npm test` ⇒ `# pass 593`, `# fail 0`.

1. **Der Worker hält keinen Socket:**
   `grep -c 'WebSocket' chromium/background.js` ⇒ `0`.
2. **Die Fälle sind belegt** (ein Lauf, dann greppen):

   ```
   npm test > /tmp/bc-test.log 2>&1; echo $?
   grep -cE '^ok [0-9]+ - chromiumWorker_'  /tmp/bc-test.log   # ⇒ 2
   grep -cE '^ok [0-9]+ - chromiumSocket_'  /tmp/bc-test.log   # ⇒ 3
   grep -cE '^ok [0-9]+ - chromiumOptions_' /tmp/bc-test.log   # ⇒ 1
   ```
3. **Die drei Seam-Anker stehen zeichengleich** (gemessen wie in
   `scripts/e2e/build-test-extension.mjs`, `SEAMS`):

   ```
   grep -cF 'const DEFAULT_ENDPOINT = "ws://127.0.0.1:8110";' chromium/bridge.js     # ⇒ 1
   grep -cF '      token: asText(stored[TOKEN_KEY]),'        chromium/bridge.js     # ⇒ 1
   grep -cF 'const DEFAULT_BRIDGE_ENABLED = false;' chromium/bridge.js         # ⇒ 1
   grep -cF 'const DEFAULT_BRIDGE_ENABLED = false;' chromium/background.js     # ⇒ 1
   ```
4. **Der Server ist unberührt:**
   `git status --porcelain -- bridge-rs/ extension/` ⇒ keine Ausgabe, und
   `git log --oneline 2f53ba7..HEAD -- bridge-rs/ extension/` ⇒ keine Ausgabe.
5. **Der Unit-Lauf bleibt grün:** `npm test` ⇒ `# fail 0` und `# pass 599`
   (593 nach `docs/72` plus die sechs Fälle dieser Spec).

## Dev plan

3. **Service Worker und gepinnter Tab.** `chromium/background.js` (Port von
   `extension/background.js` ohne Container), `chromium/bridge.html`, `chromium/bridge.js`
   (Einstellungen, `connect`, `sendHello`, `welcome`, `goodbye`, Backoff,
   `reportConnection`); `test/chromium-worker.test.js`, `test/chromium-socket.test.js`.
   Der Worker hält keinen Socket und keinen Zustand über einen Weckruf hinaus: er öffnet
   `bridge.html` `pinned`, hängt `action.onClicked` an den Toolbar-Schalter (`docs/44`) und
   repariert den Tab bei `tabs.onRemoved`, `onUpdated`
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
   `extension/options.html` und `options.js`): Endpunkt, Token, die drei Kästchen, der
   Hinweis auf den sichtbaren Ausschnitt beim Screenshot; `test/chromium-options.test.js`.
   Beweis: `^ok [0-9]+ - chromiumOptions_shouldDefaultTheThreePageSwitchesToOff`.

### What could go wrong

- **Der Worker wird entladen.** Socket, Einstellungen und Tab-Liste liegen deshalb im
  Tab; im Worker steht kein `setInterval`, kein Keepalive-Trick.
- **`getBrowserInfo` fehlt in Chromium.** Die Kennung kommt aus `navigator.userAgentData`,
  Rückfall User-Agent, dann `unknown`.
- **`bridgeTabId` ist nur ein Hinweis.** Die Wahrheit liefert `tabs.query({url: bridgeUrl()})`.

### Ordering and dependencies

3 vor 3b (die Optionsseite schreibt in denselben Speicher, den der Worker liest). Diese
Spec setzt `docs/72` voraus; `docs/73` setzt sie voraus.

## Bekannte Lücken

- **Die automatische `status`-Anfrage der Bridge bleibt bis `docs/73` Stufe 4 ohne
  Antwort.** `hub.rs:471` schickt direkt nach `welcome` ein `status`; der Client antwortet
  `unsupported_method`, die Bridge verwirft es still. Das ist Absicht.
- **Nichts davon läuft gegen ein echtes Chromium**, bis `docs/75` gebaut ist.
- **Die Optionsseite prüft nur die Voreinstellungen**, nicht das Eintragen von Endpunkt
  und Token im echten Browser.

## Open questions

**Keine.**

## Review

| Runde | Datum | Urteil | Kernpunkte |
|---|---|---|---|
| — | 2026-11-26 | noch nicht geprüft | entstanden aus der zweiten Teilung von `docs/72` |

## Log

- **2026-11-26, angelegt.** Zweite Teilung: `docs/72` hatte nach dem Zusammenschluss
  dreimal geblockt (Manifest, `api.js`, Parität, Socket, Optionsseite in einer Datei).
  Diese Spec trägt Worker, Socket und Einstellungen; `docs/72` behält Manifest, `api.js`,
  `protocol.js` und die Paritätsprüfung. Die Stufentexte sind wörtlich die des Architekten.
