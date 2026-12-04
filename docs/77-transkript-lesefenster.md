---
description: Die Beschreibungen von browser_transcript sagen, was der Agent wirklich bekommt — maxChars begrenzt das Fenster, die Treffer reisen ganz, chars kann größer sein als maxChars; zwei Sätze in tools.rs und help.rs, kein Code.
status: active
---

# Das Lesefenster von `browser_transcript` ist beschrieben, wie es ist

## Anlass

`browser_transcript` liefert ganze Untertitel-Treffer, die das Fenster berühren. Das
steht als Kommentar im Code (`extension/page-agent.js:2046`, „Overlap, not containment: a
cue the window only touches from either side travels whole“; in `chromium/page-agent.js:1915`) und ist in beiden Clients
gleich — die Chromium-Fassung ist zeichengleich portiert.

Folge: `chars` kann größer sein als `maxChars`. Am 2026-11-28 gegen die Chromium-Fassung
gemessen (`<video-de>`, deutsche Spur):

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
   überschreiten, und wer blättert, setzt am Ende des letzten gelieferten Segments an —
   nicht bei `offset + chars` (`docs/32`, Kriterium 3).
3. **Das Beispiel zeigt einen echten Wert:** `chars` größer als `maxChars`, mit dem
   gemessenen Zahlenpaar.
4. **Die Werkzeugliste bleibt unter der Grenze** (`docs/60`, Ziel 8: 10 000 Zeichen; die
   Referenzzahl dort ist **Zeile 5** des Artefakts, heute 8 510 — nicht das `tools`-Array mit
   8 465).
5. **Kein Verhalten ändert sich.** Nur zwei Sätze und eine Zahl.

## Der Vertrag

| Stelle | Zusatz |
|---|---|
| `tools.rs`, `BROWSER_TRANSCRIPT_DESCRIPTION`, nach „`maxChars` limits the excerpt (default 20 000, at most 100 000)" | „ — the window, not the answer: a subtitle segment the window touches travels whole, so `chars` can exceed `maxChars`" |
| `help.rs`, `TRANSCRIPT`, Ende von `## Pitfalls` | „`chars` is the length of the segment texts delivered; a segment that touches the window travels whole, so `chars` can be larger than `maxChars`, and `chars` (the length of the joined segment texts) also counts the part before `offset`. Page on from the end of the last delivered segment, not from `offset + chars`." — **nicht** in `## Returns`: dort sammelt der Wächter jedes Backtick-Wort als geliefertes Feld, und `maxChars` ist keins. Die Formulierung folgt `docs/32`, Kriterium 3 |
| `help.rs`, `## Example` | der **Aufruf** bleibt `{"maxChars":200}`; in der zitierten Antwort wird `"chars":200` zu `"chars":246`. Die Antwort hat kein Feld `maxChars` — sie trägt `offset`, `chars`, `totalChars`, `truncated` |

Der Wortlaut ist verbindlich. `chars` bleibt, was es ist: die Länge der gelieferten
Treffer, nicht die Fenstergröße.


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
| `bridge-rs/tests/help_contract.rs` (ein Fall), `bridge-rs/tests/mcp.rs` (**nur** das Literal `TRANSCRIPT_TOOL_DESCRIPTION`, das dieselbe Beschreibung pinnt) und `scripts/parity/expected/1-initialize-and-tools-list.txt` (Zeile 5, datierter Akt) | `test/**`, `scripts/parity.sh`, andere Artefakte |
| `docs/33-spurwahl.md` (ein Satz in `## Bekannte Lücken`), `docs/70-beschreibungen-statt-skill.md` (Kriterium 1), `CHANGELOG.md` (Stufe 6, Orchestrator) | `docs/README.md`, `PROJECT-STATE.md` (Orchestrator) |

## Testing

