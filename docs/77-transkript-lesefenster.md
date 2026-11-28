---
description: Die Beschreibungen von browser_transcript sagen, was der Agent wirklich bekommt — maxChars begrenzt das Fenster, die Treffer reisen ganz, chars kann größer sein als maxChars; zwei Sätze in tools.rs und help.rs, kein Code.
status: proposed
---

# Das Lesefenster von `browser_transcript` ist beschrieben, wie es ist

## Anlass

`browser_transcript` liefert ganze Untertitel-Treffer, die das Fenster berühren. Das
steht als Kommentar im Code (`extension/page-agent.js:2047`, „Overlap, not containment: a
cue the window only touches from either side travels whole") und ist in beiden Clients
gleich — die Chromium-Fassung ist zeichengleich portiert.

Folge: `chars` kann größer sein als `maxChars`. Am 2026-11-28 gegen die Chromium-Fassung
gemessen (`https://www.youtube.com/watch?v=aircAruvnKk`, deutsche Spur):

| `maxChars` | `chars` | `segments` |
|---|---|---|
| 50 | **99** | 2 (18 + 80 Zeichen) |
| 200 | **246** | 4 (18 + 80 + 82 + 63) |
| 1000 | **1067** | 17 |

Zwei Textstellen behaupten das Gegenteil:

| Stelle | Text heute | Wirkung |
|---|---|---|
| `bridge-rs/src/mcp/tools.rs`, `BROWSER_TRANSCRIPT_DESCRIPTION` | „`maxChars` limits the excerpt" | liest sich wie „nie mehr als `maxChars` Zeichen" |
| `bridge-rs/src/mcp/help.rs`, `## Example` | `{"maxChars":200 … "chars":200 …}` | zeigt genau die Gleichheit, die nicht gilt |

Wer `offset += chars` blättert, rechnet richtig. Wer aber `chars == maxChars` erwartet
oder aus `chars < maxChars` schließt „die Antwort war kurz", liest falsch.

## Ziel

1. **Die Beschreibung sagt, was `maxChars` begrenzt:** das Fenster, nicht die gelieferte
   Textmenge.
2. **Sie sagt, was `chars` ist:** die Länge der gelieferten Treffer, kann `maxChars`
   überschreiten, und `offset + chars` ist die Stelle, an der das nächste Fenster beginnt.
3. **Das Beispiel zeigt einen echten Wert:** `chars` größer als `maxChars`, mit dem
   gemessenen Zahlenpaar.
4. **Die Werkzeugliste bleibt unter der Grenze** (`docs/60`, Ziel 8: 10 000 Zeichen,
   heute 8 465).
5. **Kein Verhalten ändert sich.** Nur zwei Sätze und eine Zahl.

## Der Vertrag

| Stelle | Zusatz |
|---|---|
| `tools.rs`, `BROWSER_TRANSCRIPT_DESCRIPTION`, nach „`maxChars` limits the excerpt (default 20 000, at most 100 000)" | „ — the window, not the answer: a subtitle segment the window touches travels whole, so `chars` can exceed `maxChars`" |
| `help.rs`, `## Returns`, in der Zeile nach dem Feldkatalog | „`chars` is the length of the segment texts delivered; a segment that touches the window travels whole, so `chars` can be larger than `maxChars`. `offset + chars` is where the next window starts." |
| `help.rs`, `## Example` | `{"maxChars":200 … "chars":246 …}` statt `"chars":200` |

Der Wortlaut ist verbindlich. `chars` bleibt, was es ist: die Länge der gelieferten
Treffer, nicht die Fenstergröße.

## Amendments to previous spec docs

| Dokument | Stelle | Was dort steht | Was dort danach steht |
|---|---|---|---|
| `docs/33-spurwahl.md` | `## Bekannte Lücken` | — | ein datierter Satz: `chars` kann `maxChars` überschreiten, weil Treffer ganz reisen; das Beispiel in `help.rs` zeigte bis 2026-11-28 `chars:200` |
| `docs/60-klick-nach-text-mcp.md` | Kriterium 8 | Grenze 10 000 Zeichen | unverändert; der Zuwachs bleibt darunter (gemessen nach dem Bau) |
| `scripts/parity/expected/1-initialize-and-tools-list.txt` | Zeile 5 | Beschreibung von heute | die neue Beschreibung; datierter Akt mit Betreiberfreigabe |

## Non-goals

- **Kein Verhalten.** Der Code in `extension/**` und `chromium/**` bleibt unberührt.
- **Kein neues Feld.** `chars` behält seine Bedeutung.
- **Keine Änderung an `browser_read`.** Dort begrenzt `maxChars` den Ausschnitt wirklich.
- **Keine Erhöhung der Zeichenliste.** Bleibt der Zuwachs zu groß, wird an anderer Stelle
  gekürzt, nicht die Grenze erhöht.

## Touch boundary

| Erlaubt | Nicht erlaubt |
|---|---|
| `bridge-rs/src/mcp/tools.rs` (nur `BROWSER_TRANSCRIPT_DESCRIPTION`) | `help.rs`-Anleitungen anderer Werkzeuge, Schemata |
| `bridge-rs/src/mcp/help.rs` (nur `TRANSCRIPT`) | `extension/**`, `chromium/**`, `bridge-rs/src/hub.rs` |
| `bridge-rs/tests/help_contract.rs` (ein Fall) und `scripts/parity/expected/1-initialize-and-tools-list.txt` (Zeile 5, datierter Akt) | `test/**`, `scripts/parity.sh`, andere Artefakte |
| `docs/33-spurwahl.md` (ein Satz in `## Bekannte Lücken`) | `docs/README.md`, `PROJECT-STATE.md` (Orchestrator) |

## Testing

| Datei | Fall | Was er beweist |
|---|---|---|
| `bridge-rs/tests/help_contract.rs` | `transcriptManual_shouldSayThatCharsCanExceedMaxChars` **neu** | beide Sätze stehen in `help.rs`, und das Beispiel nennt ein `chars`, das größer ist als sein `maxChars` |
| `bridge-rs/tests/help_contract.rs` | `toolsList_shouldStayUnderTheCharacterBudget` **bestehend** | die Grenze gilt weiter |

## Acceptance criteria

1. **Die Beschreibung trägt den Satz:**
   `grep -cF 'travels whole, so `chars` can exceed `maxChars`' bridge-rs/src/mcp/tools.rs`
   ⇒ `1`.
2. **Die Anleitung trägt ihn auch:**
   `grep -cF 'can be larger than `maxChars`' bridge-rs/src/mcp/help.rs` ⇒ `1`.
3. **Das Beispiel zeigt echte Zahlen:**
   `grep -c '"maxChars":200' bridge-rs/src/mcp/help.rs` ⇒ `1` **und**
   `grep -c '"chars":246' bridge-rs/src/mcp/help.rs` ⇒ `1`.
4. **Der Wächter läuft:**
   `cargo test --manifest-path bridge-rs/Cargo.toml --test help_contract -- --test-threads=1`
   ⇒ `6 passed` (die fünf bestehenden plus der neue Fall).
5. **Die Liste bleibt unter der Grenze:**
   `LC_ALL=C.UTF-8 awk 'NR==5' scripts/parity/expected/1-initialize-and-tools-list.txt | LC_ALL=C.UTF-8 wc -m`
   ⇒ höchstens 10 000 (heute 8 510).
6. **Nichts anderes bewegt:** `npm test` ⇒ `# fail 0`, `cargo test` grün,
   `npm run check` Exit 0.

## Dev plan

**Wird von einem zweiten Autor geschrieben** (`CONTRIBUTING.md`, Schritt 3) und nach der
Absprache der Ziele hier eingesetzt. Beobachtungen, die der Plan braucht: die Beschreibung
hat heute 731 Zeichen, der Zusatz kostet rund 110; die Anleitung wird an einer Stelle um
zwei Sätze länger; und das eingefrorene Artefakt `1-initialize-and-tools-list.txt`, Zeile 5,
trägt die Beschreibungen und muss als datierter Akt neu geschrieben werden.

## Bekannte Lücken

- **`browser_read` hat dasselbe Wort, aber ein anderes Verhalten.** Dort ist `maxChars`
  wirklich die Obergrenze des Ausschnitts; ein Leser, der beide Beschreibungen
  nebeneinanderlegt, sieht zwei verschiedene Bedeutungen. Das ist Absicht und steht im
  neuen Satz („the window, not the answer").
- **Der Chromium-Client erbt die Ungenauigkeit nicht**, weil er keine eigene Beschreibung
  hat; `tools/list` kommt immer von der Bridge.
- **Die Zahl im Beispiel ist gemessen, nicht erfunden** (246 bei 200, 2026-11-28). Ändert
  sich die Fensterlogik, muss sie mitwandern — der Test prüft nur, dass `chars` größer ist
  als `maxChars`, nicht den genauen Wert.

## Open questions

**Keine.**

## Review

| Runde | Datum | Urteil | Kernpunkte |
|---|---|---|---|
| — | 2026-11-28 | noch nicht geprüft | Gate steht aus; Dev plan fehlt noch (zweiter Autor) |

## Log

- **2026-11-28, angelegt.** Befund aus dem Live-Test der Chromium-Fassung: `chars` 99 bei
  `maxChars` 50, 246 bei 200, 1067 bei 1000. Zuerst als Port-Fehler gelesen; die Prüfung
  zeigte, dass beide Clients dieselbe Fensterlogik haben (`Overlap, not containment`) und
  nur die Beschreibungen es anders sagen.
