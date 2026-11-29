---
description: Nach einer Übernahme (Close-Code 4409) verbindet sich der ersetzte Client nicht wieder — der Gewinner behält die Verbindung, statt dass beide im Sekundentakt um sie kämpfen.
status: proposed
---

# Die übernommene Verbindung kämpft nicht zurück

## Anlass

Die Bridge lässt genau eine Erweiterung zu. Kommt eine zweite mit gültigem Token, wird
`state.current` **sofort** auf die neue gesetzt und die alte mit **4409 `REPLACED`**
geschlossen (`bridge-rs/src/hub.rs:443` (setzen) und `:452` (schließen)). Die neue Verbindung ist damit aktiv, nicht
wartend — an der Bridge ist nichts zu ändern.

Das Problem sitzt im Client. Beide Fassungen verbinden sich nach dem Close automatisch neu:

| Datei | Verhalten heute |
|---|---|
| `extension/bridge.js`, `onSocketClosed` (`:5591`; der Listener `:794` reicht keinen Code weiter) | bekommt **keinen** Close-Code, ruft unbedingt `reconnectWhenEnabled(attempt + 1)` |
| `chromium/bridge.js`, `onSocketClosed` (`:5797`; der Listener `:5577` reicht `event?.code` weiter) | bekommt den Code, **loggt** 4409 („Verbindung wurde von einem anderen Client übernommen") und ruft `reconnectWhenEnabled` trotzdem |

Folge: der Ersetzte kommt nach etwa einer Sekunde zurück, ersetzt seinerseits den anderen,
der nach einer Sekunde zurückkommt — ein Wechselspiel, in dem **keiner** eine Verbindung
behält.

**Gemessen am 2026-11-28**, mit laufendem Dienst: Firefox war verbunden, dann verband sich
Chromium. Firefox verlor die Verbindung, meldete sich neu, und danach wechselte der
`extension connected`-Eintrag der Bridge im Sekundentakt. In diesem Fenster ist jeder
Werkzeugaufruf ein Glücksspiel.

## Ziel

1. **Der Gewinner behält die Verbindung.** Ein Client, der 4409 bekommt, verbindet sich
   nicht neu — weder sofort noch nach einer Frist.
2. **Der Verlierer sagt es.** Konsole und Optionsseite benennen die Übernahme, damit der
   Betreiber weiß, warum seine Erweiterung still ist.
3. **Ein Wechsel zurück bleibt möglich, aber nur von Hand:** über das Symbol in der
   Symbolleiste, wie heute (aus und wieder an). Das verbindet, wirft dabei den aktiven
   Client raus, und das ist in Ordnung. Einen Timer gibt es nicht, und keinen neuen Knopf.
4. **Ein gewöhnlicher Netzabbruch bleibt, was er ist:** Backoff und Wiederverbinden, wie
   bisher. Nur 4409 ist die Ausnahme.
5. **Beide Clients gleich.** Firefox bekommt dafür den Close-Code überhaupt erst zu sehen;
   Chromium hat ihn schon und muss ihn auswerten.

## Der Vertrag

| Feld | Regel |
|---|---|
| Ort | `extension/bridge.js` (Close-Handler, `reconnectWhenEnabled`, Optionsseite), `chromium/bridge.js` (dieselben Stellen), `extension/options.html`/`options.js` und `chromium/options.*` für die Anzeige |
| Signal | `PROTOCOL.CLOSE.REPLACED` (4409), in beiden `protocol.js` vorhanden |
| Verhalten bei 4409 | kein `scheduleReconnect`, kein `connect`; die Verbindung bleibt geschlossen, bis der Betreiber handelt |
| Anzeige | eine Zeile auf der Optionsseite, **englisch** (`CONTRIBUTING.md`, `## Language`): „Taken over by another client — switch the icon off and on to come back" |
| Rückweg | der bestehende Toolbar-Schalter (`bridgeEnabled`, `docs/44`): aus und wieder an löst **einen** Verbindungsversuch aus; die Verbindung ersetzt die aktive (4409 für den anderen) |
| Kein neuer Knopf | die Optionsseite bekommt keinen eigenen Verbinden-Knopf; das Symbol ist der Weg, den der Betreiber schon kennt |
| Konsole | eine Zeile, ohne Token, **deutsch** (`CONTRIBUTING.md`, `## Language`: Logzeilen bleiben deutsch): `bc: Übernommen (4409) — kein Wiederverbinden` |
| Zustand | `reportConnection(false)` bleibt; ein neues Feld im `bc:connection`-Ereignis trägt `replaced: true`, damit die Seite es anzeigen kann |
| Andere Codes | unverändert: Netzabbruch, 1006, 1002, 4401, 4408 ⇒ Backoff wie bisher |
| Gegenprobe | 4409 darf den Wiederverbindungszähler **nicht** zurücksetzen; ein späteres Neuladen startet wieder bei 1 |
| Bridge | **unverändert.** `hub.rs` setzt die neue Verbindung schon vor dem Close auf `current` |

## Amendments to previous spec docs

| Dokument | Stelle | Was dort steht | Was dort danach steht |
|---|---|---|---|
| `docs/01-skelett-verbindung-und-status.md` | Zeile 116 | „Wiederaufbau in der Extension: **nach jedem Close** Exponentialbackoff" | „nach jedem Close **außer 4409**" — die übernommene Verbindung bleibt still |
| `docs/01-skelett-verbindung-und-status.md` | Close-Code-Tabelle | 4409 „durch eine neuere Verbindung ersetzt (die neue gewinnt)" | unverändert; der Satz bekommt den Zusatz „der Ersetzte verbindet sich nicht neu" |
| `docs/72-chromium-erweiterung.md` | Zeilen 267 f. | „Zwei Clients, eine Bridge: … beide antworten mit Backoff, nicht mit einer Schleife" | „nur der Gewinner verbindet; wer 4409 bekommt, bleibt still (`docs/78`)" |
| `docs/44-schalter.md` | Symboltabelle, Zeile 27 | „`on`, Bridge nicht erreichbar → gelber Blitz … keiner, **Backoff im Tab**" | dieselbe Zeile, mit dem Zusatz: der gelbe Blitz steht auch nach einer Übernahme (4409), und dort gibt es **keinen Backoff** — der Tab bleibt still. Ein vierter Zustand ist nicht spezifiziert (`docs/78`, Bekannte Lücken) |
| `docs/76-chromium-socket.md` | `## Testing` (4409-Fall), Kriterium 2, `# pass` 593/603, Beweisliste der Stufe 3 | Stand vor `docs/78`; der 4409-Fall heißt dort noch `…shouldBackOffInsteadOfLoopingAfterA4409` | ein datierter Satz: der Fall heißt jetzt `…shouldNotReconnectAfterTheBridgeReplacedIt`, `chromiumSocket_` zählt 5, `chromiumOptions_` 2, `# pass` **647** (heute 638 plus die neun Fälle aus `docs/78`) |

## Non-goals

- **Keine mehreren Verbindungen.** Roadmap-Zeile 34 hat der Betreiber am 2026-11-28
  gestrichen („zu viel Komplexität bei zu wenig Nutzen").
- **Keine Wahl im Menü**, welche Erweiterung bedient wird — die letzte gewinnt.
- **Keine Änderung an `hub.rs`** oder am Protokoll.
- **Kein Timer, kein automatisches Zurückholen.** Der Verlierer bleibt still, bis der
  Betreiber das Symbol aus und wieder an schaltet oder die Seite neu lädt.
- **Kein neuer Knopf auf der Optionsseite.** Das Symbol in der Symbolleiste ist der Weg.
- **Keine Änderung an `browser_status`.** Das Feld `extension` bleibt, wie es ist.

## Touch boundary

| Erlaubt | Nicht erlaubt |
|---|---|
| `extension/bridge.js` (Close-Handler, `reconnectWhenEnabled`, `reportConnection`, neue Logzeile), `extension/options.html`, `extension/options.js` | `bridge-rs/**`, `extension/page-agent.js`, `extension/background.js` |
| `chromium/bridge.js` (dieselben Stellen), `chromium/options.html`, `chromium/options.js` | `chromium/page-agent.js`, `chromium/manifest.json` |
| `test/extension.test.js`, `test/chromium-socket.test.js`, `test/chromium-options.test.js` (der Stub dort braucht `runtime.onMessage`, sonst wirft `BC_API.listen`) | `test/e2e/**`, `scripts/parity/**`, `bridge-rs/**` |
| `docs/01-skelett-verbindung-und-status.md` (Close-Code-Satz, Backoff-Zeile), `docs/72-chromium-erweiterung.md` (Backoff-Bullet), `docs/44-schalter.md` (Symboltabelle), `docs/ROADMAP.md` (Zeile 34, bereits gestrichen), `CHANGELOG.md`, `docs/76-chromium-socket.md` (Testing-Zeile, Kriterium 2, `# pass`) | `docs/README.md`, `PROJECT-STATE.md` (Orchestrator) |

## Testing

| Datei | Fall | Was er beweist |
|---|---|---|
| `test/extension.test.js` | `bridge_with4409_shouldNotScheduleAReconnect` **neu** | nach einem Close mit 4409 wird kein Timer gesetzt, kein `connect` gerufen, und die Konsole nennt die Übernahme (ohne Token) |
| `test/extension.test.js` | `bridge_withACloseWithoutACode_shouldStillScheduleAReconnect` **neu** | die Gegenprobe: ein Netzabbruch reconnected weiter |
| `test/extension.test.js` | `bridge_onReplaced_shouldTellTheOptionsPage` **neu** | `bc:connection` trägt `replaced: true`, und die Seite zeigt es |
| `test/chromium-socket.test.js` | `chromiumSocket_shouldNotReconnectAfterTheBridgeReplacedIt` **neu** | derselbe Fall für den Chromium-Client (der Code kommt dort schon an) |
| `test/chromium-socket.test.js` | `chromiumSocket_shouldReconnectAfterANetworkClose` **neu** | Gegenprobe: 1006 ⇒ Backoff |
| `test/extension.test.js` | `options_forAReplacement_shouldNameTheToolbarAsTheWayBack` **neu** | die Optionsseite hört auf `bc:connection`, zeigt die Zeile nur bei `replaced: true` und nennt das Symbol als Rückweg (Quelltext-Beleg: die Firefox-Optionsseite hat keinen DOM-Harness, `docs/36`) |
| `test/chromium-options.test.js` | `chromiumOptions_onAReplacement_shouldShowTheLineAndHideItAgain` **neu** | `{replaced: true}` ⇒ Zeile sichtbar, danach `{connected: true}` ⇒ Zeile weg |
| `test/extension.test.js` | `bridge_afterAReplacement_shouldConnectOnlyWhenTheSwitchTurnsOnAgain` **neu** | nach 4409 verbindet erst das Aus-und-wieder-An des Toolbar-Schalters; dieser Versuch ersetzt die aktive Verbindung |
| `test/chromium-socket.test.js` | `chromiumSocket_shouldConnectOnTheSwitchAfterAReplacement` **neu** | derselbe Weg für Chromium |

## Acceptance criteria

1. **Der Fall existiert und ist grün:**
   `npm test 2>&1 | grep -cE '^ok [0-9]+ - bridge_with4409_shouldNotScheduleAReconnect'` ⇒ `1`.
2. **Die Gegenproben auch** — je eine pro Client, sonst kann Chromium jeden Close stilllegen:
   `npm test 2>&1 | grep -cE '^ok [0-9]+ - .*(shouldStillScheduleAReconnect|shouldReconnectAfterANetworkClose)'`
   ⇒ `2`.
3. **Beide Clients kennen den Code** — für Firefox heute `0` (rot), für Chromium `1`
   (Wächter, die Konstante steht in `:5812`):
   `grep -cE 'code === PROTOCOL\.CLOSE\.REPLACED' extension/bridge.js` ⇒ `1` (nicht bloss das Wort
   im Kommentar), dasselbe für `chromium/bridge.js`.
4. **Die Anzeige ist da, ein Knopf nicht:**
   `npm test 2>&1 | grep -cE '^ok [0-9]+ - (options_forAReplacement|chromiumOptions_onAReplacement)'`
   ⇒ `2` (beide Fälle sind heute `0`), und
   `grep -c '<button' extension/options.html` ⇒ `1` (nur der Speichern-Knopf; heute gemessen `1`)
   — die Optionsseite bekommt keinen zweiten Knopf.
5. **Nach einer Übernahme dialt niemand mehr von selbst, nach dem Schalter genau einmal:**
   `npm test 2>&1 | grep -cE '^ok [0-9]+ - .*(ConnectOnlyWhenTheSwitchTurnsOnAgain|OnTheSwitchAfterAReplacement)'`
   ⇒ `2` (heute `0`). Dass der Versuch die aktive Verbindung **ersetzt**, zeigt dieser Fall
   nicht — das ist `hub_withSecondValidConnection_shouldReplaceOnlyThePreviousOneWith4409`
   (`bridge-rs/tests/hub.rs:792`), und dass der Schalter den Tab neu baut,
   `chromiumWorker_shouldSayGoodbyeBeforeTheTabGoesAway`.
6. **Die Bridge ist unberührt** (gegen die Basis, nicht gegen den Index):
   `git diff --name-only 251d917 -- bridge-rs/` ⇒ keine Ausgabe, und
   `bash scripts/parity.sh --impl rust --check` ⇒ `7/7 wie erwartet`.
7. **Sammellauf grün:** `npm test` ⇒ `# fail 0`, `# cancelled 0`; `npm run check` ⇒ Exit 0.

## Dev plan

**Zeilenanker am Baum gelesen (2026-11-28).**
`onSocketClosed` steht in `extension/bridge.js` bei `:5591`, nicht bei `:774`.

| Was | Firefox | Chromium |
|---|---|---|
| Close-Listener | `extension/bridge.js:794` — gibt den Code **nicht** weiter | `chromium/bridge.js:5577` — gibt `event?.code` schon weiter |
| `onSocketClosed` | `extension/bridge.js:5591` | `chromium/bridge.js:5797` |
| `reportConnection` | `extension/bridge.js:5656` | `chromium/bridge.js:5863` |
| Logzeile | fehlt | `REPLACED_CLOSE_LOG_LINE` (`:120`), benutzt in `:5812` |
| Optionsseite | `extension/options.html` (die Zeile `#status`, Skript am Ende), `extension/options.js` | `chromium/options.html`, `chromium/options.js` |

1. **Firefox: der Code kommt an, 4409 verbindet nicht neu, der Bericht trägt den Marker.**
   `extension/bridge.js`:
   - neben `RECONNECT_LOG_PREFIX` (`:587`) `REPLACED_LOG_LINE = "bc: Übernommen (4409) — kein Wiederverbinden"`;
   - neben `let leaving` (`:608`) `let replaced = false;`;
   - `openSocket` (`:794`): `nextSocket.addEventListener("close", (event) => onSocketClosed(nextSocket, event?.code));` — das ist die **Signaturänderung**: `onSocketClosed(closedSocket)` wird zu `onSocketClosed(closedSocket, code)`, und nur dieser eine Aufrufer ändert sich mit;
   - `onSocketClosed` (`:5591`), Reihenfolge im Rumpf fest: **zuerst** der bestehende Zweig `if (closedSocket !== socket) return;` — er bleibt wörtlich und wird tragender, denn der Code eines Sockets, der nicht mehr `socket` ist, sagt nichts über die laufende Verbindung; ein 4409 eines ersetzten Sockets darf den Marker nicht setzen. Dann `socket = null; connectedAt = null;` wie heute. Dann der neue Zweig `if (code === PROTOCOL.CLOSE.REPLACED) { replaced = true; reportConnection(false); console.warn(REPLACED_LOG_LINE); return; }` — **vor** `if (leaving) return;` und vor `reconnectWhenEnabled`, das für 4409 damit gar nicht erst gelesen wird. Danach die heutigen drei Zeilen unverändert, also genau ein Bericht pro Close;
    - beim Öffnen eines Sockets wird `replaced = false` gesetzt — defensiv für künftige Dial-Pfade, denn heute bewaffnet nach 4409 kein Timer einen neuen Versuch;
   - `reportConnection` (`:5656`) schickt `{ type: CONNECTION_MESSAGE, connected, ...(replaced ? { replaced: true } : {}) }`: das Feld **nur**, wenn es wahr ist, damit jedes andere Close dieselbe Nachricht schickt wie heute — die `deepStrictEqual`-Fälle in `test/extension.test.js` bleiben zeichengleich grün;
   - `reconnectAttempt` fasst der 4409-Zweig **nicht** an (Gegenprobe der Spec).

   Nur `=== PROTOCOL.CLOSE.REPLACED` hält den Timer an; ein fehlender Code (`undefined`) zählt als gewöhnlicher Abbruch.
   Testharness: `FakeWebSocket.fail()` (`test/extension.test.js:319`) bekommt einen Bruder `closeWith(code)`; `fail()` ruft `this.closeWith(1006)`, alle Aufrufstellen bleiben.
   Fälle: `bridge_with4409_shouldNotScheduleAReconnect`, `bridge_withACloseWithoutACode_shouldStillScheduleAReconnect`, `bridge_onReplaced_shouldTellTheOptionsPage` (Marker vorhanden — und bei einem Close **ohne** Code ist die Nachricht zeichengleich `{type, connected:false}`), dazu `bridge_afterAReplacement_shouldConnectOnlyWhenTheSwitchTurnsOnAgain` (nach 4409 ist kein Reconnect-Delay je bewaffnet worden, weder in `clock.pendingDelays()` noch in `clock.armedDelays`; die zweite Hälfte lädt eine Seite im selben Speicher neu, wie es der Schalter mit einem neuen Tab tut, und sieht dort genau einen Dial).
   Proof: `npm test 2>&1 | grep -cE '^ok [0-9]+ - bridge_(with4409|withACloseWithoutACode|onReplaced|afterAReplacement)'` ⇒ `4`.
   **Rot-Beweis:** die Fälle **zuerst** schreiben und vor der Änderung laufen lassen. `node --test` allein taugt dafür nicht — es zählt die Dateizeile als bestandenen Fall und endet mit `0` (gemessen am 2026-11-28). Der Beleg ist der Name, und zwar in beiden Richtungen:
   `node --test --test-name-pattern='bridge_with4409' test/extension.test.js 2>&1 | grep -cE '^not ok [0-9]+ - bridge_with4409'` ⇒ `1` vor der Änderung (der Fall ist da und rot), danach `0`; und `… | grep -cE '^ok [0-9]+ - bridge_with4409'` ⇒ `0` vorher, `1` danach. `0 ok` allein unterscheidet nämlich nicht „noch nicht geschrieben" von „geschrieben und rot". Dasselbe für `bridge_onReplaced` und `bridge_afterAReplacement`. Der Gegenfall ist die Bremse gegen den naiven Übergriff: wer **jeden** Close mit `return` beendet, hält Fall 1 grün und macht `…shouldStillScheduleAReconnect` rot.

2. **Firefox-Optionsseite nennt die Übernahme und den Rückweg.**
   `extension/options.html`: nach dem einleitenden `<p class="hint">` und vor `<form id="settings-form">` ein `<p id="replaced" class="hint" role="status" hidden></p>` — kein `id="connect…"`, kein Knopf (Kriterium 4).
   `extension/options.js`: im IIFE eine Funktion `showReplacement(message)` und ein `browser.runtime.onMessage.addListener` beim Laden. Regel: die Zeile steht genau dann, wenn `message.type === "bc:connection" && message.connected === false && message.replaced === true`; jeder andere Bericht (`connected: true`, oder `connected: false` ohne `replaced`) versteckt sie wieder. Damit löscht der Rückweg sie, sobald der vom Schalter neu gebaute Tab sich verbindet; `extension/background.js` bleibt unberührt, weil `browser.runtime.sendMessage` den Bericht an **alle** Erweiterungsseiten schickt und die Optionsseite selbst mithört.
   Fall: `options_forAReplacement_shouldNameTheToolbarAsTheWayBack` — liest `OPTIONS_SOURCE` (`test/extension.test.js:44`) und pinnt Listener, Regel und den Satz, der das Symbol nennt. Das ist ein **Quelltext**-Beleg, kein DOM-Fall: die Firefox-Optionsseite hat keinen Harness (`docs/36`, `## Bekannte Lücken`), und Kriterium 4 bleibt grün, wenn die Zeile toter Code ist — der Unterschied steht unter „What could go wrong".
   Proof: `npm test 2>&1 | grep -cE '^ok [0-9]+ - options_forAReplacement'` ⇒ `1`.

3. **Chromium: derselbe Zweig, derselbe Marker.**
   `chromium/bridge.js`: `REPLACED_CLOSE_LOG_LINE` (`:120`) bekommt den Text `bc: Übernommen (4409) — kein Wiederverbinden`; `let replaced = false;` neben `let leaving` (`:135`); in `onSocketClosed` (`:5797`) setzt der 4409-Zweig `replaced = true` **vor** `reportConnection(false)` (`:5806`) — sonst geht der Bericht ohne Marker raus — und ersetzt danach die zwei Zeilen in `:5812–5813` (`console.warn` plus unbedingter `reconnectWhenEnabled`); gleiche Reihenfolge wie in Stufe 1, Fremd-Socket-Zweig zuerst und wörtlich. Die Assertion in `test/chromium-socket.test.js:413` heißt heute `includes("übernommen")` klein; die neue Zeile beginnt mit `Übernommen` — der umgeschriebene Fall zieht sie mit; `reportConnection` (`:5863`) wie oben. Der Close-Listener (`:5577`) bleibt unverändert: Chromium hat den Code schon.
   `test/chromium-socket.test.js`: `chromiumSocket_shouldBackOffInsteadOfLoopingAfterA4409` (`:391`) wird **umgeschrieben**, weil er heute das Gegenteil pinnt (eine Wiederholung auf dem Timer) — neuer Name `chromiumSocket_shouldNotReconnectAfterTheBridgeReplacedIt`, neue Erwartung `pendingDelays() === []`, `instances.length === 1`, Konsolenzeile nennt 4409. Dazu `chromiumSocket_shouldReconnectAfterANetworkClose` (`socket.drop(1006)` ⇒ `[PROTOCOL.RECONNECT_BASE_MS]`) und `chromiumSocket_shouldConnectOnTheSwitchAfterAReplacement` (nach 4409 kein Dial; ein `bc:leave` durch den registrierten `runtime.onMessage`-Listener antwortet `{left:true, saidGoodbye:false}`; eine neu geladene Seite dialt genau einmal).
   Proof: `npm test 2>&1 | grep -cE '^ok [0-9]+ - chromiumSocket_(shouldNotReconnect|shouldReconnectAfterANetworkClose|shouldConnectOnTheSwitch)'` ⇒ `3`; `grep -c 'CLOSE.REPLACED' chromium/bridge.js` ⇒ mindestens `1`.
   **Rot-Beweis, beide Richtungen:**
   `node --test --test-name-pattern='chromiumSocket_shouldNotReconnectAfterTheBridgeReplacedIt' test/chromium-socket.test.js 2>&1 | grep -cE '^not ok [0-9]+ - chromiumSocket_shouldNotReconnectAfterTheBridgeReplacedIt'`
   ⇒ `1` vor der Änderung, `0` danach; dieselbe Zeile mit `^ok` ⇒ `0` vorher, `1` danach.
   **Grenze des Falls** — die Lehre aus `docs/76`, `## Review`, Runde 1 („4409-Fall überversprochen"): ein Realm zeigt nicht, dass der Versuch die aktive Verbindung **ersetzt**. Das ist `hub.rs` (`:430–455`) und steht als `hub_withSecondValidConnection_shouldReplaceOnlyThePreviousOneWith4409` (`bridge-rs/tests/hub.rs:792`); dass der Schalter den Tab neu baut, ist `chromiumWorker_shouldSayGoodbyeBeforeTheTabGoesAway`. Zitiert, nicht neu bewiesen.

4. **Chromium-Optionsseite: dieselbe Anzeige.**
   `chromium/options.html`: dasselbe `<p id="replaced" …>` an derselben Stelle; `chromium/options.js`: `API.listen("runtime.onMessage", …)` plus `document.getElementById("replaced")`, dieselbe Regel wie in Stufe 2.
   Fall in `test/chromium-options.test.js`: `createChrome` (`:67`) braucht `runtime.onMessage` (der `addListener` merkt sich den Listener), sonst wirft `BC_API.listen` (`chromium/api.js:181–195`) und der bestehende Fall `chromiumOptions_shouldDefaultTheThreePageSwitchesToOff` wird rot; `startOptionsPage` (`:103`; die Rückgabe in `:127`) gibt `{calls, consoleLines, page, store}` heraus; der Stub muss den `onMessage`-Listener erst merken und über `page.listenerFor('runtime.onMessage')` herausgeben — heute landet er in keiner Map, die `page.listenerFor` kennt. Neuer Fall `chromiumOptions_onAReplacement_shouldShowTheLineAndHideItAgain`: `{type:"bc:connection", connected:false, replaced:true}` ⇒ Zeile steht (`hidden === false`), danach `{type:"bc:connection", connected:true}` ⇒ Zeile weg. Das ist der Rückweg als Regel, nicht als Zitat.
   Proof: `npm test 2>&1 | grep -cE '^ok [0-9]+ - chromiumOptions_(onAReplacement|shouldDefaultTheThreePageSwitchesToOff)'` ⇒ `2`.
   **Voraussetzung, erfüllt:** `test/chromium-options.test.js` steht in der Touch boundary. Der Stub in `createChrome` braucht `runtime.onMessage` — ohne ihn wirft `BC_API.listen` (`chromium/api.js:181–195`), und der bestehende Fall `chromiumOptions_shouldDefaultTheThreePageSwitchesToOff` wird rot.

5. **Abschluss.** `CHANGELOG.md` eine Zeile unter `[Unreleased]`; dann die Abnahme: `npm test; echo $?` ⇒ `0` mit `# fail 0` und `# cancelled 0`, `npm run check; echo $?` ⇒ `0`.
   Danach Orchestrator-Arbeit (`CONTRIBUTING.md`, Schritt 7): `docs/01` (Backoff-Zeile), `docs/72` (Backoff-Bullet), `docs/44` (Symboltabelle), `docs/76` (Testing-Zeile, Kriterium 2, `# pass`), das Entfernen des `## Amendments`-Abschnitts (`docs/README`, „nach der Umsetzung"), `status: active`, `## Review`, `## Log` und die Statusspalte in `docs/README.md`. Der Umsetzer committet nicht.

### What could go wrong

- **Der Code kommt in Firefox nicht als 4409 an** (ein Proxy, ein Browser, der selbst schließt): dann reconnectet der Client wie bisher, und die Konsolenzeile fehlt. Das ist der fail-open-Pfad und gewollt — ein Code, den niemand gesehen hat, ist kein Grund stillzubleiben. Schiedsrichter ist die Bridge-Logzeile, nicht die Vermutung.
- **Ein fehlender Code darf nie „nicht neu verbinden" heißen.** Nur die Gleichheit mit `4409` hält den Timer an; `undefined`, `1006`, `1002`, `4401`, `4408` bleiben Backoff (`docs/01`, Close-Codes und Backoff).
- **Der Fremd-Socket-Zweig ist jetzt zweifach tragend** (kein Timer, kein Marker). Dass ein 4409 eines bereits ersetzten Sockets keinen Marker setzt, ist durch die Reihenfolge im Rumpf gebaut und **nicht** durch einen Fall belegt: kein Fixture dieses Harness hält zwei Sockets gleichzeitig am Leben. Bewusst hingenommen, benannt statt versteckt.
- **Der Discard-Reload weckt den Verlierer.** Verwirft der Browser den Brücken-Tab, laden
  `extension/background.js:512–518` und `chromium/background.js:511–514` ihn neu; der
  frische Seitenaufbau dialt, und der stille Verlierer holt sich die Verbindung zurück. Kein
  Timer von uns — aber die Zusage aus Ziel 1 gilt nur, solange der Tab lebt.
- **Die Firefox-Zeile ist quelltext-belegt, nicht DOM-geprüft** (2026-11-28): ein Fehler in
  der Regel bliebe grün, solange die Zeichenfolge im Quelltext steht. Ein `document`-Stub
  wie in `test/chromium-options.test.js:40` wäre möglich — der billigere Weg, hier aber
  nicht gebaut.
- **Der Marker ist nicht dauerhaft.** Die Optionsseite muss offen sein, wenn der Bericht kommt; wer sie erst nach der Übernahme öffnet, liest nichts. `replaced` zu speichern hieße `extension/background.js` und `chromium/background.js` zu ändern — in dieser Spec nicht erlaubt.
- **Zwei Sprachen, zwei Regeln, kein Widerspruch:** die Konsolenzeile bleibt deutsch, die Optionsseite spricht englisch — beides nach `CONTRIBUTING.md`, `## Language`. Wer eine der beiden auf die andere Sprache zieht, verletzt die Regel.
- **`docs/76` wird durch Stufe 3 stellenweise falsch:** seine `## Testing`-Zeile zu `chromiumSocket_shouldBackOffInsteadOfLoopingAfterA4409`, sein Kriterium 2 (`^ok .* chromiumSocket_` ⇒ `3`) und der eingefrorene `# pass 603` zählen danach anders. Nachziehen ist Orchestrator-Arbeit (Touch boundary), nicht Umsetzer-Arbeit.
- **Kriterium 3 ist für Chromium heute schon grün:** `grep -c 'CLOSE.REPLACED' chromium/bridge.js` findet die Konstante bereits (`:5812`). Der Beleg für Chromium ist Kriterium 5, nicht Kriterium 3.
- **Die Namen sind Zähler.** `grep -cE '^ok [0-9]+ - <Name>'` ist Pflicht (`CONTRIBUTING.md`, „A proof needs a case name"), also dürfen `shouldStillScheduleAReconnect`, `ConnectOnlyWhenTheSwitchTurnsOnAgain` und `OnTheSwitchAfterAReplacement` **je genau einmal** vergeben werden; ein zweiter Fall mit einem dieser Namensreste macht Kriterium 2 oder 5 rot, obwohl der Code stimmt.

### Ordering and dependencies

Stufe 1 vor 2: ohne das Feld im `bc:connection`-Bericht gibt es nichts anzuzeigen. Stufe 3 hängt an keiner der beiden — eigener Client, eigene Datei, eigene Fälle — und folgt, weil sie dieselbe Regel im zweiten Client belegt. Stufe 4 setzt 3 voraus (sie zeigt den Marker, den 3 schickt) und zusätzlich die Freigabe aus ihrer Voraussetzung. Keine Stufe greift in `bridge-rs/**` oder in `extension/background.js`/`chromium/background.js`; die Bridge macht schon das Richtige (`hub.rs:430–455`).

### What the next increment inherits

- **Dauerhafter Zustand.** Wer die Optionsseite erst später öffnet, soll die Übernahme auch dann lesen. Dafür muss der Koordinator (`background.js`, `chromium/background.js`) `replaced` merken und auf Anfrage beantworten — eigene Spec, eigener Platz in der Touch boundary.
- **Ein eigenes Symbol für „übernommen".** Nach dieser Spec zeigt die Symbolleiste `ICON_OFFLINE` (`docs/44`, drei Icons); ein vierter Zustand ist nicht spezifiziert.
- **`bc:state?` sagt weiter nur `connected`.** Ein aufwachender Koordinator erfährt die Ursache nicht; ein Feld dort wäre additiv, berührt aber den Kanal, den `docs/44` beschreibt.
- **`browser_status` bleibt stumm.** Das Feld `extension` der Antwort ist eingefroren (`docs/44`, Risiken 3) — der Agent sieht „keine Erweiterung", nicht „übernommen".
- **Die Messung im Betrieb fehlt weiter:** zwei echte Clients sind Betreiberarbeit (`## Bekannte Lücken`).
- **Parität ist Handarbeit.** `scripts/parity.sh` vergleicht Werkzeugnamen und Draht-Methoden; dass `extension/` und `chromium/` dieses Verhalten gleich tragen, sichern nur die Fälle aus den Stufen 1–4.

## Bekannte Lücken (2026-11-28)

- **Der Betreiber muss den Rückweg kennen.** Nach einer Übernahme bleibt die Erweiterung
  still, bis er das Symbol aus und wieder an schaltet oder die Seite neu lädt. Steht auf
  der Optionsseite, nicht im Handbuch.
- **Zwei Fenster, ein Profil:** lädt der Betreiber die Erweiterung in beiden, gewinnt die
  zuletzt geladene. Das ist gewollt und nicht abzufangen.
- **Keine Messung im laufenden Betrieb.** Der Anlass ist ein Live-Vorfall vom 2026-11-28;
  der Nachweis nach dem Bau braucht zwei echte Clients — das ist Betreiberarbeit.

## Open questions

**Keine.** Betreiberentscheidungen vom 2026-11-28: der Verlierer verbindet sich **nicht**
automatisch neu, auch nicht nach einer Frist — kein Timer. Zurück kommt er über das
Symbol in der Symbolleiste (aus und wieder an), wie heute; dieser Versuch wirft den aktiven
Client raus, und das ist gewollt. Einen neuen Knopf gibt es nicht.

## Review

| Runde | Datum | Urteil | Kernpunkte |
|---|---|---|---|
| 1 | 2026-11-28 | `nicht bestanden` | die drei Rot-Beweise endeten mit Exit 0 (`node --test` zählt die Dateizeile als Fall); `docs/01:116` blieb falsch stehen, ohne Amendments-Abschnitt; die Konsolenzeile stand englisch im Vertrag und deutsch im Plan; Stufe 4 erklärte eine Voraussetzung für fehlend, die inzwischen freigegeben war; dazu neun kleinere Befunde |
| 2 | 2026-11-28 | `nicht bestanden` | `docs/72:267` behauptete weiter „beide antworten mit Backoff" und fehlte in den Amendments; der Widerspruchs-Bullet behauptete einen Widerspruch, den der Vertrag nicht mehr hatte; die `docs/01`-Zeile hatte keine Landestufe; Stufe 3 nannte die Einbaustelle falsch (`:5806` vor `reportConnection`); dazu neun kleinere |
| 3 | 2026-11-28 | im Review | Runde-2-Befunde eingearbeitet, siehe Log |

## Log

- **2026-11-28, angelegt.** Befund aus dem Live-Test: Firefox und Chromium verdrängten sich
  gegenseitig im Sekundentakt, weil beide nach 4409 automatisch zurückkommen. Die Bridge
  macht das Richtige (neue Verbindung aktiv, alte mit 4409 zu); die Clients nicht. Roadmap-
  Zeile 34 („Mehrere Verbindungen") hat der Betreiber im selben Zug gestrichen.

- **2026-11-28, Entscheidungen eingearbeitet.** Der Verlierer verbindet sich nicht automatisch
  neu, auch nicht nach einer Frist (kein Timer). Der Rückweg ist ein Knopf auf der
  Optionsseite. **Korrektur im selben Zug: keinen Knopf.** Der Betreiber hat entschieden,
  dass der Weg zurück das bestehende Symbol in der Symbolleiste ist (aus und wieder an) —
  wie heute. Die Optionsseite nennt diesen Weg in einer Zeile, die Testfälle pinnen das
  Aus-und-wieder-An.

- **2026-11-28, zweite Entscheidung eingearbeitet.** Kein Knopf auf der Optionsseite: der
  Rückweg ist das bestehende Symbol in der Symbolleiste (aus und wieder an), genau wie
  heute. Die Optionsseite nennt diesen Weg in einer Zeile; drei Testfälle pinnen stattdessen
  das Aus-und-wieder-An.

- **2026-11-28, Dev plan vom Architekten.** Sechs Stufen, Zeilenanker am Baum gelesen. Drei
  Befunde am Spec-Text, alle eingearbeitet: die Zeilennummern im Anlass waren veraltet
  (`onSocketClosed` steht bei `:5591`/`:5797`, die Listener bei `:794`/`:5577`); die
  Optionsseite spricht **englisch** (`CONTRIBUTING.md`, `## Language`), nicht deutsch wie im
  Vertrag zuerst notiert; und `test/chromium-options.test.js` liegt außerhalb der Boundary,
  wird für Stufe 4 aber gebraucht (der Stub dort hat kein `runtime.onMessage`) — die Datei
  ist jetzt freigegeben. Dazu: `docs/76` wird durch Stufe 3 stellenweise falsch (Testing-Zeile,
  Kriterium 2, `# pass 603`) und ist als Nachziehen in der Boundary vermerkt.

- **2026-11-28, Runde 1 eingearbeitet.** Die drei Rot-Beweise sind auf Namens-Greps umgestellt
  (`node --test … | grep -cE '^ok [0-9]+ - <name>'` ⇒ 0 vorher, 1 danach) — `node --test`
  allein endet mit 0, weil es die Dateizeile als bestandenen Fall zählt. Die Konsolenzeile
  steht jetzt deutsch im Vertrag (`CONTRIBUTING.md`, `## Language`), der veraltete
  Widerspruchs-Bullet ist zusammengestrichen. Stufe 4 sagt nicht mehr, die Datei fehle in
  der Boundary. `replaced` wird beim Öffnen eines Sockets zurückgesetzt. Der Discard-Reload
  (`background.js` lädt den Brücken-Tab neu) steht als Lücke. Kriterien 3 bis 5 sind
  geschärft: die Anzeige zählt über Fallnamen, Kriterium 5 heißt, was es misst, und Kriterium
  3 nennt Firefox rot und Chromium als Wächter. `## Testing` führt beide Optionsfälle, der
  Firefox-Fall prüft auch die Konsolenzeile.

- **2026-11-28, Runde 2 eingearbeitet.** `docs/72` („beide antworten mit Backoff") und
  `docs/44` (gelber Blitz) stehen jetzt in den Amendments und in der Touch boundary; der
  Widerspruchs-Bullet sagt, dass Konsolenzeile deutsch und Optionsseite englisch **beide**
  der Regel folgen. Stufe 5 zählt die vier Nachbar-Specs und das Entfernen des
  Amendments-Abschnitts auf. Stufe 3 nennt `:5806` vor `reportConnection(false)` als
  Einbaustelle und die neue Konsolen-Assertion. Die Rot-Beweise prüfen beide Richtungen
  (`^not ok` ⇒ 1 vorher). Kriterium 1 ohne Alternation, Kriterium 6 gegen die Basis,
  Anker `:67`/`:127` berichtigt, `## Bekannte Lücken` mit Datum, und die Firefox-Zeile als
  quelltext-belegt benannt.

- **2026-11-28, Runde 3: `bestanden`, Gate offen.** Der Prüfer hat Stufe 1 in einer Kopie
  außerhalb des Repos nachgebaut: der Fall war vor der Änderung wirklich rot (`+ [1000] -
  []`), danach grün, die ganze Firefox-Datei 491/491 ohne Bruch, `bridge-tab.test.js`
  20/20; die Bremse („jeder Close endet mit `return`") wird rot, wie geplant. Nachlauf
  eingearbeitet: der Rot-Beweis der Stufe 3 prüft beide Richtungen, `startOptionsPage` steht
  bei `:103`, Kriterium 4 prüft `<button` statt eines nicht existierenden `retryNow`,
  Kriterium 3 grept die Gleichheit statt des Worts, Kriterium 2 deckt den Chromium-Gegentest,
  die `docs/44`-Amendierung betrifft auch die Socket-Zelle, `docs/76` bekommt `# pass` 647,
  und Stufe 4 sagt, dass der Stub den Listener erst merken muss.
