---
description: Ein language-Argument für browser_transcript wählt die Tonspur, und deliveredLanguage zeigt, was wirklich geliefert wurde. Zweiter Teil der Teilung aus docs/80.
status: proposed
---

# Die Sprache wird gewählt

Zweiter Teil der Teilung aus `docs/80`. Dort steht die automatische Erkennung; hier steht das
Argument, das der Aufrufer setzt. Der Unterschied ist die Reichweite: dieser Teil ändert das
Schema von `browser_transcript` und damit zwei eingefrorene Artefakte.

## Anlass

`<video-8-spuren>` trägt acht Tonspuren (`docs/80`). Nach `docs/80` wird die Originalspur
erkannt — aber wer die **deutsche** Dub-Spur lesen will, hat keinen Weg. Das Menü wählt die
Untertitelspur, nicht die Tonspur.

**Gemessen am 2026-12-03:** `cc_lang_pref`, `cc_load_policy` und `hl` im Aufruf änderten die
Tonspuren nicht. Es braucht ein Argument am Werkzeug.

**Die zweite Hälfte des Problems.** Der Audiotrack allein entscheidet die Antwort nicht:
`transcriptTargetTrackOf` (`extension/bridge.js:5082`) liest
`originalAudio.defaultCaptionTrackIndex` und greift ohne Index auf die englische Spur zurück.
Ein `language`, das nur den Audiotrack wählt, kann also Englisch liefern, ohne dass es jemand
merkt. Deshalb gehört `deliveredLanguage` in den Vertrag, nicht nur in die Antwort.

## Ziel

1. **Der Aufrufer nennt die Sprache.** `language` wählt die Tonspur; ohne das Argument bleibt
   es bei `docs/80`.
2. **Die Antwort zeigt, was kam.** `deliveredLanguage` nennt die gelieferte Sprache; weicht
   sie von `language` ab, ist das sichtbar.
3. **Das Schema bleibt ehrlich.** Typ `string`, Leerwert abgelehnt, gespiegelter Wert
   gekürzt.
4. **Der Betreiber belegt es.** Kriterium 6.

## Der Vertrag

**Das Argument.** `language`, optional, `{"type": "string"}`. Formen: `de`, `en`, `en-US`,
`pt-BR`. Vergleich ohne Rücksicht auf Groß- und Kleinschreibung, und zwar auf **ganze
Subtags**: `de` trifft `de-DE.10` und `de-AT.10`, aber nicht `id.10`; `en-US` trifft
`en-US.4`; `i` trifft nichts, weil kein Sprachcode `i` ist.

**Typ und Leerwert.** Ein Wert, der kein String ist, wird von
`has_declared_transcript_argument_types` (`bridge-rs/src/mcp/tools.rs:988`) abgelehnt. Ein
leerer String ebenfalls — er nennt keine Sprache. Beide Wege brauchen einen Fall, weil das
Schema `type: string` zusagt und `mcp.rs:1274` verlangt, dass keine Seite großzügiger ist als
die andere.

**Die Wahl.** Kandidaten sind die Spuren, deren Sprachcode passt.

1. Genau eine ⇒ diese.
2. Mehrere ⇒ die Originalspur-Erkennung aus `docs/80`. **Wirft `docs/80` eine Ablehnung,
ersetzt die Sprachmeldung sie:** bei `de-DE.10` und `de-AT.10` fände die Erkennung keinen
Kandidaten („no audio track without the dub suffix .3 or .10“); hier steht dann „The tracks
of the language de are not unambiguous (de-AT.10, de-DE.10)“.
3. Keine ⇒ Ablehnung mit den bekannten Sprachen.

**Die Meldungen, wörtlich.** Keine Spur passt (der eingesetzte Wert wird auf **40 Zeichen**
gekürzt — gewählt, nicht gemessen, damit eine Aufrufer-Eingabe nicht ungekürzt zurückkommt):

