---
description: Die Werkzeugbeschreibung und das Handbuch von browser_transcript sagen, dass eine Untertitelspur eingeschaltet sein muss — samt Artefaktzeile und dem Nachtrag zu docs/70.
status: active
---

# Die Beschreibung nennt die Bedingung

Zweiter Teil der Teilung aus `docs/79`. Dort steht die Meldung; hier steht der Text, der
**vor** dem Aufruf hilft. Der Unterschied ist die Reichweite: dieser Teil berührt das
eingefrorene `tools/list`-Artefakt, der andere nicht.

## Anlass

`browser_transcript` scheitert ohne eingeschaltete Untertitelspur mit einer Meldung, die
nach einem Werkzeugfehler klingt (`docs/79`). Wer die Beschreibung liest, soll es vorher
wissen.

Gemessen am 2026-12-03 (`docs/79`): ohne Spur viermal dieselbe Meldung, mit Spur `de`,
19 777 Zeichen. Die Beschreibung nennt die Bedingung heute nicht:
`BROWSER_TRANSCRIPT_DESCRIPTION` (`bridge-rs/src/mcp/tools.rs:443`) hat fünf Sätze; Satz 1
nennt die Untertitelspur, aber **keiner** nennt die Bedingung: eingeschaltet.

## Ziel

1. **Die Beschreibung sagt die Bedingung**, in einem eigenen Satz am Ende, damit kein
   bestehender Satz wandert.
2. **Das Handbuch sagt dasselbe.** `TRANSCRIPT` (`bridge-rs/src/mcp/help.rs:279`) bekommt
   denselben Hinweis; `docs/77:72–74` erlaubt beide Dateien in einer Boundary, und `docs/77`
   verlangt sie in `## Testing` als Paar.
3. **Die Artefakte bleiben ziehbar.** Zeile 5 von `1-initialize-and-tools-list.txt` und das
   Literal in `bridge-rs/tests/mcp.rs` wachsen zusammen mit der Beschreibung.

## Der Vertrag

**Der Satz, wörtlich:**

```
The player needs a subtitle track that is switched on.
```

54 Zeichen. Er hängt am Ende der fünf Sätze, getrennt durch ein Leerzeichen: Zeile 5 des
Artefakts wandert von **8 626** auf **8 681** Zeichen.

**Das Handbuch.** `TRANSCRIPT` bekommt denselben Satz in `## Purpose`. Der Abschnitt hat
heute einen Satz.

**Die Grenze.** `tools/list` bleibt unter 10 000 (`docs/71`). 8 681 ist die Zahl, die
gemessen wird.

## Non-goals

- **Keine Meldung.** Die steht in `docs/79`.
- **Kein neues Argument.** Das ist `docs/83`.
- **Keine Umformulierung der fünf Sätze.** Sie bleiben Wort für Wort, auch der zu `maxChars`,
  den `help_contract.rs:700` bewacht.

## Touch boundary

| Datei | Änderung |
|---|---|
| `bridge-rs/src/mcp/tools.rs` | ein Satz an `BROWSER_TRANSCRIPT_DESCRIPTION` (`:443`) |
| `bridge-rs/src/mcp/help.rs` | ein Satz in `TRANSCRIPT`, `## Purpose` (`:279`) |
| `bridge-rs/tests/mcp.rs` | das Literal `TRANSCRIPT_TOOL_DESCRIPTION` (`:724`), die Assertion darauf (`:1261`) und der neue Fall `transcriptDescription_shouldNameTheSubtitleCondition` |
| `bridge-rs/tests/help_contract.rs` | ein Fall für den Satz im Handbuch |
| `scripts/parity/expected/1-initialize-and-tools-list.txt` | Zeile 5, datierter Akt mit Betreiberfreigabe (`docs/77:74`, `:220`) |
| `docs/70-beschreibungen-statt-skill.md` | Kriterium 1 (`:141`) zieht auf die neue Zahl — datierter Nachtrag, wie `docs/77` es für sich selbst getan hat |
| `docs/77-transkript-lesefenster.md` | `:310` (Reserve-Zahl) und `:113` (Fallzahl), datierte Nachträge |
| `CHANGELOG.md` | eine Zeile unter `[Unreleased]` |

Nicht angefasst: `extension/**`, `chromium/**`, `bridge-rs/src/hub.rs`.

## Testing

1. **Der Satz steht in der Beschreibung** — als Fall, nicht als Grep:
   `bridge-rs/tests/mcp.rs` prüft `TRANSCRIPT_TOOL_DESCRIPTION.contains("The player needs a
   subtitle track that is switched on.")`. Name:
   `transcriptDescription_shouldNameTheSubtitleCondition`. Zusammen mit der Assertion
   `mcp.rs:1261` (Kriterium 5) schließt das die Lücke, die ein Kommentar offen ließe.