| Datei | Fall | Was er beweist |
|---|---|---|
| `bridge-rs/tests/help_contract.rs` | `transcriptManual_shouldSayThatCharsCanExceedMaxChars` **neu** | beide Sätze stehen in `help.rs`, und das Beispiel nennt ein `chars`, das größer ist als sein `maxChars` |
| `bridge-rs/tests/help_contract.rs` | `toolsList_shouldStayUnderTheCharacterBudget` **bestehend** | die Grenze gilt weiter |
| `bridge-rs/tests/mcp.rs` | `mcp_toolsList_shouldOfferExactlyTheFourteenToolsOfTheContract` **bestehend** | das Literal in `tests/mcp.rs` trägt denselben Text wie `tools.rs` |

## Acceptance criteria

1. **Die Beschreibung trägt den Satz, und nur die von `transcript`:**

   ```
   grep -cF 'travels whole, so `chars` can exceed `maxChars`' bridge-rs/src/mcp/tools.rs   # ⇒ 1
   sed -n '/^const BROWSER_READ_DESCRIPTION/,/"#;/p' bridge-rs/src/mcp/tools.rs \
     | grep -cF 'limits the excerpt'                                                        # ⇒ 1 (Anker: der Schnitt trifft)
   sed -n '/^const BROWSER_READ_DESCRIPTION/,/"#;/p' bridge-rs/src/mcp/tools.rs \
     | grep -cF 'can exceed `maxChars`'                                                     # ⇒ 0
   ```
2. **Die Anleitung trägt ihn im `transcript`-Handbuch:**

   ```
   grep -cF 'can be larger than `maxChars`' bridge-rs/src/mcp/help.rs   # ⇒ 1
   sed -n '/^const TRANSCRIPT/,/^const HELP/p' bridge-rs/src/mcp/help.rs \
     | grep -cF 'Page on from the end of the last delivered segment'      # ⇒ 1
   ```
3. **Das Beispiel zeigt echte Zahlen** (die `maxChars`-Zeichenfolge allein zählt nicht: sie
   steht auch im Beispiel von `browser_read`):

   ```
   grep -c '"chars":246' bridge-rs/src/mcp/help.rs    # ⇒ 1
   grep -c '"chars":200' bridge-rs/src/mcp/help.rs    # ⇒ 1 (nur noch browser_read)
   sed -n '/^const TRANSCRIPT/,/^const HELP/p' bridge-rs/src/mcp/help.rs | grep -c '"chars":246'  # ⇒ 1
   ```
4. **Der Wächter läuft:**
   `cargo test --manifest-path bridge-rs/Cargo.toml --test help_contract -- --test-threads=1`
   ⇒ `6 passed` (die fünf bestehenden plus der neue Fall).
5. **Die Liste bleibt unter der Grenze:**
   `LC_ALL=C.UTF-8 awk 'NR==5' scripts/parity/expected/1-initialize-and-tools-list.txt | LC_ALL=C.UTF-8 wc -m`
   ⇒ höchstens 10 000 (heute 8 510).
6. **Nichts anderes bewegt:**

   ```
   npm test      ⇒ # pass 638, # fail 0, # cancelled 0
   cargo test --manifest-path bridge-rs/Cargo.toml -- --test-threads=1   ⇒ 15 Blöcke ok, kein FAILED
   cargo clippy --manifest-path bridge-rs/Cargo.toml --all-targets -- -D warnings   ⇒ Exit 0
   npm run test:ci  ⇒ 14 pass        npm run test:bundle ⇒ 10 pass
   bash scripts/parity.sh --impl rust --check   ⇒ 7/7 wie erwartet
   npm run check ⇒ Exit 0
   ```

7. **Der CHANGELOG nennt den Wechsel:** ein Absatz unter `[0.8.0]` mit dem Datum und dem
   Satz, dass `chars` größer sein kann als `maxChars`:
   `sed -n '/^## \[0.8.0\]/,/^## \[0.7.0\]/p' CHANGELOG.md | grep -cF 'can be larger than `maxChars`'`
   ⇒ `1`. (Der Absatz zitiert den englischen Wortlaut; ein deutscher Satz allein zählt
   nicht.)

