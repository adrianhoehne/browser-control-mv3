---
description: Die dreizehn Draht-Methoden der Chromium-Erweiterung — Injection-Naht, Tab-Werkzeuge, read, click, type, inspect, frames, eval, screenshot, transcript; eigenständiger Port gegen dasselbe Protokoll.
status: active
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
der Injektion in die Seitenwelt, und sind danach je Werkzeug dieselbe Arbeit.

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
| Ort | `chromium/bridge.js`, `chromium/page-agent.js` (`chromium/protocol.js` wird hier nur gelesen) |
| Reihenfolge | Naht vor jedem Werkzeug, das die Seite befragt; `settleAgentTab` gehört zur Naht, weil `navigate` und `click` sie brauchen |
| Antwortfelder | dieselben wie in `bridge-rs/tests/help_contract.rs`; verschachtelte Felder geflacht und sortiert verglichen |
| Soll-Listen | zur Testzeit aus `bridge-rs/tests/help_contract.rs` gelesen (`EXPECTED_RETURNS` 5, `MEASURED_RETURNS` 9), nie als Literal kopiert |
| Fehlercodes | dieselben wie die Firefox-Fassung (`text_ambiguous`, `offscreen_after_scroll`, `not_readable_after_click`, `click_outcome_unknown`, `eval_not_allowed` …) |
| Injektion | `chrome.scripting.executeScript`, isolierte Welt für den Agenten, `world: "MAIN"` nur für `eval` und die Playermodell-Lesung |
| Zustellung | `chrome.tabs.sendMessage` **ohne** `frameId`-Option, wenn `allFrames` gilt; `{frameId: 0}` nur für den Einzelframe |
| Kein `browser.` | in `chromium/**` außer `api.js` und `page-agent.js` (`docs/76`, Kriterium 4); die drei Seam-Anker aus `docs/76`, Kriterium 3, bleiben zeichengleich |
| Screenshot | `chrome.tabs.captureVisibleTab(windowId, {format: "png"})`, nie eine `tabId`, Aktivierung nur bei echtem Wechsel |

## Non-goals

- **Kein Gerüst.** Manifest, `api.js` und `protocol.js` stehen in `docs/72`, Service Worker und Optionsseite in `docs/76`.
- **Kein Fensterwechsel im Screenshot.** `windows.update(windowId, {focused: true})` wird in diesem Inkrement **nicht** gebaut; scheitert die Aufnahme, antwortet der Fehler, den die Firefox-Fassung antwortet.
- **Keine Messung im echten Chromium.** Die steht in `docs/75`.
- **Kein Paket, keine Doku.** `docs/74`.
- **Kein Store, keine Signierung.**
- **Keine Änderung an `bridge-rs/**` oder `extension/**`.**

## Touch boundary

| Erlaubt | Nicht erlaubt |
|---|---|
| `chromium/bridge.js`, `chromium/page-agent.js` | `chromium/manifest.json`, `chromium/api.js`, `chromium/protocol.js` (gehören zu `docs/72`, `protocol.js` wird nur gelesen) |
| `test/chromium-tools.test.js` — die 14 Feldprüfungen kommen in die **bestehende** Datei; `chromiumToolNames_` und `chromiumMethods_` bleiben unverändert | `chromium/background.js`, `chromium/options.*`, `chromium/bridge.html` (gehören zu `docs/76`) |
| `test/chromium-page-agent.test.js`, `test/chromium-behaviour.test.js`, `test/chromium-harness.js` (Helfer, kein Fall — `test/*.test.js` ist das Glob) | `test/extension.test.js` (unberührt), `test/bridge-tab.test.js` |
| `test/chromium-socket.test.js` — **nur** der Fall `chromiumSocket_shouldAnswerStatusWithUnsupportedMethod` (er heißt danach `chromiumSocket_shouldAnswerStatusWithTheAgentTabMarked`) und die Stubs, die er dafür braucht | `test/chromium-manifest.test.js`, `test/chromium-api.test.js`, `test/chromium-worker.test.js`, `test/chromium-options.test.js` |
| — | `bridge-rs/**`, `extension/**`, `scripts/**`, neue Abhängigkeiten |

## Testing