2. **Der Satz steht im Handbuch:** `cargo test --manifest-path bridge-rs/Cargo.toml
   --test help_contract` trägt einen neuen Fall, der prüft, dass `TRANSCRIPT` den Satz genau
   einmal enthält. Name: `transcriptManual_shouldNameTheSubtitleCondition`.
3. **Der bestehende Wächter bleibt:**
   `transcriptManual_shouldSayThatCharsCanExceedMaxChars` (`:685`) prüft, dass der
   `maxChars`-Satz genau einmal vorkommt — der Anhang am Ende kann ihn nicht kippen.

## Acceptance criteria

1. **Der Satz steht in der Beschreibung, als Fall:**
   `cargo test --manifest-path bridge-rs/Cargo.toml --test mcp 2>&1 | grep -c 'transcriptDescription_shouldNameTheSubtitleCondition ... ok'`
   ⇒ heute `0`, nach dem Bau `1`. Ohne diesen Fall wäre jede 55-Zeichen-Änderung grün, und
   `mcp_toolsListIsByteIdentical` vergliche das Literal mit einem Artefakt, das derselbe
   Schritt zieht — also mit sich selbst.
2. **Das Handbuch nennt die Bedingung:**
   `cargo test --manifest-path bridge-rs/Cargo.toml --test help_contract 2>&1 | grep -c 'transcriptManual_shouldNameTheSubtitleCondition ... ok'`
   ⇒ `1`.
3. **Der alte Wächter bleibt grün:**
   `cargo test --manifest-path bridge-rs/Cargo.toml --test help_contract 2>&1 | grep -c 'transcriptManual_shouldSayThatCharsCanExceedMaxChars ... ok'`
   ⇒ `1`.
4. **Die Grenze hält, mit der Locale an der richtigen Stelle**
   (`docs/77:263` dokumentiert die Falle):
   `LC_ALL=C.UTF-8 awk 'NR==5' scripts/parity/expected/1-initialize-and-tools-list.txt | LC_ALL=C.UTF-8 wc -m`
   ⇒ heute `8626`, nach diesem Inkrement `8681` (Stand nach dem Bau; `docs/83` hebt ihn
   später auf `8710`), kleiner als 10 000.
5. **Die Parität hält:** `bash scripts/parity.sh --impl rust --check` ⇒ `7/7 wie erwartet`;
   `cargo test --manifest-path bridge-rs/Cargo.toml --test mcp` ⇒ alle Fälle grün.
6. **`docs/70` ist nachgezogen:** Kriterium 1 dort nennt `8681`
   (`grep -c "8681" docs/70-beschreibungen-statt-skill.md` ⇒ `1`). **Der Nachtrag ergänzt, er
   ersetzt nicht:** die Zeile mit `8626` bleibt als datierter Stand stehen (Präzedenz
   `docs/77:75`), sonst wäre dieses Kriterium ab `docs/83` dauerhaft rot. **Reihenfolge:**
   dieses Inkrement zuerst, `docs/83` danach.
7. **Nichts anderes bewegt sich:** `npm test` ⇒ `# fail 0`, `# cancelled 0`; `npm run check`
   ⇒ Exit 0.

## Dev plan

1. **Die Beschreibung.** Erst den Fall `transcriptDescription_shouldNameTheSubtitleCondition`
   schreiben und rot sehen (`cargo test … --test mcp 2>&1 | grep -c 'transcriptDescription_shouldNameTheSubtitleCondition ... FAILED'`
   ⇒ `1`), dann den Satz anhängen, `TRANSCRIPT_TOOL_DESCRIPTION` (`mcp.rs:724`) und die
   Assertion (`:1261`) ziehen, Zeile 5 des Artefakts neu erzeugen (Betreiberfreigabe).
   Proof: `mcp_toolsListIsByteIdentical` rot vorher (`cargo test … --test mcp 2>&1 | grep -c
   'mcp_toolsListIsByteIdentical ... FAILED'` ⇒ `1` vor der Artefakt-Ziehung), grün danach.
2. **Das Handbuch.** Satz in `TRANSCRIPT`, Fall
   `transcriptManual_shouldNameTheSubtitleCondition` zuerst schreiben und rot sehen. Proof:
   `grep -c 'transcriptManual_shouldNameTheSubtitleCondition ... ok'` ⇒ `0` vorher, `1` danach.
3. **`docs/70` nachziehen.** Kriterium 1 auf `8681`, mit Datum. Proof: Kriterium 6.
4. **Abschluss.** Kriterien 1–7, `CHANGELOG.md`. Danach Orchestrator-Arbeit: `docs/70`
   bleibt ein datierter Nachtrag, `docs/README.md`, `status: active`, `## Review`, `## Log`.

## Bekannte Lücken (2026-12-03)

- **Ein Satz in der Beschreibung ist keine Erziehung.** Wer sie nicht liest, sieht erst die
  Meldung aus `docs/79`.