## Dev plan

Stand 2026-11-28, Zeilennummern von heute. Drei Textstellen, ein neuer Fall, ein
eingefrorenes Artefakt. `scripts/parity.sh` baut nichts — nach jeder Textänderung neu bauen,
sonst misst man den alten Text.

1. **Nullmessung, ohne Schreibzugriff.** Vorbedingung ist das musl-Release-Binary, sonst
   bricht `parity.sh` mit `rust binary missing:` ab. Dasselbe gilt für `cargo test`: ein
   Testbinary aus einem früheren Experiment meldet sonst Fälle, die es im Quelltext nicht
   gibt — vor dem Rot-Beweis `cargo clean -p browser-control-bridge` oder die zwei
   Testdateien anfassen:
   `cargo build --release --manifest-path bridge-rs/Cargo.toml --target x86_64-unknown-linux-musl`.
   Dann die drei Zahlen, die alles Weitere tragen:
   `bash scripts/parity.sh --impl rust --check; echo $?` ⇒ `ok 1 … ok 7`, `7/7 wie erwartet`, `0`;
   `bash scripts/parity.sh --impl rust --self-test; echo $?` ⇒ `7/7 rot wie erwartet`, `0`;
   `LC_ALL=C.UTF-8 awk 'NR==5' scripts/parity/expected/1-initialize-and-tools-list.txt | LC_ALL=C.UTF-8 wc -m`
   ⇒ `8510`. Der Selbsttest belegt, dass das Artefakt vor dem Eingriff nicht schon vom
   Binary abweicht. Nicht gleichzeitig mit `npm test` (`CONTRIBUTING.md`: Ports 18115/18116).

2. **Der Wächter zuerst.** In `bridge-rs/tests/help_contract.rs` der Fall
   `transcriptManual_shouldSayThatCharsCanExceedMaxChars`, eingesetzt hinter
   `the_pinnedTools_shouldBeEveryToolOfTheContract` (endet `:657`) und vor
   `toolsList_shouldStayUnderTheCharacterBudget` (`:661`). Zwei Wortlaut-Konstanten: der
   116-Zeichen-Zusatz aus dem Vertrag (mit führendem Leerzeichen, ohne abschließendes
   Satzzeichen) und der 273-Zeichen-Hilfesatz. Der Fall prüft, alles am Produktivpfad:

   - die Beschreibung von `browser_transcript` aus `tool_list()` (`tools.rs:109`, dieselbe
     Suche wie `schema_of`, `:436` — nicht der Quelltext von `tools.rs`): der Zusatz genau
     einmal, in der Beschreibung von `browser_read` keinmal;
   - das Handbuch aus `manual_for(BROWSER_TRANSCRIPT)` (`help.rs:322`): der Hilfesatz genau
     einmal, im Handbuch von `browser_read` keinmal;
   - das zitierte Beispiel aus `example_of(manual, "browser_transcript")` (`:385`):
     `assert_eq!(example.answers.len(), 1)`;
   - `chars` aus dem JSON-Text der Antwort (`.0` des Treffers) als `u64` lesen; `maxChars`
     steht **nicht** in der Antwort, sondern nur im Aufruf — die Zahl deshalb aus dem
     `## Example`-Abschnitt selbst holen (`section(manual, "Example", tool)`), die Ziffern
     nach `"maxChars":` von Hand lesen (`split_once`, dann `take_while`, **kein**
     `regex`-Crate — das wäre eine neue Abhängigkeit), weil `example_of` die Werte der
     Aufrufargumente wegwirft. Dann strikt `chars > maxChars` vergleichen.

   Beweis (rot vor dem Text):
   `cargo test --manifest-path bridge-rs/Cargo.toml --test help_contract transcriptManual_shouldSayThatCharsCanExceedMaxChars -- --test-threads=1`
   ⇒ **`1 failed; 5 filtered out`, Exit 101**, und der Fehlertext nennt den fehlenden Satz.
   `0 passed; 5 filtered out` ist der Zustand **vor** dem Schreiben des Falls und endet mit
   Exit 0 — das ist leer-grün (`docs/60`, Kriterium 6 hat die Lehre).

   **Warum er nicht vakuum-grün werden kann:** er liest Text und Zahlen aus `tool_list()`,
   `manual_for` und `example_of` — also aus dem, was der Dienst ausliefert — und nicht aus
   einer Kopie im Test; jedes `matches(…).count()` gegen `1` wird bei fehlendem Text rot;
   `answers.len() == 1` verhindert, dass „kein Beispiel gefunden" als grün durchgeht;
   `as_u64().expect(…)` verhindert, dass eine fehlende Zahl still `0` wird; und das Rot ist
   vor dem Text belegt, nicht behauptet.