Ein gemeinsamer Helfer `test/chromium-harness.js` trägt die Stubs (Chrome-Objekt für
`tabs`/`windows`/`scripting`/`runtime`/`storage`/`webRequest`, ein scripted page je Tab mit
`answer(op, args, frameId)`, Timer-Warteschlange) und den Fahrer aus
`test/chromium-socket.test.js` (`socket.receive({type: REQUEST, id, method, params})`).
Die drei Testdateien bauen darauf auf.

Zwei Schalter des Helfers stellen die Messung aus `docs/75` nach, beide standardmäßig aus:
`port.closesEarly` lässt `tabs.sendMessage` mit Chromiums Satz „The message port closed
before a response was received" (`PORT_CLOSED_MESSAGE`) ablehnen, während die Antwort über
`runtime.sendMessage` weiterläuft, und `injection.reportsNoFrame` meldet eine `files`-Injektion,
die keinen Frame gezählt hat.

| Datei | Fall | Was er beweist |
|---|---|---|
| `test/chromium-tools.test.js` | `chromiumAnswerFields_browser_<name>_shouldMatchTheRustFieldList` (13) | je Werkzeug dieselben Felder; Ist-Seite ist `Object.keys(answer.result)` aus einem VM-Lauf von `chromium/bridge.js` mit Stubs, Soll-Seite die geflachte und sortierte Liste aus `help_contract.rs` |
| `test/chromium-tools.test.js` | `chromiumAnswerFields_browser_help_shouldStayTheBridgesJob` | `browser_help` hat **keine** Methode: `MEASURED_RETURNS` führt `("browser_help", &[])`, und `protocol.js` kennt kein `help` |
| `test/chromium-page-agent.test.js` | `chromiumInjection_shouldInjectThePageAgentFileIntoTheIsolatedWorld` | Injektion eines Files (`files: ["page-agent.js"]`), kein Funktions-Quelltext, kein `world` |
| `test/chromium-page-agent.test.js` | `chromiumInjection_shouldWaitForOneAnswerPerFrame` | je Frame eine Antwort, gezählt über den Rückweg (`sender.frameId`) |
| `test/chromium-page-agent.test.js` | `chromiumInjection_shouldNotReadThePortClosingAsSilence` | Chromiums geschlossener Nachrichtenport („The message port closed before a response was received") nach **gezählter** Injektion ist kein Schweigen: die Antwort kommt über den Rückweg, `read` liefert Text und `settled: true` statt `not_readable` |
| `test/chromium-page-agent.test.js` | `chromiumInjection_shouldReadAnUncountedInjectionAsSilence` | die Gegenprobe: zählt die Injektion **keinen** Frame, ist dieselbe Ablehnung Schweigen, und `read` endet als `not_readable` |
| `test/chromium-page-agent.test.js` | `chromiumPageAgent_shouldAnswerTheInventoryOfItsFrame` | der portierte Seitenagent **läuft**: eine Zuhörerstelle, Antwort unter dem eigenen `callId`, `href`/`top` je Frame, kein Echo auf fremde Nachrichten |
| `test/chromium-behaviour.test.js` | `chromiumNavigate_shouldAnswerCompleteAndSettled` | `navigate` wartet auf `complete` und die Ruhe, meldet `tabId`/`url`/`title` |
| `test/chromium-behaviour.test.js` | `chromiumOpenTab_shouldRefuseAboveTheLimitOfFive` | die Obergrenze 5 mit `too_many_tabs` |
| `test/chromium-behaviour.test.js` | `chromiumCloseTab_shouldAnswerTabIdAndClosed` | `close_tab` entfernt den Tab, vergisst ihn im Speicher |
| `test/chromium-behaviour.test.js` | `chromiumFocus_shouldReportTheFocusedFlagAfterFocusing` | `focus` liest `focused` nach, statt es zu behaupten |
| `test/chromium-behaviour.test.js` | `chromiumRead_shouldAnswerOffsetCharsAndTotalChars` | `read` blättert (`offset`/`chars`/`totalChars`) |
| `test/chromium-behaviour.test.js` | `chromiumClick_shouldRefuseAmbiguousTextWithCandidates` | `text_ambiguous` mit Kandidaten und Rat |
| `test/chromium-behaviour.test.js` | `chromiumType_shouldRefuseAPasswordFieldWhileTheSwitchIsOff` | `password_not_allowed` bei `allowPasswordFields: false` |
| `test/chromium-behaviour.test.js` | `chromiumInspect_shouldCarryOffscreenForEveryElement` | `offscreen` an jedem Element |
| `test/chromium-behaviour.test.js` | `chromiumFrames_shouldAnswerTabIdUrlCountAndTheFrameList` | Frame-Inventur aus den Selbstmeldungen |
| `test/chromium-behaviour.test.js` | `chromiumEval_shouldInjectWithWorldMain` | `eval` läuft als `func`-Injektion mit `world: "MAIN"` |
| `test/chromium-behaviour.test.js` | `chromiumScreenshot_shouldActivateTheTabBeforeTheCapture` | Aktivierung vor der Aufnahme, `activated: true` nur nach echtem Wechsel |
| `test/chromium-behaviour.test.js` | `chromiumScreenshot_shouldNeverPassATabToCaptureVisibleTab` | `captureVisibleTab(windowId, …)`, nie eine `tabId` |
| `test/chromium-behaviour.test.js` | `chromiumTranscript_shouldReadTheModelInTheMainWorld` | die Playermodell-Lesung ist eine eigene `func`-Injektion in die Seitenwelt |

Der `browser_help`-Fall ist ein Wächter: er prüft, dass `chromium/protocol.js` **keine**
`help`-Methode führt — die Bridge beantwortet `browser_help` selbst.

Dazu ein Fall ohne Werkzeugbezug: `chromiumAnswerFields_shouldCoverEveryToolTheRustGuardNames`
hält die vierzehn Namen aus `EXPECTED_RETURNS`/`MEASURED_RETURNS` gegen die Fälle der Tabelle.
Er fängt das eine Loch, das die Einzelfälle nicht sehen: einen Namen, den die Rust-Seite
führt und für den hier niemand eine Feldprüfung geschrieben hat.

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
2. **Die Felder stimmen, auch verschachtelt:** rekursiv geflacht auf nackte Namen und
   sortiert verglichen, wie `help_contract.rs` es tut; `status`, `inspect` und `frames`
   werden so verglichen. Die Soll-Listen werden zur Testzeit aus
   `bridge-rs/tests/help_contract.rs` gelesen.
3. **Der Server ist unberührt** (gegen den Arbeitsbaum **und** gegen die Basis
   `2f53ba7` — `git diff` gegen den Index ist nach dem Commit blind, dieselbe Korrektur
   wie in `docs/72`, Kriterium 4):
   `git status --porcelain -- bridge-rs/ extension/` ⇒ keine Ausgabe, und
   `git log --oneline 2f53ba7..HEAD -- bridge-rs/ extension/` ⇒ keine Ausgabe.
4. **Kein Test bricht:** `npm test` ⇒ `# fail 0`, `# cancelled 0` (Stand nach dieser
   Spec: `# pass 634`).
5. **Die Naht ist eine:** eine Aufrufstelle, zwei MAIN-Welten, beide Literale inline.
   `eval` und die Playermodell-Lesung gehen durch `injectScript`, nicht an ihm vorbei:

   ```
   grep -c 'scripting.executeScript' chromium/bridge.js             # ⇒ mindestens 1
   grep -c 'API.call("scripting.executeScript"' chromium/bridge.js  # ⇒ 1, die eine Naht
   grep -c 'world: "MAIN"' chromium/bridge.js                       # ⇒ 2 (eval und Playermodell)
   ```

## Dev plan

4. **`status`.** `collectStatus`, Tab-Speicher (`agentTabIds` in `storage.local`),
   `toWindowSummary`/`toTabSummary`; die Filterung nach `cookieStoreId` entfällt (Chromium
   hat das Feld nicht), an ihre Stelle tritt `!tab.incognito`. Felder unverändert. Dazu
   der `help`-Wächter `chromiumAnswerFields_browser_help_shouldStayTheBridgesJob`.
   Proof: `^ok [0-9]+ - chromiumAnswerFields_browser_status_shouldMatchTheRustFieldList` ⇒ `1`,
   `^ok [0-9]+ - chromiumAnswerFields_browser_help_shouldStayTheBridgesJob` ⇒ `1`.
   Der Fall `chromiumSocket_shouldAnswerStatusWithUnsupportedMethod` wird hier auf einen
   echten `status` umgeschrieben: er behält den Namensanfang `chromiumSocket_` (die
   Zählung `docs/76`, Kriterium 2, bleibt bei 3) und die zweite Hälfte (`no_such_method` ⇒
   `unsupported_method`, genau eine Antwort je Anfrage).

5. **Injection-Naht, Seitenagent und Ruhe** (muss vor jedem Werkzeug stehen, das die Seite
   befragt — `navigate` wartet über `settleAgentTab`): `chromium/page-agent.js` (Port von
   `extension/page-agent.js`: die OPS `inventory`, `read`, `settle`, `click`, `type`,
   `inspect`, `transcriptGate`, `transcriptCaption`, `transcriptMenu` mit ihren Helfern;
   unverändert bis auf die zwei `chrome.runtime`-Zeilen am Dateiende und den entfallenden
   `transcriptModel`-Op, dessen Lesung in die MAIN-Welt wandert, weil die isolierte Welt
   die Seitenvariablen nicht sieht und `window.wrappedJSObject` hier fehlt),
   in `chromium/bridge.js`: `injectScript`, `askPageAgent`, `createReplyCollection`,
   `sendPageMessage`, `pageAgentDetails`, `replyOf`, `listenForPageReplies`,
   `pageRefusalFor`, dazu die Ruhe-Maschine `settlePageRequest`, `settleAgentTab`,
   `haltSignal`, `settleWindow`, `guardAfter` (sie braucht `navigate` in Stufe 6).
   Chromium: `chrome.scripting.executeScript({target: {tabId, allFrames: true} oder
   {tabId, frameIds: [0]}, files: ["page-agent.js"]})`. Die Frame-Id kommt aus dem
   **Rückweg** (`chrome.runtime.sendMessage` → `sender.frameId`); auf dem Hinweg ist
   `sender.frameId` `undefined` (2026-11-26 an Chromium 157 gemessen). Zustellung ohne
   `frameId`-Option bei `allFrames: true`, `{frameId: 0}` für den Einzelframe; `world`
   bleibt weg, der Agent gehört in die isolierte Welt.
   Proof: `^ok [0-9]+ - chromiumInjection_shouldInjectThePageAgentFileIntoTheIsolatedWorld` ⇒ `1`,
   `^ok [0-9]+ - chromiumInjection_shouldWaitForOneAnswerPerFrame` ⇒ `1`.

6. **`navigate`, `open_tab`, `close_tab`, `focus`.** Port von `startNavigation`,
   `waitForTabComplete`, `navigationResult`, `openAgentTab`, `createTabBelowTheLimit`
   (`AGENT_TAB_LIMIT` 5), `closeAgentTab`, `focusAgentTab`, `pageSlots` je Tab; alle
   `chrome.*`-Aufrufe über `api.js` (`BC_API.call` für Methoden, `BC_API.listen` für
   `addListener`-Pfade).
   Proof: je Werkzeug ein Verhaltensfall (`chromiumNavigate_`, `chromiumOpenTab_`,
   `chromiumCloseTab_`, `chromiumFocus_`) plus
   `^ok [0-9]+ - chromiumAnswerFields_browser_navigate_shouldMatchTheRustFieldList` ⇒ `1`
   (dasselbe für die drei anderen).

7. **`read`.** `readAgentTabPage`, `readRequestParams` (`offset`, `maxChars`, `mode`),
   `pageResultOf`, `offsetOutOfRangeMessageFor`, `notReadableErrorForTab`, `contentTypeOf`.
   Proof: `^ok [0-9]+ - chromiumRead_shouldAnswerOffsetCharsAndTotalChars` ⇒ `1` plus Feldlistfall.

8. **`click` und `type`.** `clickAgentTab`, `clickResult`, `clickOutcomeOf`,
   `textAmbiguousMessageFor`, `noMatchMessageFor`, `claimPageSlot`, `releasePageSlot`,
   `typeAgentTab`, `typeResult`, `typeOutcomeOf`, `passwordFieldsAllowed`.
   Proof: `^ok [0-9]+ - chromiumClick_shouldRefuseAmbiguousTextWithCandidates` ⇒ `1`,
   `^ok [0-9]+ - chromiumType_shouldRefuseAPasswordFieldWhileTheSwitchIsOff` ⇒ `1`.

9. **`inspect`.** `inspectAgentTab`, `inspectResultOf`, `inspectPageRequest`; die
   `>>>`-Regel bleibt im Seitenagent.
   Proof: `^ok [0-9]+ - chromiumInspect_shouldCarryOffscreenForEveryElement` ⇒ `1` plus Feldlistfall.

9b. **`frames`.** `framesAgentTab`, `framesOf`, `frameErrorFor` (Port aus
   `extension/bridge.js`); `test/chromium-behaviour.test.js` bekommt
   `chromiumFrames_shouldAnswerTabIdUrlCountAndTheFrameList`. Ohne diese Stufe fehlt ein
   Werkzeug: die dreizehn Wire-Methoden enthalten `frames`.
   Proof: `^ok [0-9]+ - chromiumFrames_shouldAnswerTabIdUrlCountAndTheFrameList` ⇒ `1`.

10. **`eval` in der Seitenwelt.** `evalInPage`, `evalAgentTab`, `evalResultOf`, injiziert
    als `chrome.scripting.executeScript({target, world: "MAIN", args: [code, limits,
    want], func: evalInPage})`. Geprüft in der Chrome-Doku zu `scripting`:
    `ScriptInjection.world` mit `ExecutionWorld.MAIN` seit Chrome 95 — derselbe Name wie
    in Firefox. Der MAIN-Weg ist die Entscheidung, kein Ersatzweg: eine Datei in die
    MAIN-Welt zu injizieren hilft nicht, weil `chrome.runtime` dort fehlt. Ob das Modell
    so zurückkommt, misst `docs/75`, nicht diese Stufe.
    Proof: `^ok [0-9]+ - chromiumEval_shouldInjectWithWorldMain` ⇒ `1` plus Feldlistfall.

11. **`screenshot`.** `captureTabOnce` → `chrome.tabs.captureVisibleTab(tab.windowId,
    {format: "png"})`. `captureAgentTab` aktiviert den Tab **nur, wenn er nicht schon
    aktiv ist** (`tab.active !== true`), und setzt `activated` genauso wie Firefox: `true`
    nur nach einem echten Wechsel, `false` wenn der Tab schon vorn war (`docs/20`,
    `docs/21`). Ein Fensterwechsel wird nicht gebaut (`## Non-goals`); scheitert die
    Aufnahme, antwortet `screenshot_failed` wie in der Firefox-Fassung. Die Schrumpf-Leiter
    bleibt. Grenze: `captureVisibleTab` nimmt keine `tabId`, liefert nur den sichtbaren
    Ausschnitt des aktiven Tabs und ist auf zwei Aufrufe je Sekunde begrenzt
    (`tabs.MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND`).
    Proof: `^ok [0-9]+ - chromiumScreenshot_shouldActivateTheTabBeforeTheCapture` ⇒ `1`,
    `^ok [0-9]+ - chromiumScreenshot_shouldNeverPassATabToCaptureVisibleTab` ⇒ `1`.

12. **`transcript`.** `watchTranscriptCaptionWire` (`chrome.webRequest.onBeforeRequest`,
    Filter `*://*.youtube.com/api/timedtext*`, nur beobachtend),
    `transcriptCaptionWireOf`, die Wartefunktionen, `transcriptAgentTab`,
    `restoreTranscriptPlayer`. Ein Unterschied, den die Tabelle oben nicht nennt: der
    Firefox-Agent liest das Playermodell über `window.wrappedJSObject`
    (`extension/page-agent.js:1776`); das Feld gibt es in Chromium nicht, und die
    isolierte Welt sieht die Seitenvariablen nicht. Ersatz: die Modell-Lesung läuft als
    eigene `func`-Injection in die Seitenwelt (`world: "MAIN"`) und gibt nur Spuren,
    `audioTracks` und Namen zurück.
    Proof: `^ok [0-9]+ - chromiumTranscript_shouldReadTheModelInTheMainWorld` ⇒ `1` plus Feldlistfall.

### What could go wrong

- **Der Seitenagent ist der größte Brocken** (2457 Zeilen in der Firefox-Fassung). Er
  wird portiert, nicht geteilt; die DOM-Ops sind zu großen Teilen unverändert.
- **`world: "MAIN"` hat kein `chrome.runtime`** (gemessen). Deshalb antwortet nur der
  Agent in der isolierten Welt; `eval` und die Playermodell-Lesung sind `func`-Injection
  ohne Rückkanal.
- **Der Screenshot braucht einen aktiven, sichtbaren Tab.** `activated` folgt der
  Firefox-Bedeutung; ohne Fensterwechsel bleibt ein Tab in einem Fenster hinten ein
  ehrlicher Fehler.
- **`captureVisibleTab` ist auf zwei Aufrufe je Sekunde begrenzt**
  (`tabs.MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND`); die Schrumpf-Leiter der
  Firefox-Fassung bleibt.
- **Eine Naht, alle Werkzeuge:** wer die Naht ändert, ändert alle.

### Ordering and dependencies

5 (Naht) vor 6 bis 12; 6 vor 7, 8, 9; 12 setzt 5, 6 und 10 voraus (die Playermodell-Lesung
ist derselbe MAIN-Welt-`func`). Kein Werkzeug gilt als gebaut, bevor sein
`chromiumAnswerFields_*`-Fall existiert.

## Bekannte Lücken

- **Nichts davon läuft gegen ein echtes Chromium**, bis `docs/75` gebaut ist. Die
  Verhaltensfälle arbeiten mit Stubs und belegen Verzweigungen, nicht Chromium.
- **`transcript` ist der riskanteste Port**: das YouTube-Playermodell wird in Firefox
  über `wrappedJSObject` gelesen, in Chromium über eine `func`-Injektion in die
  Seitenwelt. Ob das Modell so zurückkommt, ist ungemessen.
- **`webRequest` in einer Erweiterungsseite** (nicht im Service Worker) ist für Chromium
  eine Analogie zur Firefox-Fassung, kein belegtes Verhalten.
- **`windows.update({focused: true})`** als zweiter Griff des Screenshots ist bewusst
  nicht gebaut (`## Non-goals`); ein hinten stehendes Fenster bleibt ein Fehler.
- **`docs/76` nennt den umgeschriebenen Fall noch unter seinem alten Namen**
  (`## Testing`, Zeile 85, und die Belegzeile 178: `chromiumSocket_shouldAnswerStatusWithUnsupportedMethod`).
  Er heißt jetzt `chromiumSocket_shouldAnswerStatusWithTheAgentTabMarked`; die Zählung
  `chromiumSocket_` ⇒ 3 bleibt. Die Zeile in `docs/76` gehört zu jenem Inkrement und wird
  hier nicht angefasst — gemeldet, nicht geändert.

## Open questions

**Keine.** Der Screenshot wird dokumentiert, nicht ausgeglichen; der Fensterwechsel ist
ausgeschlossen; `eval` und die Playermodell-Lesung gehen über die MAIN-Welt; die Messung
folgt in `docs/75` (Betreiberentscheidungen vom 2026-11-26).

## Review

| Runde | Datum | Urteil | Kernpunkte |
|---|---|---|---|
| 1 | 2026-11-26 | 🔧 `Fix these` (blockierend) | Naht vor `navigate` (M1), `framesResultOf` existiert nicht (M2), Zustellung an Frame 0 tötet iframes (M3), der `help`-Fall hatte keinen Namen (M4), Soll-Listen ohne Quelle (M5), Socket-Fall ohne Namens- und Inhaltsregel (M6), Port bricht `docs/76` Kriterien 3/4 (M7), Kriterium 5 zählt eine Schreibweise (M8), offene Betreiberfrage mitten in Stufe 11 (M9), vier Tab-Fälle ohne Namen (M10). Alle übernommen. |

## Log

- **2026-11-26, angelegt.** Heraustrennen der Werkzeugfamilien aus `docs/72` (die zwei
  Paritätsfälle `chromiumToolNames_` und `chromiumMethods_` bleiben in `docs/72`, weil
  Stufe 2 dort das Protokoll prüft) nach
  `CONTRIBUTING.md`, Schritt 4 (dritter Block ⇒ Teilung) und `docs/ROADMAP.md`,
  Zeile 33 (vier Blöcke). Die Stufen 5 bis 12 sind wörtlich die des Architekten.
- **2026-11-27, Stufen 4–12 gebaut.** Gemessen:
  `npm test` ⇒ `# pass 634`, `# fail 0`, `# cancelled 0`; Kriterium 1 ⇒ `14` und `15`;
  Kriterium 5 ⇒ `scripting.executeScript` siebenmal (eine Aufrufstelle, sechs Kommentare),
  `API.call("scripting.executeScript"` einmal, `world: "MAIN"` zweimal; `npm run check` ⇒
  42 Dateien; `npm run test:ci` ⇒ 13/13; `parity.sh` ⇒ 7/7; der E2E-Selbsttest ⇒
  `seams ok`; `bridge-rs/` und `extension/` unberührt.
  Abweichungen, die die Stufen nicht nannten:
  (a) `eval` und die Playermodell-Lesung gehen durch `injectScript` statt je eine eigene
  `executeScript`-Zeile zu haben — die Naht bleibt damit eine, und Kriterium 5 zählt jetzt
  die Aufrufstelle statt der Vorkommen des Wortes.
  (b) Der `transcriptModel`-Op des Seitenagenten ist **nicht** portiert: er liest in Firefox
  über `window.wrappedJSObject`, und diese Tür gibt es in Chromium nicht. Die Lesung ist eine
  `func`-Injektion in die MAIN-Welt (`transcriptModelInPage`), der Op wäre toter Code.
  (c) `watchTranscriptCaptionWire` fängt eine fehlende `webRequest`-Fläche ab und schreibt
  eine Warnzeile: ein Testdoppel ohne das Ereignis soll nicht die ganze Seite aus dem Laufen
  werfen (das hätte `test/chromium-worker.test.js` gebrochen, das außerhalb der Randtabelle
  liegt).
  (d) Zwei zusätzliche Fälle: `chromiumAnswerFields_shouldCoverEveryToolTheRustGuardNames`
  und `chromiumPageAgent_shouldAnswerTheInventoryOfItsFrame` — der erste, weil die
  Einzelfälle einen Namen ohne Fall nicht sehen; der zweite, weil der portierte Seitenagent
  sonst nirgends ausgeführt würde (31 neue Fälle statt der 29 gezählten, `# pass 634`).

- **2026-11-26, Gate-Runde 1 (blockierend), alle zehn Befunde übernommen.** M1: die
  Ruhe-Maschine (`settleAgentTab`, `settleWindow`, `guardAfter`, `haltSignal`) zieht in
  Stufe 5, weil Stufe 6 `navigate` baut. M2: `framesResultOf` heißt in der Vorlage
  `framesAgentTab`/`framesOf`/`frameErrorFor`. M3: Zustellung ohne `frameId` bei
  `allFrames`, `{frameId: 0}` nur für den Einzelframe — die alte Zeile hätte jeden iframe
  vom Werkzeug abgeschnitten. M4: der `help`-Wächter heißt
  `chromiumAnswerFields_browser_help_shouldStayTheBridgesJob` und steht in Stufe 4, sonst
  liefert der Grep 13 statt 14. M5: die Soll-Listen kommen zur Testzeit aus
  `help_contract.rs` und werden geflacht **und** sortiert verglichen. M6: der
  umgeschriebene Socket-Fall behält den Namensanfang und die zweite Hälfte. M7: die
  Vertragstabelle nennt jetzt das `browser.`-Verbot aus `docs/76` und die drei
  Seam-Anker. M8: Kriterium 5 nennt die Aufrufstelle statt nur des Wortvorkommens. M9: kein
  Fensterwechsel, keine Betreiberfrage mitten in einer Stufe. M10: alle dreizehn
  Verhaltensfälle sind benannt. Dazu die kleineren Punkte: Randtabelle entdoppelt,
  `bridge.html` und der Harness benannt, `protocol.js` als Nur-Lese-Ort gestrichen, die
  beiden Zwölf-Zahlen entfernt, `# cancelled 0` in Kriterium 4, die OPS-Liste des
  Seitenagenten in Stufe 5 benannt.

- **2026-11-27, gebaut und abgenommen.** Review-Runde 1 (zehn Befunde, `Needs a rethink`)
  eingearbeitet: die Ruhe-Maschine zieht in Stufe 5 (sonst hinge `navigate` an ihr),
  `framesAgentTab`/`framesOf`/`frameErrorFor` statt eines erfundenen `framesResultOf`,
  `sendMessage` ohne `frameId` bei `allFrames`, der 14. Feld-Fall hat einen Namen
  (`chromiumAnswerFields_browser_help_shouldStayTheBridgesJob`), die Soll-Listen kommen zur
  Testzeit aus `help_contract.rs` (geflacht und sortiert), die Vertragszeile „kein
  `browser.`" und die drei Seam-Anker stehen fest, alle dreizehn Verhaltensfälle sind
  benannt, und die offene Betreiberfrage (Fensterwechsel) ist ein Non-goal statt einer
  Frage mitten in Stufe 11.
  Gebaut: `chromium/page-agent.js` (2325 Zeilen, Port der DOM-Ops),
  `chromium/bridge.js` (5931 Zeilen mit Naht und dreizehn Handlern), Harness plus vier
  Testdateien. Gemessen: 14 Feldprüfungen, 15 Verhaltensfälle, eine
  `scripting`-Aufrufstelle, `world: "MAIN"` zweimal, `npm test` ⇒ **634 pass**,
  `# fail 0`, `npm run check` Exit 0 (42 Dateien), `parity --check` 7/7,
  `build-test-extension --self-check --source chromium` ⇒ `seams ok`, `browser.`- und
  `chrome.`-Sweep über `chromium/` ohne Ausgabe.

- **2026-11-27, Nachtrag aus dem E2E-Lauf von `docs/75`.** `askPageAgent` wertete die
  Chromium-Meldung „The message port closed before a response was received" als Schweigen,
  weil der Frame über `runtime.sendMessage` antwortet statt `sendResponse`. Folge: jedes
  `read` endete als `not_readable`. Die Reparatur steht in `chromium/bridge.js` und setzt
  `markSilent()` nur, wenn die Injektion **keinen** Frame gezählt hat — sie liest keine
  Ablehnungstexte. Der Fix ist dort dokumentiert (`docs/75`, „Der Befund aus dem Lauf");
  ein Unit-Fall für den Pfad fehlt und steht unter den Lücken.

- **2026-11-27, Unit-Fall für den `markSilent`-Fix.** Die Lücke ist geschlossen, und der
  Eintrag ist aus `## Bekannte Lücken` entfernt. Zwei Fälle in
  `test/chromium-page-agent.test.js` fahren den Pfad:
  `chromiumInjection_shouldNotReadThePortClosingAsSilence` lässt die Injektion einen Frame
  zählen, `tabs.sendMessage` mit Chromiums Satz „The message port closed before a response
  was received" scheitern und die Antwort über `runtime.sendMessage` kommen — `read`
  antwortet mit Text, `settled: true` und `url` statt `not_readable`.
  `chromiumInjection_shouldReadAnUncountedInjectionAsSilence` ist die Gegenprobe: dieselbe
  Seite, derselbe Satz, nur die gezählte Frame-Zahl ist null — `read` endet als
  `not_readable`, und der Fall hält fest, dass der Wächter an der Zahl der Injektion hängt
  und nicht am Ablehnungstext. Nachgemessen: der Fix-Fall ist **rot** gegen die Vorfassung
  ohne den Fix (`not ok`, Antwort `not_readable`) und grün mit ihm; die Gegenprobe hält in
  beiden Fassungen, weil sie die Grenze pinnt und nicht die Reparatur. Der Helfer kann dafür
  zwei Dinge, die er vorher nicht konnte: `port.closesEarly` legt den Ablehnungstext auf die
  Leitung (die Antwort läuft weiter über den Rückweg), `injection.reportsNoFrame` meldet eine
  `files`-Injektion ohne gezählten Frame; beide sind standardmäßig aus, damit die älteren
  Fälle ihren Browser behalten. `AbortController` steht jetzt im VM-Sandkasten: der
  `not_readable`-Pfad liest den Content-Type hinter einem Abort, und ohne die Klasse endete
  die Gegenprobe als `read_failed` statt als `not_readable`.
  Gemessen: `npm test` ⇒ `# pass 638`, `# fail 0`, `# cancelled 0`; Kriterium 1 ⇒ `14` und
  `17` (die zwei neuen Fälle beginnen mit `chromiumInjection_`); `npm run check` ⇒ Exit 0.
