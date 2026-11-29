---
description: Nach einer Übernahme (Close-Code 4409) verbindet sich der ersetzte Client nicht wieder — der Gewinner behält die Verbindung, statt dass beide im Sekundentakt um sie kämpfen.
status: proposed
---

# Die übernommene Verbindung kämpft nicht zurück

## Anlass

Die Bridge lässt genau eine Erweiterung zu. Kommt eine zweite mit gültigem Token, wird
`state.current` **sofort** auf die neue gesetzt und die alte mit **4409 `REPLACED`**
geschlossen (`bridge-rs/src/hub.rs:445–455`). Die neue Verbindung ist damit aktiv, nicht
wartend — an der Bridge ist nichts zu ändern.

Das Problem sitzt im Client. Beide Fassungen verbinden sich nach dem Close automatisch neu:

| Datei | Verhalten heute |
|---|---|
| `extension/bridge.js`, `onSocketClosed` (`:774`) | bekommt **keinen** Close-Code, ruft unbedingt `reconnectWhenEnabled(attempt + 1)` |
| `chromium/bridge.js`, `onSocketClosed` (`:5790`) | bekommt den Code, **loggt** 4409 („Verbindung wurde von einem anderen Client übernommen") und ruft `reconnectWhenEnabled` trotzdem |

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
3. **Ein Wechsel zurück bleibt möglich, aber nur von Hand:** ein Knopf auf der
   Optionsseite. Er verbindet, wirft dabei den aktiven Client raus, und das ist in Ordnung.
   Ein Timer gibt es nicht.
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
| Anzeige | eine Zeile auf der Optionsseite: „Von einem anderen Client übernommen", daneben ein Knopf **„Verbindung zurückholen"** |
| Knopf | ruft `connect()` **einmal** auf, ohne den Backoff-Zähler zu benutzen; die Verbindung ersetzt die aktive (4409 für den anderen). Ohne Klick passiert nichts |
| Konsole | eine Zeile, ohne Token: `bc: Übernommen (4409) — kein Wiederverbinden` |
| Zustand | `reportConnection(false)` bleibt; ein neues Feld im `bc:connection`-Ereignis trägt `replaced: true`, damit die Seite es anzeigen kann |
| Andere Codes | unverändert: Netzabbruch, 1006, 1002, 4401, 4408 ⇒ Backoff wie bisher |
| Gegenprobe | 4409 darf den Wiederverbindungszähler **nicht** zurücksetzen; ein späteres Neuladen startet wieder bei 1 |
| Bridge | **unverändert.** `hub.rs` setzt die neue Verbindung schon vor dem Close auf `current` |

## Non-goals

- **Keine mehreren Verbindungen.** Roadmap-Zeile 34 hat der Betreiber am 2026-11-28
  gestrichen („zu viel Komplexität bei zu wenig Nutzen").
- **Keine Wahl im Menü**, welche Erweiterung bedient wird — die letzte gewinnt.
- **Keine Änderung an `hub.rs`** oder am Protokoll.
- **Kein Timer, kein automatisches Zurückholen.** Der Verlierer bleibt still, bis jemand den
  Knopf drückt oder die Seite neu lädt.
- **Keine Änderung an `browser_status`.** Das Feld `extension` bleibt, wie es ist.

## Touch boundary

| Erlaubt | Nicht erlaubt |
|---|---|
| `extension/bridge.js` (Close-Handler, `reconnectWhenEnabled`, `reportConnection`, neue Logzeile), `extension/options.html`, `extension/options.js` | `bridge-rs/**`, `extension/page-agent.js`, `extension/background.js` |
| `chromium/bridge.js` (dieselben Stellen), `chromium/options.html`, `chromium/options.js` | `chromium/page-agent.js`, `chromium/manifest.json` |
| `test/extension.test.js`, `test/chromium-socket.test.js` | `test/e2e/**`, `scripts/parity/**` |
| `docs/ROADMAP.md` (Zeile 34, bereits gestrichen), `CHANGELOG.md` | `docs/README.md`, `PROJECT-STATE.md` (Orchestrator) |

## Testing

| Datei | Fall | Was er beweist |
|---|---|---|
| `test/extension.test.js` | `bridge_with4409_shouldNotScheduleAReconnect` **neu** | nach einem Close mit 4409 wird kein Timer gesetzt, kein `connect` gerufen |
| `test/extension.test.js` | `bridge_withACloseWithoutACode_shouldStillScheduleAReconnect` **neu** | die Gegenprobe: ein Netzabbruch reconnected weiter |
| `test/extension.test.js` | `bridge_onReplaced_shouldTellTheOptionsPage` **neu** | `bc:connection` trägt `replaced: true`, und die Seite zeigt es |
| `test/chromium-socket.test.js` | `chromiumSocket_shouldNotReconnectAfterTheBridgeReplacedIt` **neu** | derselbe Fall für den Chromium-Client (der Code kommt dort schon an) |
| `test/chromium-socket.test.js` | `chromiumSocket_shouldReconnectAfterANetworkClose` **neu** | Gegenprobe: 1006 ⇒ Backoff |
| `test/extension.test.js` | `bridge_afterAReplacement_shouldConnectOnlyWhenTheButtonIsClicked` **neu** | nach 4409 verbindet erst der Klick auf „Verbindung zurückholen“; der Klick ersetzt die aktive Verbindung |
| `test/chromium-socket.test.js` | `chromiumSocket_shouldConnectOnTheManualButtonAfterAReplacement` **neu** | derselbe Weg für Chromium |

## Acceptance criteria

1. **Der Fall existiert und ist grün:**
   `npm test 2>&1 | grep -cE '^ok [0-9]+ - (extension|bridge)_with4409_shouldNotScheduleAReconnect'`
   ⇒ `1`.
2. **Die Gegenprobe auch:**
   `npm test 2>&1 | grep -cE '^ok [0-9]+ - .*shouldStillScheduleAReconnect'` ⇒ `1`.
3. **Beide Clients kennen den Code:**
   `grep -c 'CLOSE.REPLACED' extension/bridge.js` ⇒ mindestens `1`, dasselbe für
   `chromium/bridge.js`.
4. **Anzeige und Knopf sind da:**
   `grep -c 'replaced' extension/options.js` ⇒ mindestens `1`, dasselbe für
   `chromium/options.js`; `grep -c 'connectOnce\|retryNow' extension/options.js` ⇒ `1`
   (der Knopf ruft genau einen Verbindungsversuch).
5. **Der Knopf ist belegt:**
   `npm test 2>&1 | grep -cE '^ok [0-9]+ - .*(ConnectOnlyWhenTheButtonIsClicked|OnTheManualButtonAfterAReplacement)'`
   ⇒ `2`.
6. **Die Bridge ist unberührt:** `git status --porcelain -- bridge-rs/` ⇒ keine Ausgabe,
   und `bash scripts/parity.sh --impl rust --check` ⇒ `7/7 wie erwartet`.
7. **Sammellauf grün:** `npm test` ⇒ `# fail 0`, `# cancelled 0`; `npm run check` ⇒ Exit 0.

## Dev plan

**Wird von einem zweiten Autor geschrieben** (`CONTRIBUTING.md`, Schritt 3). Beobachtungen,
die er braucht: Firefox reicht heute keinen Close-Code weiter (`nextSocket.addEventListener("close", () => onSocketClosed(nextSocket))`, `extension/bridge.js:794`) — die Signatur muss den Code mitnehmen; Chromium hat ihn bereits (`:5812`) und muss ihn nur auswerten statt ihn zu protokollieren; und `reconnectWhenEnabled` liest den Schalter neu, was für den 4409-Zweig gar nicht erst passieren soll.

## Bekannte Lücken

- **Der Betreiber muss den Rückweg kennen.** Nach einer Übernahme bleibt die Erweiterung
  still, bis er den Knopf drückt oder die Seite neu lädt. Steht auf der Optionsseite, nicht
  im Handbuch.
- **Zwei Fenster, ein Profil:** lädt der Betreiber die Erweiterung in beiden, gewinnt die
  zuletzt geladene. Das ist gewollt und nicht abzufangen.
- **Keine Messung im laufenden Betrieb.** Der Anlass ist ein Live-Vorfall vom 2026-11-28;
  der Nachweis nach dem Bau braucht zwei echte Clients — das ist Betreiberarbeit.

## Open questions

**Keine.** Betreiberentscheidungen vom 2026-11-28: der Verlierer verbindet sich **nicht**
automatisch neu, auch nicht nach einer Frist — kein Timer. Zurück kommt er nur über einen
Knopf auf der Optionsseite; dieser Versuch wirft den aktiven Client raus, und das ist
gewollt.

## Review

| Runde | Datum | Urteil | Kernpunkte |
|---|---|---|---|
| — | 2026-11-28 | noch nicht geprüft | Gate steht aus; Dev plan fehlt (zweiter Autor); zwei offene Fragen |

## Log

- **2026-11-28, angelegt.** Befund aus dem Live-Test: Firefox und Chromium verdrängten sich
  gegenseitig im Sekundentakt, weil beide nach 4409 automatisch zurückkommen. Die Bridge
  macht das Richtige (neue Verbindung aktiv, alte mit 4409 zu); die Clients nicht. Roadmap-
  Zeile 34 („Mehrere Verbindungen") hat der Betreiber im selben Zug gestrichen.

- **2026-11-28, Entscheidungen eingearbeitet.** Der Verlierer verbindet sich nicht automatisch
  neu, auch nicht nach einer Frist (kein Timer). Der Rückweg ist ein Knopf auf der
  Optionsseite, „Verbindung zurückholen“: ein Klick verbindet einmal, ersetzt die aktive
  Verbindung (die dann ebenfalls still bleibt), und ohne Klick passiert nichts. Damit sind
  beide offenen Fragen beantwortet; drei neue Testfälle pinnen den Knopf.
