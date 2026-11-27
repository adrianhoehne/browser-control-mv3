---
description: Die dreizehn Draht-Methoden der Chromium-Erweiterung — Injection-Naht, Tab-Werkzeuge, read, click, type, inspect, frames, eval, screenshot, transcript; eigenständiger Port gegen dasselbe Protokoll.
status: proposed
---

# Die Werkzeuge der Chromium-Erweiterung

Dritter Teil von `docs/72-chromium-erweiterung.md` (zweiter ist `docs/76-chromium-socket.md`). `docs/72` baut Manifest, `api.js` und `protocol.js`, `docs/76` den Socket und die
Optionsseite; diese Spec baut darauf die dreizehn
Draht-Methoden, die die Bridge erwartet (`bridge-rs/src/protocol.rs`, Gruppe `methods`,
`VERSION 1`). `browser_help` gehört nicht dazu: die Bridge beantwortet es selbst.

**Reihenfolge.** Diese Spec beginnt, sobald `docs/76-chromium-socket.md` steht (Socket und
gepinnter Tab). Laden und Verteilung folgen in `docs/74`, die Messung im echten
Chromium in `docs/75`.

## Anlass

`docs/72` hat den Zuschnitt aus `docs/ROADMAP.md`, Zeile 33, vollzogen: die Chromium-
Erweiterung war für eine Spec zu groß (drei Review-Runden, dritter Block). Die
Werkzeugfamilien sind der zweite der vier Blöcke — sie hängen an einer einzigen Naht,
der Injektion in die Seitenwelt, und sind danach zwölfmal dieselbe Arbeit.

## Ziel

1. **Dreizehn Methoden antworten** mit denselben Antwortfeldern wie die
   Firefox-Fassung: `status`, `navigate`, `open_tab`, `close_tab`, `focus`, `read`,
   `click`, `type`, `inspect`, `frames`, `eval`, `screenshot`, `transcript`.
2. **Eine Naht, einmal gebaut:** `injectScript`, `askPageAgent`, Antworten über den
   Rückweg (`sender.frameId`) — alle Werkzeuge benutzen sie.
3. **Der Seitenagent ist ein Port**, kein geteilter Code: `chromium/page-agent.js`
   neben `extension/page-agent.js`.
4. **Kein Server-Anteil.** `bridge-rs/**` bleibt unberührt.
5. **Der Screenshot-Unterschied bleibt dokumentiert statt ausgeglichen:** in Chromium
   liefert `browser_screenshot` den sichtbaren Ausschnitt, `activated` sagt die Wahrheit
   wie in Firefox.

## Der Vertrag

| Feld | Regel |
|---|---|
| Ort | `chromium/bridge.js`, `chromium/page-agent.js`, `chromium/protocol.js` |
| Reihenfolge | Naht vor jedem Werkzeug, das die Seite befragt (`navigate` wartet über `settleAgentTab`) |
| Antwortfelder | dieselben wie in `bridge-rs/tests/help_contract.rs`; verschachtelte Felder geflacht verglichen |
| Fehlercodes | dieselben wie die Firefox-Fassung (`text_ambiguous`, `offscreen_after_scroll`, `not_readable_after_click`, `click_outcome_unknown`, `eval_not_allowed` …) |
| Injektion | `chrome.scripting.executeScript`, isolierte Welt für den Agenten, `world: "MAIN"` nur für `eval` und die Playermodell-Lesung |
| Screenshot | `chrome.tabs.captureVisibleTab(windowId, {format: "png"})`, nie eine `tabId`, Aktivierung nur bei echtem Wechsel |

## Non-goals

- **Kein Gerüst.** Manifest, `api.js` und `protocol.js` stehen in `docs/72`, Service Worker und Optionsseite in `docs/76`.
- **Keine Messung im echten Chromium.** Die steht in `docs/75`.
- **Kein Paket, keine Doku.** `docs/74`.
- **Kein Store, keine Signierung.**
- **Keine Änderung an `bridge-rs/**` oder `extension/**`.**

## Touch boundary

| Erlaubt | Nicht erlaubt |
|---|---|
| `chromium/bridge.js`, `chromium/page-agent.js` | `chromium/manifest.json`, `chromium/api.js`, `chromium/protocol.js` (gehören zu `docs/72`), `chromium/background.js`, `chromium/options.*` (`docs/76`) |
| `chromium/protocol.js` nur lesen (die Methodenliste entsteht in `docs/72`) | `chromium/options.*`, `chromium/background.js` (gehören zu `docs/76`) |
| `test/chromium-tools.test.js`, `test/chromium-page-agent.test.js`, `test/chromium-behaviour.test.js` | `test/extension.test.js` (unberührt) |
| `test/chromium-socket.test.js` — **nur** der Fall `chromiumSocket_shouldAnswerStatusWithUnsupportedMethod`, den Stufe 4 auf einen echten `status` umschreibt | `test/chromium-manifest.test.js`, `test/chromium-api.test.js`, `test/chromium-worker.test.js`, `test/chromium-options.test.js` |
| — | `bridge-rs/**`, `extension/**`, `scripts/**`, neue Abhängigkeiten |

## Testing

| Datei | Fall | Was er beweist |
|---|---|---|
| `test/chromium-tools.test.js` | `chromiumAnswerFields_browser_<name>_shouldMatchTheRustFieldList` (14) | je Werkzeug dieselben Felder; Vergleichsseite ist `Object.keys(answer.result)` aus einem VM-Lauf von `chromium/bridge.js` mit Stubs |
| `test/chromium-page-agent.test.js` | `chromiumInjection_shouldInjectThePageAgentFileIntoTheIsolatedWorld` | Injektion eines Files, nicht einer Funktion |
| `test/chromium-page-agent.test.js` | `chromiumInjection_shouldWaitForOneAnswerPerFrame` | je Frame eine Antwort, gezählt über den Rückweg |
| `test/chromium-behaviour.test.js` | 13 Fälle (4 Tab-Werkzeuge, `read`, `click`, `type`, `inspect`, `frames`, `eval`, `screenshot`×2, `transcript`) | das Verhalten je Werkzeug, nicht nur die Felder |

