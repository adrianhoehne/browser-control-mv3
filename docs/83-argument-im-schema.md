---
description: browser_transcript bekommt ein language-Argument im Schema, mit Refusal-Satz, Handbuchzeile und den beiden Artefaktzeilen. Erster Teil der Teilung aus der zehnten Gate-Runde.
status: active
---

# Das Argument steht im Schema

Dieses Inkrement ist **geteilt** aus dem Dokument, das in Runde 10 den sechsten Block bekommen
hat. Es enthält nur das, was die eingefrorenen Artefakte zieht: das Argument im Schema und
seine beiden Prüfungen. **Die Wahl der Spur, die drei Meldungen und die Bedeutung von
`deliveredLanguage` stehen in `docs/84`.**

## Anlass

`browser_transcript` hat drei Argumente: `offset`, `maxChars`, `tab`. Wer eine bestimmte
Tonspur lesen will, hat keinen Weg — das Menü wählt die **Untertitelspur**, nicht die Tonspur.
Gemessen am 2026-12-03: `cc_lang_pref`, `cc_load_policy` und `hl` im Aufruf änderten die
Tonspuren nicht (`docs/80`).

Ein Argument am Werkzeug ist der einzige Weg. Es steht im Schema, also zieht es Zeile 5 des
Paritätsartefakts — und damit alles, was an dieser Zeile hängt.

## Ziel

1. **`language` steht im Schema**, als optionales `{"type": "string"}`, hinter `maxChars` und
   vor `tab`.
2. **Der Refusal-Satz nennt es.** Er zählt die erlaubten Argumente auf und muss mitziehen.
3. **Das Handbuch nennt es**, sonst wird `every_manual_argument_shouldMatchTheToolSchema` rot.
4. **Zwei Prüfungen, zwei Seiten:** ein falscher Typ gehört zur Bridge (`-32602`), ein leerer
   Wert zur Extension (Wertebereich).
5. **Die Artefakte bleiben ziehbar**, und die Zahl in `docs/70` wird nachgezogen.

## Der Vertrag

**Das Argument.** `language`, optional, `{"type": "string"}`. Eingefügt **hinter `maxChars`,
vor `tab`** — die Reihenfolge geht in `declared_keys_of` und in Zeile 5 des Artefakts.

**Der Refusal-Satz**, wörtlich:

```
browser_transcript takes only `offset`, `maxChars`, `language` and `tab`.
```

Er wird zusätzlich gepinnt, und zwar an zwei Stellen mit verschiedener Kraft: Kriterium 7 prüft
ihn im Quelltext (dieselbe Form, die `docs/82` für die Beschreibung verworfen hat — dort trug
kein zweiter Zeuge), und `scripts/parity/expected/2-tools.txt:79` trägt ihn von Hand, den
Vergleich 2 durch den echten Prozess fährt. Die Artefaktzeile allein wäre die Klippe
(„Artefakt zieht sich selbst“).

**Die Handbuchzeile** in der Argumenttabelle (`help.rs:285–288`), wörtlich:

```
| `language` | no | an audio track by language code, e.g. `de` |
```

Sie ist die einzige Beschreibung des Arguments, die der Agent liest — die Werkzeugbeschreibung
bleibt unberührt (Non-goal).

**Typ und Leerwert.** Ein Wert, der kein String ist, lehnt die Bridge ab:
`has_declared_transcript_argument_types` (`tools.rs:988`) antwortet `-32602`. Ein leerer String
wird von der Extension abgelehnt — die Teilung steht in `tools.rs:890–891`: „the declared
*types* are the bridge's (`-32602`), the *ranges* are the extension's". (Ganz sauber ist die
Teilung nicht: `has_declared_tab_argument` (`:1084–1088`) prüft `tab ≥ 1`, also einen
Wertebereich. Diese Spec folgt der dokumentierten Regel, nicht der Ausnahme.) Die
Meldung, wörtlich:

```
language must not be empty.
```