```
No track matches the language "xx". The video carries: de-DE, en-US, es-US, fr-FR, hi, id, it, pt-BR.
```

Mehrere Spuren derselben Sprache:

```
The tracks of the language "de" are not unambiguous (de-AT.10, de-DE.10).
```

Der Sprachcode in der Liste ist der Teil vor dem Punkt (`de-DE.10` ⇒ `de-DE`), doppelte
Namen einmal.

**Was `requestedLanguage` nennt.** Bei gesetztem `language` nennt das Feld den Sprachcode der
**gewählten Tonspur**, nicht den der Untertitelspur. Ohne `language` bleibt es, wie es ist.

**Die gelieferte Sprache.** `deliveredLanguage` nennt weiter die Sprache der gelesenen
Datei. Weicht sie von `language` ab, bleibt der Lauf gültig — die Antwort ist dann die
Wahrheit über eine andere Spur, und der Betreiber sieht es am Feld.

## Non-goals

- **Keine Spracherkennung.** Das Werkzeug rät die Sprache des Betreibers nicht.
- **Kein `tlang`.** Eine übersetzte *Untertitelspur* bleibt beim Menü; das ist Zuwachs.
- **Keine Änderung an der Erkennung.** Die steht in `docs/80`.

## Touch boundary

| Datei | Änderung |
|---|---|
| `bridge-rs/src/mcp/tools.rs` | `TRANSCRIPT_ARGUMENTS` (`:99`) um `language`; der Refusal-Satz („takes only `offset`, `maxChars` and `tab`", `:1327`); die Typprüfung (`:988`) |
| `bridge-rs/src/mcp/help.rs` | eine Zeile in der Argumenttabelle (`:285–288`) |
| `bridge-rs/tests/mcp.rs` | das Refusal-Literal (`:740`), das Schema-Literal (`:1264`), die Schlüsselliste (`:1274`), das Byte-Gleichheits-Urteil (`:1359`) |
| `scripts/parity/expected/1-initialize-and-tools-list.txt` | Zeile 5 (Schema), datierter Akt mit Betreiberfreigabe |
| `scripts/parity/expected/2-tools.txt` | Zeile 79 (der Refusal-Satz) |
| `extension/bridge.js` | die Wahl mit `language` und die beiden Meldungen |
| `extension/bridge.js` | Prüfung von `language` (Typ, Leerwert) nach dem Muster von `windowParamsOf` |
| `test/extension.test.js` | sieben Fälle |
| `docs/70-beschreibungen-statt-skill.md` | Kriterium 1 (`:141`) auf die neue Zeichenzahl |
| `CHANGELOG.md` | eine Zeile unter `[Unreleased]` |

Nicht angefasst: `chromium/**`, `bridge-rs/src/hub.rs`.

## Testing

1. **Das Argument wählt:** Modell mit `de-DE.10, en-US.4, fr-FR.10`, `language: "fr"` ⇒ der
   Lauf liest die französische Spur (`requestedLanguage: "fr-FR"`). Name:
   `transcript_withALanguage_shouldPickThatTrack`.
2. **Die Antwort nennt das Gelieferte:** dasselbe Modell, `language: "fr"`, der Audiotrack
   trägt `defaultCaptionTrackIndex` auf die französische Spur ⇒ `deliveredLanguage: "fr"`;
   ohne Index ⇒ `deliveredLanguage: "en"`. Name:
   `transcript_withALanguage_shouldReportTheDeliveredLanguage`.
3. **Zwei Spuren derselben Sprache:** `de-DE.10` und `de-AT.10`, `language: "de"` ⇒ Ablehnung
   mit beiden. Name: `transcript_withTwoMatchingTracks_shouldRefuseAndNameThem`.
4. **Eine unbekannte Sprache:** `language: "xx"` ⇒ Ablehnung mit der Sprachliste. Name:
   `transcript_withAnUnknownLanguage_shouldNameTheKnownOnes`.
5. **Der Leerwert:** `language: ""` ⇒ Ablehnung, kein Lauf. Name:
   `transcript_withAnEmptyLanguage_shouldRefuse`.
6. **Ein Nicht-String:** `language: 3` ⇒ die Schemaprüfung lehnt ab. Name:
   `transcript_withANonStringLanguage_shouldRefuse`.
7. **Die Kürzung:** `language` mit 60 Zeichen, kein Treffer ⇒ die Meldung spiegelt höchstens
   40 Zeichen. Name: `transcript_withALongLanguage_shouldShortenItInTheMessage`.

## Acceptance criteria

1. **Fünf Laufzeitfälle, grün:**
   `npm test 2>&1 | grep -cE '^ok [0-9]+ - transcript_with(ALanguage_shouldPickThatTrack|ALanguage_shouldReportTheDeliveredLanguage|TwoMatchingTracks_shouldRefuseAndNameThem|AnUnknownLanguage_shouldNameTheKnownOnes|AnEmptyLanguage_shouldRefuse)'`
   ⇒ `5`; dazu Kriterium 2 ⇒ `1`, zusammen **sechs** Fälle.
2. **Der Typfall, grün:**
   `npm test 2>&1 | grep -cE '^ok [0-9]+ - transcript_withANonStringLanguage_shouldRefuse'`
   ⇒ `1`. Der Fall läuft in `test/extension.test.js`, weil die Bridge das Argument vor dem
   Draht prüft.
3. **Die Grenze hält, mit der Locale an der richtigen Stelle:**
   `LC_ALL=C.UTF-8 awk 'NR==5' scripts/parity/expected/1-initialize-and-tools-list.txt | LC_ALL=C.UTF-8 wc -m`
   ⇒ `8681` nach `docs/82`, nach diesem Inkrement `8710` (gemessener Wert zählt, Abweichung in
   den Log), unter 10 000.
4. **Die Parität hält:** `bash scripts/parity.sh --impl rust --check` ⇒ `7/7 wie erwartet`;
   `cargo test --manifest-path bridge-rs/Cargo.toml --test mcp` ⇒ alle Fälle grün; dazu
   `--test help_contract` ⇒ grün, weil `every_manual_argument_shouldMatchTheToolSchema`
   (`help_contract.rs:478`) die Handbuchzeile erzwingt.
5. **`docs/70` ist nachgezogen:** Kriterium 1 dort nennt den Endwert.
   `grep -c "8710" docs/70-beschreibungen-statt-skill.md` ⇒ `1`.
   **Reihenfolge:** `docs/82` zieht die Zeile zuerst auf `8681`, dieses Inkrement danach auf
   `8710` (8681 plus 29 Zeichen für `,"language":{"type":"string"}`). Der Bau misst den
   echten Wert; weicht er ab, steht der gemessene im Log und in dieser Zeile.
6. **Der Live-Beleg (Betreiber):** `<video-8-spuren>` mit `language: "de"` ⇒ Text **und**
   `deliveredLanguage: "de"`. Weicht das Feld ab, blockiert der Befund die Abnahme und
   gehört in den Log — er ist der Beweis, dass `language` bis zur gelieferten Spur trägt.
7. **Die Kürzung:**
   `npm test 2>&1 | grep -cE '^ok [0-9]+ - transcript_withALongLanguage_shouldShortenItInTheMessage'`
   ⇒ `1`.
8. **Die Bridge ist unberührt:**
   `git diff --name-only 4c48950 -- bridge-rs/src/hub.rs` ⇒ keine Ausgabe.
9. **Nichts anderes bewegt sich:** `npm test` ⇒ `# fail 0`, `# cancelled 0`; `npm run check`
   ⇒ Exit 0.

## Dev plan

1. **Schema und Texte.** `language` in `TRANSCRIPT_ARGUMENTS`, Refusal-Satz, Zeile in der
   Argumenttabelle, Literale in `bridge-rs/tests/mcp.rs`, beide Artefaktzeilen
   (Betreiberfreigabe). **Rot vorher:** `cargo test --manifest-path bridge-rs/Cargo.toml
   --test mcp 2>&1 | grep -c 'mcp_toolsListIsByteIdentical ... FAILED'` ⇒ `1`, und
   `bash scripts/parity.sh --impl rust --check` ⇒ nicht `7/7`. Proof danach: `7/7` und alle
   `mcp`-Fälle grün.
2. **Die Wahl.** `language` durchreichen, die beiden Meldungen, Sprachcode-Ableitung
   (`de-DE.10` ⇒ `de-DE`, doppelt einmal). Fälle 1, 3, 4, 5 zuerst rot. Proof: `^not ok` ⇒
   `1` je Fall vorher.
3. **Das Gelieferte.** Fall 2, mit und ohne `defaultCaptionTrackIndex`. Proof: `^not ok` ⇒
   `1` vorher (heute prüft niemand `deliveredLanguage` gegen `language`).
4. **Die Typprüfung.** Fall 6. Proof: `^not ok`/`FAILED` ⇒ `1` vorher.
5. **Der Live-Beleg.** `<video-8-spuren>` mit `language: "de"`, Wert in den Log.
7. **Abschluss.** Kriterien 1–9, `CHANGELOG.md`. Danach Orchestrator-Arbeit: `docs/70`
   (datierter Nachtrag), `docs/README.md`, `status: active`, `## Review`, `## Log`.

## Bekannte Lücken (2026-12-03)

- **Die 40 Zeichen sind gewählt, nicht gemessen** (wie `TRANSCRIPT_CAPTION_WIRE_LIMIT` in
  `docs/34`). Fall 7 prüft, dass gekürzt wird, und dass die Kürzung bei 40 endet.
- **`language` wählt die Tonspur, nicht die Untertitelsprache.** Wer eine übersetzte
  Untertitelspur will, hat weiter nur das Menü.
- **Weicht `deliveredLanguage` ab, ist der Lauf trotzdem grün.** Das ist Absicht: die Antwort
  zeigt die Wahrheit, statt zu raten.
- **Chromium bleibt zurück,** bis ein eigenes Inkrement nachzieht.
- **Die Reserve in `docs/77:310`** sinkt mit: nach `docs/82` 1 319 Zeichen, nach diesem
  Inkrement 1 290. Der Nachtrag steht in den Amendments.

## Open questions

Keine.

## Amendments to previous spec docs

| Spec | Stelle | Steht dort | Wird zu |
|---|---|---|---|
| `docs/70-beschreibungen-statt-skill.md` | Kriterium 1 (`:141`) | Zeile 5 ⇒ fester Wert | Zeile 5 ⇒ neue Zahl, datierter Nachtrag |
| `docs/76-chromium-socket.md` | Kriterium 6 (`:134`) | `# pass 646` | `# pass 658` (sieben Fälle aus diesem Inkrement, nach `docs/79`, `docs/82` und `docs/80`), datierter Nachtrag |

## Review

| Runde | Datum | Urteil | Grund |
|---|---|---|---|
| 1 | 2026-12-03 | im Review | Neu geschnitten aus `docs/80` nach dem dritten Block |
| 2 | 2026-12-03 | `nicht bestanden` | sieben Fälle im Test, sechs in Boundary und Kriterien; der Kappungsfall hatte kein Kriterium; Typ- und Leerwertprüfung lagen laut Vertrag in Rust, wurden aber in `npm test` gezählt |
| 3 | 2026-12-03 | im Review | Runde-5-Befunde eingearbeitet |

## Log

- **2026-12-03, angelegt.** Der Teil von `docs/80`, der das Schema zieht: `language`, die
  Typprüfung, `deliveredLanguage`, die zwei Meldungen und beide Artefaktzeilen. Die
  automatische Erkennung bleibt in `docs/80`.