Der `browser_help`-Fall ist ein Wächter: er prüft, dass `chromium/protocol.js` **keine**
`help`-Methode führt — die Bridge beantwortet `browser_help` selbst.

Zwei Fälle stehen **nicht** hier: `chromiumToolNames_` und `chromiumMethods_` prüfen die
Werkzeugliste und das Protokoll, und beides entsteht in `docs/72` (Stufe 1 und 2). Sie
laufen dort mit.

## Acceptance criteria

1. **Alle Methoden sind belegt** (13 echte Feldprüfungen plus den `help`-Wächter):

   ```
   npm test > /tmp/bc-test.log 2>&1; echo $?                              # ⇒ 0
   grep -cE '^ok [0-9]+ - chromiumAnswerFields_browser_' /tmp/bc-test.log   # ⇒ 14
   grep -cE '^ok [0-9]+ - chromium(Injection|Navigate|OpenTab|CloseTab|Focus|Read|Click|Type|Inspect|Frames|Eval|Screenshot|Transcript)_' /tmp/bc-test.log  # ⇒ 15
   ```
2. **Die Felder stimmen, auch verschachtelt:** geflacht auf nackte Namen, wie
   `help_contract.rs` es tut; `status`, `inspect` und `frames` werden so verglichen.
3. **Der Server ist unberührt** (gegen den Arbeitsbaum **und** gegen die Basis
   `2f53ba7` — `git diff` gegen den Index ist nach dem Commit blind, dieselbe Korrektur
   wie in `docs/72`, Kriterium 4):
   `git status --porcelain -- bridge-rs/ extension/` ⇒ keine Ausgabe, und
   `git log --oneline 2f53ba7..HEAD -- bridge-rs/ extension/` ⇒ keine Ausgabe.
4. **Kein Test bricht:** `npm test` ⇒ `# fail 0`.
5. **Die Naht ist eine:** `grep -c 'scripting.executeScript' chromium/bridge.js` ⇒
   mindestens `1`, und `grep -c 'world: "MAIN"' chromium/bridge.js` ⇒ `2` (eval und
   Playermodell).

## Dev plan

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
   `chrome.*`-Aufrufe über `api.js` (`BC_API.call` für Methoden, `BC_API.listen` für
   `addListener`-Pfade).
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

### What could go wrong

- **Der Seitenagent ist der größte Brocken** (2457 Zeilen in der Firefox-Fassung). Er
  wird portiert, nicht geteilt; die DOM-Ops sind zu großen Teilen unverändert.
- **`world: "MAIN"` hat kein `chrome.runtime`** (gemessen). Deshalb antwortet nur der
  Agent in der isolierten Welt; `eval` und die Playermodell-Lesung sind `func`-Injection
  ohne Rückkanal.
- **Der Screenshot braucht einen aktiven, sichtbaren Tab.** `activated` folgt der
  Firefox-Bedeutung; scheitert die Aufnahme trotz aktivem Tab, ist
  `windows.update(windowId, {focused: true})` der nächste Griff — eine
  Betreiberentscheidung, weil er das Fenster nach vorn holt.
- **`captureVisibleTab` ist auf zwei Aufrufe je Sekunde begrenzt**
  (`tabs.MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND`); die Schrumpf-Leiter der
  Firefox-Fassung bleibt.
- **Zwölf Werkzeuge, eine Naht:** wer die Naht ändert, ändert alle.

### Ordering and dependencies

5 (Naht) vor 6 bis 12; 6 vor 7, 8, 9; 12 setzt 5, 6 und 10 voraus (die Playermodell-Lesung
ist derselbe MAIN-Welt-`func`). Kein Werkzeug gilt als gebaut, bevor sein
`chromiumAnswerFields_*`-Fall existiert.

## Bekannte Lücken

- **Nichts davon läuft gegen ein echtes Chromium**, bis `docs/75` gebaut ist. Die
  Verhaltensfälle arbeiten mit Stubs.
- **`transcript` ist der riskanteste Port**: das YouTube-Playermodell wird in Firefox
  über `wrappedJSObject` gelesen, in Chromium über eine `func`-Injection in die
  Seitenwelt. Ob das Modell so zurückkommt, ist ungemessen.
- **`webRequest` in einer Erweiterungsseite** (nicht im Service Worker) ist für Chromium
  eine Analogie zur Firefox-Fassung, kein belegtes Verhalten.

## Open questions

**Keine.** Der Screenshot wird dokumentiert, nicht ausgeglichen; die zweite Verbindung
ersetzt die erste; die Messung folgt in `docs/75` (Betreiberentscheidungen vom
2026-11-26).

## Review

| Runde | Datum | Urteil | Kernpunkte |
|---|---|---|---|
| — | 2026-11-26 | noch nicht geprüft | entstanden aus der Teilung von `docs/72` (dritter Block) |

## Log

- **2026-11-26, angelegt.** Heraustrennen der Werkzeugfamilien aus `docs/72` (die zwei
  Paritätsfälle `chromiumToolNames_` und `chromiumMethods_` bleiben in `docs/72`, weil
  Stufe 2 dort das Protokoll prüft) nach
  `CONTRIBUTING.md`, Schritt 4 (dritter Block ⇒ Teilung) und `docs/ROADMAP.md`,
  Zeile 33 (vier Blöcke). Die Stufen 5 bis 12 sind wörtlich die des Architekten.