Fehlercode `invalid_params` (Präzedenz `EMPTY_EVAL_CODE_MESSAGE`, `extension/bridge.js:471`,
mit `INVALID_PARAMS_CODE`, `:3864`). Geprüft wird **vor** dem Tab-Nachschlag, wie das Fenster
bei `read`: `readRequestParams` (`bridge.js:2215`) prüft, bevor `:2237–2242` den Tab holt — die nähere
Präzedenz liegt im Werkzeug selbst: `transcriptAgentTab` prüft `offset` und `maxChars` in
`:5328` **vor** dem Tab in `:5329`.
Sonst hinge „kein Lauf" an der Existenz eines Agenten-Tabs.

**Was dieses Inkrement nicht entscheidet.** Was `language` auswählt, welche Meldungen bei
mehreren oder keinen Treffern kommen und was `requestedLanguage` nennt: `docs/84`.

## Non-goals

- **Keine Auswahlregel.** Sie ist `docs/84`. Bis dahin nimmt das Werkzeug das Argument an und
  die Wahl ist offen — die beiden Inkremente werden in dieser Reihenfolge gebaut.
- **Keine Änderung an `BROWSER_TRANSCRIPT_DESCRIPTION`.** Ein Satz dort zöge Zeile 5 ein
  zweites Mal; der Vorrat steht in `docs/70:141` und `docs/77:310`.
- **Kein `tlang`.** Eine übersetzte Untertitelspur bleibt beim Menü.
- **Chromium zuerst nicht.**

## Touch boundary