3. **Die Beschreibung, in beiden Kopien.** `bridge-rs/src/mcp/tools.rs:444`
   (`BROWSER_TRANSCRIPT_DESCRIPTION`): den Zusatz direkt nach `(default 20 000, at most
   100 000)` und **vor** dem Semikolon einsetzen, sodass „…`maxChars`; `segments` holds…"
   entsteht — kein Punkt am Ende, sonst keine Änderung am String.
   `bridge-rs/tests/mcp.rs:724` (`TRANSCRIPT_TOOL_DESCRIPTION`) trägt dasselbe Literal;
   ohne Nachziehen wird `:1261` rot. Die zeichengleiche Ankerstelle in
   `BROWSER_READ_DESCRIPTION` (`:411`) bleibt unberührt.

   Beweis: `grep -cF 'travels whole, so `chars` can exceed `maxChars`' bridge-rs/src/mcp/tools.rs`
   ⇒ `1` (Kriterium 1) und
   `cargo test --manifest-path bridge-rs/Cargo.toml --test mcp mcp_toolsList_shouldOfferExactlyTheFourteenToolsOfTheContract -- --test-threads=1`
   ⇒ `1 passed`. Ab hier rot und bis Stufe 5 rot bleibend: `mcp_toolsListIsByteIdentical`
   (`:1359`) und Parity-Vergleich 1.

4. **Die Anleitung.** `bridge-rs/src/mcp/help.rs`, `TRANSCRIPT` (`:279`): im Beispiel (`:293`)
   `"chars":200` → `"chars":246` (nur diese Zahl; `{"maxChars":200}` und `"totalChars":3140`
   bleiben), und den Hilfesatz als eigene Zeile ans Ende des `## Pitfalls`-Absatzes (`:296`).

   **Warum `## Pitfalls` und nicht `## Returns`:** `return_fields` (`:281`) sammelt jedes
   Backtick-Wort des `## Returns`-Abschnitts als gelieferten Feldnamen; die gepinnte Liste
   für `browser_transcript` (`:105-118`) führt kein `maxChars`, weil die Antwort keins
   liefert. Der Satz mit `` `maxChars` `` in `## Returns` macht
   `every_pinned_manual_returnLine_shouldNameExactlyTheAnsweredFields` (`:534`) rot mit
   „only in the manual `maxChars`". Beide Auswege — die Feldliste um `maxChars` erweitern
   (falsche Behauptung über den Draht) oder den Wächter umbauen (mehr als der eine erlaubte
   Fall) — liegen außerhalb der Touch boundary. Kriterium 2 grept nur den Wortlaut, nicht den
   Abschnitt; `browser_read` hält es genauso und nennt in `## Returns` nie `maxChars`.

   Beweis: `cargo test --manifest-path bridge-rs/Cargo.toml --test help_contract -- --test-threads=1`
   ⇒ `6 passed`, darunter `transcriptManual_shouldSayThatCharsCanExceedMaxChars` und
   `every_pinned_manual_returnLine_shouldNameExactlyTheAnsweredFields` — der zweite ist der
   Beleg für den Ort.