- **Die Zeichenzahl ist eine Reserve, kein Ziel.** 8 681 von 10 000 lässt 1 319 Zeichen.
  `docs/77:310` nennt für seinen Stand „1 374 / 1 409 Zeichen Luft“ — nach diesem Inkrement
  sind es weniger; der Nachtrag steht in den Amendments.
- **Das Artefakt ist eingefroren.** Ohne Betreiberfreigabe bleibt die Ziehung liegen und die
  Spec ist nicht abgenommen.

## Open questions

Keine.

## Amendments to previous spec docs

| Spec | Stelle | Steht dort | Wird zu |
|---|---|---|---|
| `docs/70-beschreibungen-statt-skill.md` | Kriterium 1 (`:141`) | Zeile 5 ⇒ `8626` | Zeile 5 ⇒ `8681`, datierter Nachtrag (Präzedenz: `docs/77:75`) |
| `docs/77-transkript-lesefenster.md` | `:310` | „1 374 / 1 409 Zeichen Luft“ | dieselbe Stelle mit kleinerer Reserve, datierter Nachtrag |
| `docs/77-transkript-lesefenster.md` | Kriterium 4 (`:113`) | `--test help_contract` ⇒ `6 passed` | `⇒ 7 passed` (der neue Handbuch-Fall), datierter Nachtrag |

## Review

| Runde | Datum | Urteil | Grund |
|---|---|---|---|
| 1 | 2026-12-03 | im Review | Neu geschnitten aus `docs/79` nach dem dritten Block |
| 2 | 2026-12-03 | `nicht bestanden` | Boundary erlaubte `docs/77`/`docs/76` nicht; die `docs/70`-Kette wäre ab `docs/83` dauerhaft rot; der Anlass-Satz war falsch (Satz 1 nennt die Untertitelspur); `grep -cF` über die ganze Datei fängt auch Kommentare |
| 3 | 2026-12-03 | im Review | Runde-5-Befunde eingearbeitet |
| 4 | 2026-12-03 | `nicht bestanden` | Stufe 3 zeigte auf Kriterium 5 statt 6, Stufe 4 sagte „Kriterien 1–6" bei sieben; der neue `help_contract`-Fall macht `docs/77` Kriterium 4 (`6 passed`) rot, ohne Amendments-Zeile |
| 5 | 2026-12-03 | im Review | Runde-6-Befunde eingearbeitet |
| 6 | 2026-12-03 | **`bestanden`** | Runde-6-Befunde erledigt und gemessen; nur Nits |
| 7 | 2026-12-03 | gebaut und abgenommen | Satz in Beschreibung und Handbuch, Literal und Artefaktzeile gezogen; `cargo test --test mcp` 137 → 138, `--test help_contract` 6 → 7; Zeile 5 `8626` → `8681`; Rot-Beweise in beiden Hälften des neuen Falls |

## Log

- **2026-12-03, angelegt.** Der Satz kostet 54 Zeichen plus ein Leerzeichen; Zeile 5 wandert
  von 8 626 auf 8 681. Die Arbeit an Beschreibung, Handbuch, Artefakt und `docs/70` war der
  Teil von `docs/79`, der das Gate dreimal blockiert hat; hier ist sie allein.

- **2026-12-03, Kriterien verschlankt.** Kriterium 1 war ein `grep` über `tools.rs` (und ein
  Kommentar hätte es erfüllt). Jetzt ist es ein Fall:
  `transcriptDescription_shouldNameTheSubtitleCondition` in `bridge-rs/tests/mcp.rs`, der die
  Beschreibung liest. Der Bau sieht ihn zuerst rot.

- **2026-12-03, gebaut und abgenommen.** Der Satz steht am Ende von
  `BROWSER_TRANSCRIPT_DESCRIPTION` und im `## Purpose` des Handbuchs. Zwei neue Fälle
  (`transcriptDescription_shouldNameTheSubtitleCondition`, `transcriptManual_shouldNameTheSubtitleCondition`),
  beide zuerst rot gesehen; der erste prüft Literal **und** gelieferte `tools/list`-Fassung,
  beide Hälften beißen (Mutantenprobe). `cargo test --test mcp` 137 → **138**,
  `--test help_contract` 6 → **7**; `npm test` **652**, `# fail 0`; Zeile 5
  `LC_ALL=C.UTF-8 awk 'NR==5' … | LC_ALL=C.UTF-8 wc -m` ⇒ **8681**; `parity --check` `7/7`.
  Das Artefakt wurde **aus dem gebauten Code** erzeugt (`--check --only 1 --keep`, Zeile 5 aus
  `probe-1.txt`), nicht von Hand; ein `--record` gibt es seit `docs/78` nicht mehr.
  `docs/70` trägt `8681`, die `8626`-Zeile bleibt. **Betreiberfreigabe für den datierten Akt
  lag vor.**