| Datei | Änderung |
|---|---|
| `bridge-rs/src/mcp/tools.rs` | das `properties`-Literal in `tool_list()` (`:360–375`) — **das** ist das Schema, `language` hinter `maxChars`; `TRANSCRIPT_ARGUMENTS` (`:99`, die Aufrufseite) und die Kommentare `:98` („The three keys"), `:887–888` („the window (`offset`, `maxChars`), an optional `tab`") und `:986` („two keys fewer than `read`") ziehen mit; der Refusal-Satz (`:1327`); die Typprüfung (`:988`) |
| `bridge-rs/src/mcp/help.rs` | eine Zeile in der Argumenttabelle (`:285–288`) |
| `bridge-rs/tests/mcp.rs` | das Refusal-Literal (`:740`), das Schema-Literal (`:1264`), die Schlüsselliste (`:1274`), der bestehende Fall `:4397` um `"language": "de"` und beide Schlüssellisten (beweist, dass ein gültiger Wert die Allow-List passiert), ein Fall für den falschen Typ; das Byte-Gleichheits-Urteil (`:1359`) wird davon rot und zieht über die Artefaktzeile mit |
| `bridge-rs/tests/help_contract.rs` | der Handbuchzwang (`:478`) wird von selbst rot, bis die Zeile steht |
| `scripts/parity/expected/1-initialize-and-tools-list.txt` | Zeile 5, datierter Akt mit Betreiberfreigabe |
| `scripts/parity/expected/2-tools.txt` | Zeile 79 (der Refusal-Satz) |
| `extension/bridge.js` | Ablehnung des Leerwerts, Muster `EMPTY_EVAL_CODE_MESSAGE` (`:471`) |
| `test/extension.test.js` | ein Fall: leerer Wert |
| `docs/70-beschreibungen-statt-skill.md` | Kriterium 1 (`:141`) auf den neuen Wert, beide Zahlen auf einer Zeile |
| `docs/77-transkript-lesefenster.md` | `:310` (Reserve), datierter Nachtrag |
| `docs/76-chromium-socket.md` | Kriterium 6 (`:134`), datierter Nachtrag |
| `CHANGELOG.md` | eine Zeile in der obersten Sektion (`## [0.8.0]`; ein `[Unreleased]` gibt es dort nicht) |

**Alle Zeilenanker sind der Stand heute, vor `docs/79`, `docs/80` und `docs/82`.** Diese drei
bauen vorher und schreiben `extension/bridge.js` und `bridge-rs/tests/mcp.rs`; der Umsetzer
prüft jeden Anker vor dem Bau nach.

Nicht angefasst: `chromium/**`, `bridge-rs/src/hub.rs`, `BROWSER_TRANSCRIPT_DESCRIPTION`.

## Testing

1. **Der falsche Typ:** `language: 3` ⇒ `-32602`, wie bei jedem anderen Argument mit falschem
   Typ. Name: `mcp_toolsCallBrowserTranscript_withALanguageOfTheWrongType_shouldAnswerInvalidParams`
   (genau so, ohne Suffix; die schwächere Form ist Absicht — das Muster `mcp.rs:1953` heißt länger,
   `…AndReachNoExtension`, und prüft mehr. Die Präzedenz für die schwache Form ist `mcp.rs:3869`,
   `mcp_toolsCallBrowserEval_withANumericCode_shouldAnswerInvalidParams`).
2. **Der Leerwert, vor dem Tab-Nachschlag:** `language: ""` **ohne gespeicherten
   Agenten-Tab** ⇒ `invalid_params` mit `language must not be empty.` — nicht `There is no agent tab to read.`
   (`bridge.js:281`).
   Nur diese Lage entscheidet die Reihenfolge; mit gespeichertem Tab sind beide grün (Muster
   `test/extension.test.js:12654`, `focus_withAnUnexpectedParameterAndNoStoredAgentTab_
   shouldAnswerInvalidParamsBeforeResolvingTheTab`). Datei `test/extension.test.js`. Name:
   `transcript_withAnEmptyLanguage_shouldAnswerInvalidParamsBeforeResolvingTheTab`.
3. **Ein gültiger Wert passiert die Bridge:** der bestehende Fall
   `mcp_toolsCallBrowserTranscript_withAConnectedExtension_shouldReturnTheFieldsAsIndentedJsonText`
   (`mcp.rs:4397`) ruft mit `"language": "de"` und prüft **beide** Schlüssellisten
   (`request["params"]` und `keys_of`). Ohne diese Erweiterung bleiben alle Kriterien grün,
   während `TRANSCRIPT_ARGUMENTS` (`tools.rs:99`) jede legitime Anfrage mit „takes only …"
   abweist — die Typprüfung greift vorher, also bewacht Kriterium 1 nur eine Richtung. Datei
   `bridge-rs/tests/mcp.rs`.
4. **Die Schlüsselliste im Schema:** `mcp.rs:1274` vergleicht gegen ein **Literal**
   (`["offset", "maxChars", "tab"]`); er wird mit dem neuen Schlüssel rot und zieht mit.

## Acceptance criteria

1. **Ein gültiger Wert passiert die Bridge** — der Fall **und** sein Inhalt, weil der Fall schon
   heute grün ist und ohne `language` nichts beweist:
   `grep -o '"language": "de"' bridge-rs/tests/mcp.rs | wc -l` ⇒ `2` (die Aufrufargumente und
   die weitergegebene Parametermap — der Wert steht zweimal, weil er zweimal stehen muss;
   `grep -o` zählt Vorkommen, `grep -c` nur Zeilen),
   `grep -o '"offset", "maxChars", "language", "tab"' bridge-rs/tests/mcp.rs | wc -l` ⇒ `2`
   (`keys_of(&request["params"])` in `:4412` und `keys_of(&tools[12]…["properties"])` in
   `:1274` — das pinnt zusätzlich die Schemaordnung; mehr Vorkommen sind kein Fehler),
   und `cargo test … --test mcp -- --test-threads=1 2>&1 | grep -c 'mcp_toolsCallBrowserTranscript_withAConnectedExtension_shouldReturnTheFieldsAsIndentedJsonText ... ok'`
   ⇒ `1`. Bleibt `TRANSCRIPT_ARGUMENTS` bei drei Schlüsseln, weist `transcript_tool` (`tools.rs:897`)
   ab, es geht keine Anfrage an die Gegenstelle, und der Fall stirbt als Timeout in
   `mcp.rs:136` — rot, aber ohne Satz. Der Umsetzer soll das wissen.
2. **Der Typfall, grün:**
   `cargo test --manifest-path bridge-rs/Cargo.toml --test mcp -- --test-threads=1 2>&1 | grep -c 'mcp_toolsCallBrowserTranscript_withALanguageOfTheWrongType_shouldAnswerInvalidParams ... ok'`
   ⇒ `1`.
3. **Der Leerwert, grün:**
   `npm test 2>&1 | grep -cE '^ok [0-9]+ - transcript_withAnEmptyLanguage_shouldAnswerInvalidParamsBeforeResolvingTheTab'`
   ⇒ `1`; den Wortlaut (`language must not be empty.`) prüft der Fall selbst (Testing 2).
4. **Die Grenze hält, mit der Locale an der richtigen Stelle:**
   `LC_ALL=C.UTF-8 awk 'NR==5' scripts/parity/expected/1-initialize-and-tools-list.txt | LC_ALL=C.UTF-8 wc -m`
   ⇒ heute `8626`, nach `docs/82` `8681`, nach diesem Inkrement **`8710`** (8681 plus 29
   Zeichen für `,"language":{"type":"string"}`), unter 10 000. **Der Wert ist exakt `8710`.**
   Weicht der Bau ab, ist das ein Befund, kein Log-Vermerk: dann stimmt eine der beiden
   Annahmen nicht (Satzlänge aus `docs/82` oder die 29 Zeichen), und die Abweichung wird
   geprüft, bevor sie eingetragen wird.
5. **Die Parität hält:** `bash scripts/parity.sh --impl rust --check` ⇒ `7/7 wie erwartet`;
   `cargo test --manifest-path bridge-rs/Cargo.toml --test mcp -- --test-threads=1` ⇒ alle Fälle
   grün;
   `--test help_contract` ⇒ grün, weil `every_manual_argument_shouldMatchTheToolSchema`
   (`:478`) die Handbuchzeile erzwingt.
6. **`docs/70` ist nachgezogen:** Kriterium 1 dort nennt den Endwert **und** den Vorwert auf
   **einer** Zeile: `… ⇒ 8710 (vorher 8681 nach docs/82); die Zeile mit 8626 bleibt`. Daraus
   folgt
   `grep -o "8710" docs/70-beschreibungen-statt-skill.md | wc -l` ⇒ `1`, `grep -o "8681" … | wc -l`
   ⇒ `1` und `grep -c "8626" docs/70-beschreibungen-statt-skill.md` ⇒ `1` (der alte Stand
   bleibt, wie `docs/82` es verlangt). `grep -o` zählt Vorkommen, `grep -c` nur Zeilen — zwei
   Zahlen in einer Zeile wären mit `grep -c` nicht zu unterscheiden.
7. **Der Refusal-Satz steht im Quelltext, nicht nur im Artefakt:**
   `grep -cF 'takes only `offset`, `maxChars`, `language` and `tab`' bridge-rs/src/mcp/tools.rs`
   ⇒ `1`.
8. **Der Hub ist unberührt:**
   `git diff --name-only 4c48950 -- bridge-rs/src/hub.rs` ⇒ keine Ausgabe. (Die Bridge selbst
   ändert sich: diese Spec schreibt `tools.rs`.)
9. **Nichts anderes bewegt sich:** `npm test` ⇒ `# fail 0`, `# cancelled 0`; `npm run check`
   ⇒ Exit 0.

## Dev plan

1. **Schema und Texte.** `language` in `TRANSCRIPT_ARGUMENTS`, beide Kommentare, Refusal-Satz,
   Handbuchzeile, Literale in `bridge-rs/tests/mcp.rs`, beide Artefaktzeilen
   (Betreiberfreigabe). **Rot vorher, aber erst nach dem Schema-Eingriff und vor der
   Artefakt-Ziehung** — heute sind beide Befehle grün (`137 passed`, `7/7`):
   `… --test mcp -- --test-threads=1 2>&1 | grep -c 'mcp_toolsListIsByteIdentical ... FAILED'`
   ⇒ `1` in diesem Zwischenstand, `parity.sh --check` ⇒ nicht `7/7`. Proof danach: `7/7` und alle Fälle grün.
2. **Die Typprüfung.** Fall 1. Proof:
   `grep -c 'mcp_toolsCallBrowserTranscript_withALanguageOfTheWrongType_shouldAnswerInvalidParams ... FAILED'`
   ⇒ `1` vorher, `... ok` ⇒ `1` danach.
3. **Der Leerwert.** Ablehnung in `extension/bridge.js`, **vor** dem Tab-Nachschlag; Fall 2
   ohne gespeicherten Tab. Proof:
   `grep -cE '^not ok [0-9]+ - transcript_withAnEmptyLanguage_shouldAnswerInvalidParamsBeforeResolvingTheTab'`
   ⇒ `1` vorher, `^ok …` ⇒ `1` danach.
4. **Die Zahlen nachziehen.** `docs/70` (beide Zahlen auf einer Zeile), `docs/77:310`,
   `docs/76` Kriterium 6. Proof: Kriterium 6, 4.
5. **Abschluss.** Kriterien 1–9, `CHANGELOG.md`. Danach Orchestrator-Arbeit: `docs/70` bleibt
   ein datierter Nachtrag, `docs/README.md`, `status: active`, `## Review`, `## Log`.

## Bekannte Lücken (2026-12-03)

- **Das Argument tut noch nichts.** Bis `docs/84` gebaut ist, nimmt das Werkzeug `language` an
  und wählt keine Spur; die Inkremente werden in dieser Reihenfolge gebaut.
- **Beschreibung und Handbuch-`## Returns` nennen `language` nicht.** Das Handbuch bekommt nur
  die Tabellenzeile (erzwungen von `help_contract.rs:478`); die Beschreibung bleibt unberührt,
  weil ein Satz dort Zeile 5 ein zweites Mal zöge.
- **Die 29 Zeichen sind gezählt, nicht gemessen.** `,"language":{"type":"string"}` — der Bau
  misst den echten Wert.
- **Chromium bleibt zurück.**

## Open questions

Keine.

## Amendments to previous spec docs

| Spec | Stelle | Steht dort | Wird zu |
|---|---|---|---|
| `docs/70-beschreibungen-statt-skill.md` | Kriterium 1 (`:141`) | Zeile 5 ⇒ `8681` (nach `docs/82`) | `8710 (vorher 8681 nach docs/82); die Zeile mit 8626 bleibt` auf einer Zeile, datierter Nachtrag |
| `docs/77-transkript-lesefenster.md` | `:310` | „1 374 / 1 409 Zeichen Luft“, nach `docs/82` schon `1 319 / 1 354` | `1 290` für Zeile 5 und `1 325` für die Hülle, datierter Nachtrag |
| `docs/76-chromium-socket.md` | Kriterium 6 (`:134`) | `# pass 646`, nach `docs/79` und `docs/80` schon `652` | `653` (ein npm-Fall aus diesem Inkrement), datierter Nachtrag |
| `docs/32-transkript-werkzeug.md` | `:307–308` und Testing (`:217`) | „**Die Parametermenge steht fest.** `tab` (optional, wie bei `read`), `offset`, `maxChars`; `additionalProperties:false`“ | vier Schlüssel, `language` hinter `maxChars`; `docs/32` Teil 2 erweitert die Antwort, `docs/83` erweitert den Aufruf |

## Review

Die Rundenzählung hier beginnt mit der Teilung; die Commits zählen ab dem Gesamtdokument
weiter. Runde 1 in dieser Tabelle ist Commit „Runde 11".

| Runde | Datum | Urteil | Grund |
|---|---|---|---|
| 1 | 2026-12-03 | im Review | Neu geschnitten: das Gesamtdokument hatte in zehn Runden sechsmal blockiert. Dieses Inkrement enthält nur Schema, Refusal, Handbuch und Artefakte |
| 2 | 2026-12-03 | `nicht bestanden` | die Boundary zeigte auf `TRANSCRIPT_ARGUMENTS` (Aufrufseite) statt auf das `properties`-Literal in `tool_list()`; Handbuchzeile ohne Wortlaut; `grep -c` zählt Zeilen, nicht Vorkommen; der `8626`-Bestand war unbewacht; Anker-Prämisse falsch |
| 3 | 2026-12-03 | im Review | Befunde aus Runde 2 eingearbeitet |
| 4 | 2026-12-03 | `nicht bestanden` | Kriterium 3 („der gemessene Wert zählt") widersprach Kriterium 5 (`8710` exakt); der Vertragssatz „vor dem Tab-Nachschlag" war durch keinen Fall entscheidbar |
| 5 | 2026-12-03 | im Review | Befunde aus Runde 4 eingearbeitet |
| 6 | 2026-12-03 | `nicht bestanden` | kein Kriterium bewies, dass ein **gültiger** `language`-Wert die Bridge passiert; das Zitat `bridge.js:3855–3856` belegte „Typen vs. Wertebereiche" nicht |
| 7 | 2026-12-03 | `nicht bestanden` | Kriterium 1 entschied seine zweite Hälfte nicht (der Fall ist heute schon grün), Dev-Plan-Stufe 4 zeigte auf die falschen Kriterien, das Zitat war weiter das alte, die Review-Tabelle war verknotet |
| 8 | 2026-12-03 | `nicht bestanden` | Kriterium 1 verlangte `1`, wo ein korrekter Bau `2` liefert (der Wert steht in den Aufrufargumenten und in der Parametermap); der Runde-7-Befund zur Review-Tabelle war nicht behoben, sondern als zweite Tabelle in den Dev-Plan gerutscht; `docs/32` (aktiv) schreibt die Parametermenge fest und fehlte in den Amendments |
| 9 | 2026-12-03 | im Review | Befunde aus Runde 8 eingearbeitet |
| 10 | 2026-12-03 | **`bestanden`** | alle drei Blocker belegt erledigt, vierzig Anker nachgeschlagen; Kriterium 6 und die Rundenzählung in einem Zug nachgezogen |
| 11 | 2026-12-03 | gebaut und abgenommen | beide Orte in `tools.rs` (Schema und Allow-List), Refusal-Satz, Handbuchzeile, beide Artefaktzeilen aus dem gebauten Code; `--test mcp` 138 → 139, Zeile 5 `8681` → `8710`, `npm test` 653; vier Mutantenproben (Allow-List, Typ, Leerwert, Reihenfolge) |

## Log

- **2026-12-03, angelegt.** Geteilt nach `CONTRIBUTING.md`, Schritt 4: der sechste Block am
  Gesamtdokument war das Signal. Schnitt nach der Naht, die der Prüfer genannt hat —
  „Schema/Artefakt" hier, „Wahl/Meldungen" in `docs/84`. Der Schnitt folgt der Arbeit: dieses
  Inkrement zieht Zeile 5 und beide Artefakte, das andere keine Zeile davon.

- **2026-12-03, Runde 8 eingearbeitet.** Kriterium 1 verlangt jetzt `2` statt `1` — der Wert
  steht in den Aufrufargumenten und in der Parametermap, weil er zweimal stehen muss. Mehr
  Vorkommen sind kein Fehler; der Satz sagt das. Der Runde-7-Befund zur Review-Tabelle ist
  diesmal wirklich erledigt (acht Zeilen, aufsteigend, eine je Runde). Neu in den Amendments:
  `docs/32` („Die Parametermenge steht fest"), weil diese Spec sie von drei auf vier Schlüssel
  erweitert. Dazu die vier Nits: die Präzedenz für die schwache Typfall-Form ist `mcp.rs:3869`,
  der Agenten-Tab-Satz heißt `There is no agent tab to read.`, das Zitat steht auf `:890–891`,
  und Kriterium 1 zählt Schlüssellisten als Untergrenze.

- **2026-12-03, gebaut und abgenommen.** `language` steht im `properties`-Literal von
  `tool_list()` **und** in `TRANSCRIPT_ARGUMENTS` — der erste Ort ist das Schema, der zweite
  die Allow-List; wer nur einen zieht, hat entweder ein Argument, das alle Kriterien grün
  lässt, oder eins, das jede legitime Anfrage abweist. Dazu Refusal-Satz, Handbuchzeile,
  `-32602` für den falschen Typ, `invalid_params` für den Leerwert (geprüft vor dem
  Tab-Nachschlag). Beide Artefaktzeilen aus dem gebauten Code. `cargo test --test mcp`
  138 → **139**, `npm test` **653**, Zeile 5 `LC_ALL=C.UTF-8 awk 'NR==5' … | wc -m` ⇒
  **8710**, `parity --check` `7/7`. Vier Mutantenproben: Allow-List zurück ⇒ Timeout in
  `tests/mcp.rs:136`; Typ-Prüfung weg ⇒ 1 fail; Leerwert-Prüfung weg bzw. hinter den
  Tab-Nachschlag ⇒ der Fall wird rot. **Abweichung:** die drei Zahlen in `docs/70` stehen auf
  **einer** Zeile (`8710`, `8681`, `8626`), weil ein zusätzlicher `8626`-Satz im Nachtrag
  `grep -c` auf `2` gebracht hätte; `8510` steht im datierten Nachtrag.
  **Betreiberfreigabe für den datierten Akt lag vor.**