5. **Zeile 5 des eingefrorenen Artefakts.** Ein `--record` gibt es nicht mehr
   (`scripts/parity.sh:16-24`, Abbruch bei `:144`), und nichts schreibt mehr in den Baum.
   Der Kandidat entsteht aus dem Lauf selbst, nicht aus einer Konsole:

   ```bash
   cargo build --release --manifest-path bridge-rs/Cargo.toml --target x86_64-unknown-linux-musl
   bash scripts/parity.sh --impl rust --check --only 1 --keep   # rot; stderr: run directory kept: /tmp/bc-parity.XXXXXX
   ```

   `record_probe` (`:395`) legt dort `probe-1.txt` in der Form des Artefakts ab (`# cases=2`,
   `# case=1`, Zeile 3, `# case=2`, Zeile 5). Aus dieser Datei Zeile 5 **von Hand** in
   `scripts/parity/expected/1-initialize-and-tools-list.txt` einsetzen; Zeilen 1–4 bleiben
   unangetastet, danach `rm -rf <run>` (der Lauf legt dort ein Zufallstoken ab). Kein `cp`,
   keine Umleitung, nichts aus der Konsole abschreiben — `show_difference` (`scripts/parity.sh:414`) kürzt
   jede Zeile auf 220 Zeichen. Das Artefakt ist ein eingefrorener Beleg, kein Bauergebnis;
   der Diff soll den datierten Akt zeigen.

   Beweis: `bash scripts/parity.sh --impl rust --check; echo $?` ⇒ `7/7 wie erwartet`, `0`;
   `git diff -- scripts/parity/expected/1-initialize-and-tools-list.txt` ⇒ genau eine
   geänderte Zeile;
   `LC_ALL=C.UTF-8 awk 'NR==5' scripts/parity/expected/1-initialize-and-tools-list.txt | LC_ALL=C.UTF-8 wc -m`
   ⇒ `8626` (Kriterium 5); `--self-test` wieder `7/7 rot wie erwartet`.

6. **Abschluss — Orchestrator-Arbeit** (`CONTRIBUTING.md`, Schritt 7). Der datierte Satz in
   `docs/33-spurwahl.md`, `## Bekannte Lücken`; `status: active`; die Statuszeile in
   `docs/README.md`; `CHANGELOG.md` (Kriterium 7); **`## Amendments to previous spec docs`
   wird entfernt** (`docs/README`, „nach der Umsetzung wird der Abschnitt entfernt"). Beweis:
   Kriterien 6 und 7.

### Die Zeichenrechnung

| Messung | heute | nach dem Bau |
|---|---|---|
| `BROWSER_TRANSCRIPT_DESCRIPTION` (Text allein) | 731 | **847** |
| `tools`-Array (`tool_list()`, ohne Hülle) | 8 465 | **8 581** |
| `json!({"tools": tool_list()})` — was `toolsList_shouldStayUnderTheCharacterBudget` misst | 8 475 | **8 591** |
| Zeile 5 des Artefakts (`wc -m`, mit Zeilenumbruch) | 8 510 | **8 626** |
| Grenze (`docs/60`, Ziel 8) | 10 000 | 10 000 |
| Luft in Zeile 5 / in der Hüllenmessung | 1 490 / 1 525 | **1 374 / 1 409** |

Der Zusatz ist **116 Zeichen** lang, nicht „rund 110" wie im Vorspann geschätzt. Er enthält
kein `"`, also keine JSON-Escapes: 116 Zeichen Text sind 116 Zeichen in Zeile 5 — anders als
bei `docs/70`, wo zwei Anführungszeichen zwei Escapes kosteten. Er enthält einen
Geviertstrich; ohne `LC_ALL=C.UTF-8` druckt `wc` deshalb **8 656** statt 8 626 (Bytes statt
Zeichen). Der Hilfesatz in `help.rs` ist 273 Zeichen lang und zählt nicht gegen das Budget:
Handbücher stehen nicht in `tools/list`.

### What could go wrong

- **`bridge-rs/tests/mcp.rs` fehlt in der Touch boundary, ist aber Pflicht.** `:724` pinnt
  `TRANSCRIPT_TOOL_DESCRIPTION`, `:1261` vergleicht das Literal mit
  `tools[12]["description"]`. Wer nur `tools.rs` ändert, bekommt
  `mcp_toolsList_shouldOfferExactlyTheFourteenToolsOfTheContract` rot und Kriterium 6
  unerfüllbar — derselbe Grund, aus dem `docs/70` keine Stufe „nur `tools.rs`" hatte.
  Stufe 3 fasst beide Kopien an; die Boundary braucht dafür **eine Zeile** in
  `bridge-rs/tests/mcp.rs`, sonst ist das Increment nicht abnehmbar.
- **`## Returns` als Ort ist nicht baubar** (Stufe 4). Liegt der Satz dort, wird der
  Returns-Wächter rot, und beide Auswege überschreiten die Boundary. Wenn der Betreiber auf
  `## Returns` besteht, müssen die Vertragstabelle dieser Spec und die gepinnte Feldliste
  gemeinsam neu entschieden werden; der Plan entscheidet das nicht stillschweigend.
- **Kriterium 3 zählte zuerst `"maxChars":200`.** Das war nicht entscheidbar (das Beispiel
  von `browser_read` trägt dieselbe Zahl, heute wie nach dem Bau je 2); seit Runde 1
  grept es `"chars":246` und `"chars":200`, und der zweite Befehl bleibt auf das
  `transcript`-Handbuch geschnitten.
- **Ein veraltetes Binary misst den alten Text.** `parity.sh` baut nichts (`:153-157`). Wer
  `tools.rs` nach dem Bau noch anfasst, pastet den alten Kandidaten: der Diff ist leer,
  `--check` sieht grün aus, `mcp_toolsListIsByteIdentical` bleibt rot.
- **`--only 1` misst nur Vergleich 1.** Nach dem Eintrag `1/1` zu sehen heißt nicht `7/7`;
  der volle `--check` gehört zum Beweis.
- **Das rote Fenster liegt in Stufe 3–5, nicht zwischen den Stufen.** `tools/list` trägt den
  neuen Text, `probe-1.txt` entsteht erst im Lauf, das Artefakt erst danach. Deshalb Stufen
  3, 4 und 5 in **einem** Auftrag, ohne Commit dazwischen.
- **Zwei `maxChars`-Bedeutungen bleiben.** `browser_read` begrenzt wirklich; der neue Satz
  gilt nur für `browser_transcript`. Wer den read-Satz angleicht, braucht eine eigene Spec.

### Ordering and dependencies

- Stufe 1 zuerst und grün: sie liefert die Zahlen (8 510 / 8 465 / 8 475 / 731) und das
  Binary, ohne das `parity.sh` mit `rust binary missing:` abbricht.
- Stufe 2 vor 3 und 4: der Wächter muss rot gesehen werden, solange der Text fehlt. Danach
  ist er grün und bleibt es.
- Stufe 3 vor 5: das Binary trägt den neuen Text, `probe-1.txt` entsteht daraus. Stufe 4 ist
  von 3 und 5 unabhängig — `help.rs` steht in keinem Artefakt (Handbücher sind nicht Teil
  von `tools/list`; `:1359` und Parity lesen nur die Liste).
- Stufe 5 vor dem Commit; erst danach werden `--check` und `mcp_toolsListIsByteIdentical`
  gemeinsam grün.
- Stufe 6 zuletzt: ihr Wortlaut trägt den Status und den datierten Satz aus Stufe 5.

### What the next increment inherits

- **Die Grenze 10 000 mit 1 409 Zeichen Luft** in der Hüllenmessung (1 374 in Zeile 5).

**Nachtrag 2026-12-03:** nach `docs/82` sind es `1 319` und `1 354`, nach `docs/83`
`1 290` und `1 325`; `--test help_contract` zählt `7` statt `6`. Beides datiert, nicht
überschrieben.
  Jeder weitere Satz braucht eine eigene Betreiberentscheidung (`docs/70`).
- **Beschreibungen leben an drei Orten:** `tools.rs`, das Literal in `tests/mcp.rs:724`,
  Zeile 5 des Artefakts. Jede künftige Textänderung wiederholt Stufe 3 und 5 — den Handgriff
  am Artefakt eingeschlossen, weil es kein `--record` mehr gibt.
- **Eine ungeschriebene Regel im Wächter:** `## Returns` nennt in Backticks nur gelieferte
  Felder; Prosa über Argumente gehört nach `## Arguments` oder `## Pitfalls`. Sie steht nur
  im Code (`bridge-rs/tests/help_contract.rs:281`) — ein Kandidat für dessen Doc-Kommentar.
- **Das Beispiel trägt jetzt eine gemessene Zahl:** 246 bei 200 (2026-11-28). Ändert sich die
  Fensterlogik, wandert sie mit; der neue Fall prüft nur `chars > maxChars`, nicht 246.
- **`docs/33` trägt einen datierten Nachtrag**, nicht überall die neue Aussage.

## Bekannte Lücken

- **`browser_read` hat dasselbe Wort, aber ein anderes Verhalten.** Dort ist `maxChars`
  wirklich die Obergrenze des Ausschnitts; ein Leser, der beide Beschreibungen
  nebeneinanderlegt, sieht zwei verschiedene Bedeutungen. Das ist Absicht und steht im
  neuen Satz („the window, not the answer").
- **Der Hilfesatz nennt `endLast` nicht beim Namen.** Die Antwort trägt weder `endLast`
  noch den nächsten `offset`; wer am Ende des letzten Segments weiterblättern will, muss es
  aus `segments` und `offset` selbst rechnen. Das ist eine geerbte Lücke aus `docs/32`,
  Kriterium 3 — hier nur aufgeschrieben, nicht gelöst (2026-11-28).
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
| 1 | 2026-11-28 | `nicht bestanden` | die Antwort hat kein Feld `maxChars` (der geplante Fall wäre an `expect` gescheitert); der Satz „`offset + chars` is where the next window starts" widersprach `docs/32`, Kriterium 3; der Rot-Beweis der Stufe 2 war leer-grün (`0 passed`, Exit 0); Kriterium 6 lief im Wurzelverzeichnis nicht; Stufe 6 nannte ein Kriterium 7, das fehlte; Kriterien 1–3 waren mit dateiweiten Greps erfüllbar |
| 2 | 2026-11-28 | `nicht bestanden` | Stufe 2 las `maxChars` weiter aus der Antwort (Blocker 1 nur halb eingearbeitet); die Gegenprobe in Kriterium 1 schnitt den ganzen Rest der Datei (Endmuster `";` kommt in einem Raw-String nicht vor) und war im Zielzustand rot; dazu sieben Nachzieher |
| 3 | 2026-11-28 | **`bestanden`**, gebaut | beide Blocker weg: `maxChars` kommt aus dem `## Example`-Abschnitt (Nachbau ergab `6 passed`), die Gegenprobe schneidet korrekt. Nachlauf: `194` → `273`, `docs/70:141` als Amendment, Ankerbeweis in Kriterium 1, Kriterium 7 zitiert den englischen Wortlaut, kein `regex`-Crate, Hinweis auf veraltete Testbinaries |

## Log

- **2026-11-28, angelegt.** Befund aus dem Live-Test der Chromium-Fassung: `chars` 99 bei
  `maxChars` 50, 246 bei 200, 1067 bei 1000. Zuerst als Port-Fehler gelesen; die Prüfung
  zeigte, dass beide Clients dieselbe Fensterlogik haben (`Overlap, not containment`) und
  nur die Beschreibungen es anders sagen.

- **2026-11-28, Runde 1 eingearbeitet.** Der Vertrag sagt: der Aufruf bleibt
  `{"maxChars":200}`, nur die Antwort wechselt auf `"chars":246`; die Antwort trägt kein
  `maxChars`. Der Hilfesatz folgt `docs/32`, Kriterium 3 („Page on from the end of the last
  delivered segment"). Der Rot-Beweis ist `1 failed; 5 filtered out`, Exit 101. Kriterium 6
  nennt `--manifest-path`, `# cancelled 0`, `test:ci`, `test:bundle`, `parity 7/7`;
  Kriterium 7 ist neu (clippy und CHANGELOG). Kriterien 1–3 sind auf die `transcript`-
  Abschnitte geschnitten. Zahlen nachgezogen: 638 Fälle, Zeile 5 = 8 510.
- **2026-11-28, Runde 2 eingearbeitet.** Stufe 2 holt `chars` aus der Antwort und
  `maxChars` aus dem `## Example`-Abschnitt selbst (der Prüfer hat den Fehler gebaut und
  `panicked at … das Beispiel nennt ein maxChars` gemessen; mit dem Fix `6 passed`). Die
  Gegenprobe in Kriterium 1 schneidet jetzt `/^const BROWSER_READ_DESCRIPTION/,/"#;/`
  (vorher lief sie bis EOF, weil `";` in einem Raw-String nie vorkommt). Kriterium 3 ist
  auf das `transcript`-Handbuch geschnitten; Kriterium 7 auf den `[0.8.0]`-Abschnitt;
  `CHANGELOG.md` steht in der Touch boundary; der Hilfesatz misst 273 Zeichen.

- **2026-11-28, Runde 3: `bestanden`, Gate offen.** Der Prüfer hat den Bau in einer Kopie
  außerhalb des Repos nachgestellt: Stufe 2 rot (`1 failed`, Exit 101), Stufe 4 `6 passed`,
  Stufe 5 `probe-1.txt` in Artefaktform mit einer geänderten Artefaktzeile, danach 7/7 und
  `--self-test` 7/7 rot; `mcp.rs:1261` wird ohne den Literal-Nachzug rot, `## Returns` als
  Ort des Hilfesatzes wird rot mit „only in the manual `maxChars`". Nachlauf eingearbeitet:
  der Hilfesatz mißt 273 Zeichen (nicht 194), `docs/70` Kriterium 1 pinnt `8510` und wird auf
  `8626` gezogen (Amendments und Touch boundary), Kriterium 1 hat einen Ankerbeweis
  (`limits the excerpt` ⇒ 1), Kriterium 7 zitiert den englischen Wortlaut, Stufe 2 nennt
  „kein `regex`-Crate" und liest die Ziffern von Hand, Stufe 1 warnt vor veralteten
  Testbinaries.

- **2026-11-28, gebaut und abgenommen.** Der Zusatz steht in `tools.rs` und im Literal von
  `tests/mcp.rs`, das Beispiel in `help.rs` zeigt `"chars":246`, der Hilfesatz am Ende von
  `## Pitfalls`. Rot vor dem Text (`1 failed`, Exit 101), danach `6 passed`. Zeile 5 des
  Artefakts von 8 510 auf **8 626** (Kandidat aus `probe-1.txt`, byte-identisch übernommen,
  Laufverzeichnis gelöscht), `--check` 7/7. Kriterien: 1 / 1 / 1+1+1 / 6 passed / 8 626 ≤ 10 000
  / Sammellauf grün / CHANGELOG-Absatz geschrieben. `docs/70` Kriterium 1 auf `8626`
  nachgezogen, `docs/33` mit datiertem Satz, `status: active`, Amendments-Abschnitt entfernt.
  **Abweichung:** der Hilfesatz mißt 314 Zeichen, nicht 273 wie die Spec sagte — der Wortlaut
  galt, nicht die Zahl.
