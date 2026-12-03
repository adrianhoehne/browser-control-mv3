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
`transcriptTargetTrackOf` (`extension/bridge.js:5082`) liest den
`defaultCaptionTrackIndex` der gewählten Tonspur. Fehlt der Index, greift
`transcriptTrackWithoutIndex` (`:5149`): sind die brauchbaren Untertitelspuren **eine**
Sprache, gewinnt diese (hochgeladen vor automatisch, `:5164–5165`); haben sie **verschiedene**
Sprachen, endet der Lauf mit `transcript_failed` (`:5160`). Ein `language`, das nur den Audiotrack wählt, kann also
Englisch liefern oder scheitern, ohne dass es jemand merkt. Deshalb gehört
`deliveredLanguage` in den Vertrag.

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
leerer String wird von der Extension abgelehnt — er nennt keine Sprache. Beide Wege brauchen einen Fall, weil das
Schema `type: string` zusagt und `mcp.rs:1276–1283` verlangt, dass keine Seite großzügiger ist als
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
Namen einmal. Beide Listen werden mit `sort()` sortiert, wie in `docs/80` — die Reihenfolge der
Modellspuren wechselt zwischen zwei Aufrufen (`docs/80`, Anlass), also darf der Satz nicht von
ihr abhängen.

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
| `bridge-rs/src/mcp/tools.rs` | `TRANSCRIPT_ARGUMENTS` (`:99`) um `language` **hinter `maxChars`, vor `tab`** (der Kommentar `:98` sagt heute „The three keys“ und zieht mit) (die Reihenfolge geht in `declared_keys_of` und in Zeile 5); der Refusal-Satz („takes only `offset`, `maxChars`, `language` and `tab`", `:1327`); die Typprüfung (`:988`) |
| `bridge-rs/src/mcp/help.rs` | eine Zeile in der Argumenttabelle (`:285–288`) |
| `bridge-rs/tests/mcp.rs` | das Refusal-Literal (`:740`), das Schema-Literal (`:1264`), die Schlüsselliste (`:1274`), das Byte-Gleichheits-Urteil (`:1359`) |
| `scripts/parity/expected/1-initialize-and-tools-list.txt` | Zeile 5 (Schema), datierter Akt mit Betreiberfreigabe |
| `scripts/parity/expected/2-tools.txt` | Zeile 79 (der Refusal-Satz) |
| `extension/bridge.js` | die Wahl mit `language` und die beiden Meldungen |
| `extension/bridge.js` | Prüfung von `language` (Typ, Leerwert) nach dem Muster von `windowParamsOf` |
| `bridge-rs/tests/mcp.rs` | ein Fall für den falschen Typ (`-32602`); das Byte-Gleichheits-Urteil (`:1359`) wird davon rot und zieht über die Artefaktzeile mit |
| `docs/77-transkript-lesefenster.md` | `:310` (Reserve-Zahl), datierter Nachtrag |
| `test/extension.test.js` | sechs Laufzeitfälle |
| `docs/70-beschreibungen-statt-skill.md` | Kriterium 1 (`:141`) auf die neue Zeichenzahl |
| `CHANGELOG.md` | eine Zeile unter `[Unreleased]` |

Nicht angefasst: `chromium/**`, `bridge-rs/src/hub.rs`.

## Testing

1. **Das Argument wählt:** Modell mit `de-DE.10, en-US.4, fr-FR.10`, `language: "fr"` ⇒ der
   Lauf liest die französische Spur (`requestedLanguage: "fr-FR"`). Dazu der Fall, der einen
   naiven Vergleich ausschließt: Modell mit `de-DE.10` **und** `de-AT.10` und `language: "de"`
   ⇒ zwei Kandidaten (der Fall aus Testing 3), während `language: "de-DE"` genau einen trifft.
   Name: `transcript_withALanguage_shouldPickThatTrack`.
2. **Die Antwort nennt das Gelieferte:** dasselbe Modell, `language: "fr"`, der Audiotrack
   trägt `defaultCaptionTrackIndex` auf die französische Spur ⇒ `deliveredLanguage: "fr"`.
   Ohne Index und mit **einer** Untertitelsprache (`en`) ⇒ `deliveredLanguage: "en"`, weil die
   Ein-Sprachen-Regel greift (nicht die `en`-Regel aus `transcriptTargetTrackOf`). Ohne Index und mit **zwei** Untertitelsprachen (`en`, `fr`)
   ⇒ `transcript_failed` („points at no subtitle track“). Name:
   `transcript_withALanguage_shouldReportTheDeliveredLanguage`.
3. **Zwei Spuren derselben Sprache:** `de-DE.10` und `de-AT.10`, `language: "de"` ⇒ Ablehnung
   mit beiden. Name: `transcript_withTwoMatchingTracks_shouldRefuseAndNameThem`.
4. **Eine unbekannte Sprache:** `language: "xx"` ⇒ Ablehnung mit der Sprachliste. Name:
   `transcript_withAnUnknownLanguage_shouldNameTheKnownOnes`.
5. **Der Leerwert:** `language: ""` ⇒ Ablehnung, kein Lauf. Name:
   `transcript_withAnEmptyLanguage_shouldRefuse`.
6. **Ein Nicht-String:** `language: 3` ⇒ die Bridge antwortet `-32602`, wie bei jedem anderen
   Argument mit falschem Typ. Name **genau so, ohne Suffix**:
   `mcp_toolsCallBrowserTranscript_withALanguageOfTheWrongType_shouldAnswerInvalidParams`
   (in `bridge-rs/tests/mcp.rs`, Muster `:1953`; das Muster heißt länger,
   `…AndReachNoExtension`).
7. **Die Kürzung:** `language` mit 60 Zeichen, kein Treffer ⇒ die Meldung spiegelt höchstens
   40 Zeichen. Name: `transcript_withALongLanguage_shouldShortenItInTheMessage`.

## Acceptance criteria

1. **Fünf Laufzeitfälle, grün:**
   `npm test 2>&1 | grep -cE '^ok [0-9]+ - transcript_with(ALanguage_shouldPickThatTrack|ALanguage_shouldReportTheDeliveredLanguage|TwoMatchingTracks_shouldRefuseAndNameThem|AnUnknownLanguage_shouldNameTheKnownOnes|AnEmptyLanguage_shouldRefuse)'`
   ⇒ `5`; dazu Kriterium 7 ⇒ `1` — zusammen **sechs** npm-Fälle. Der Typfall aus Kriterium 2
   läuft in `cargo test --test mcp` und zählt in `# pass` nicht.
2. **Der Typfall, grün:**
   `cargo test --manifest-path bridge-rs/Cargo.toml --test mcp 2>&1 | grep -c 'mcp_toolsCallBrowserTranscript_withALanguageOfTheWrongType_shouldAnswerInvalidParams ... ok'`
   ⇒ `1`. Typen prüft die Bridge (`tools.rs:988`), Wertebereiche die Extension — der Leerwert
   bleibt deshalb als Laufzeitfall in `test/extension.test.js`.
3. **Die Grenze hält, mit der Locale an der richtigen Stelle:**
   `LC_ALL=C.UTF-8 awk 'NR==5' scripts/parity/expected/1-initialize-and-tools-list.txt | LC_ALL=C.UTF-8 wc -m`
   ⇒ `8681` nach `docs/82`, nach diesem Inkrement `8710` (gemessener Wert zählt, Abweichung in
   den Log), unter 10 000.
4. **Die Parität hält:** `bash scripts/parity.sh --impl rust --check` ⇒ `7/7 wie erwartet`;
   `cargo test --manifest-path bridge-rs/Cargo.toml --test mcp` ⇒ alle Fälle grün; dazu
   `--test help_contract` ⇒ grün, weil `every_manual_argument_shouldMatchTheToolSchema`
   (`help_contract.rs:478`) die Handbuchzeile erzwingt.
5. **`docs/70` ist nachgezogen:** Kriterium 1 dort nennt den Endwert.
   `grep -c "8710" docs/70-beschreibungen-statt-skill.md` ⇒ `1` und
   `grep -c "8681" docs/70-beschreibungen-statt-skill.md` ⇒ `1`. **Der Nachtrag wiederholt
   `8681` nicht** — diese Zahl steht weiter allein auf der `docs/82`-Zeile. Stünde sie zweimal,
   zählte `grep -c` `2` und `docs/82` Kriterium 6 wäre rot.
   **Reihenfolge:** `docs/82` zieht die Zeile zuerst auf `8681`, dieses Inkrement danach auf
   `8710` (8681 plus 29 Zeichen für `,"language":{"type":"string"}`). Der Bau misst den
   echten Wert; weicht er ab, steht der gemessene im Log und in dieser Zeile.
6. **Der Live-Beleg (Betreiber):** `<video-8-spuren>` mit `language: "de"` ⇒ die Antwort
   trägt Text und ein `deliveredLanguage`. **Das Feld muss deutsch sein** (`de` oder `de-DE`;
   der gemessene Wert steht im Log); ist es `en` oder eine andere Sprache, blockiert der Befund
   die Abnahme — dann trägt `language` nicht bis zur
   gelieferten Spur. Trägt das Video für die Tonspur keinen `defaultCaptionTrackIndex` und hat
   mehrere Untertitelsprachen, ist der zulässige Ausgang `transcript_failed` mit „points at no
   subtitle track“; auch der steht im Log. Das ist die Grenze zwischen Werkzeuglauf (der darf
   scheitern) und Abnahme (die den Ausgang liest).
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
6. **Abschluss.** Kriterien 1–9, `CHANGELOG.md`. Danach Orchestrator-Arbeit: `docs/70`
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
| `docs/70-beschreibungen-statt-skill.md` | Kriterium 1 (`:141`) | Zeile 5 ⇒ fester Wert | Zeile 5 ⇒ `8710`, datierter Nachtrag |
| `docs/33-spurwahl.md` | `:57–61` und Kriterium 7 (`:608–609`) | „`requestedLanguage` ist der `languageCode` der **Zielspur** … eine Abweichung wäre ein Fehler“ | mit `language` nennt `requestedLanguage` die **Tonspur**; eine Abweichung der gelieferten Sprache wird gemeldet (`deliveredLanguage`), nicht abgelehnt. Ohne `language` bleibt die alte Regel |
| `docs/76-chromium-socket.md` | Kriterium 6 (`:134`) | `# pass 646` | `658` (nach `docs/79`, `docs/82`, `docs/80`; sechs Fälle aus diesem Inkrement — der siebte ist der cargo-Fall), datierter Nachtrag |
| `docs/77-transkript-lesefenster.md` | `:310` | „1 374 / 1 409 Zeichen Luft“ | `1 319` (nach `docs/82`) → `1 290`, datierter Nachtrag |

## Review

| Runde | Datum | Urteil | Grund |
|---|---|---|---|
| 1 | 2026-12-03 | im Review | Neu geschnitten aus `docs/80` nach dem dritten Block |
| 2 | 2026-12-03 | `nicht bestanden` | sieben Fälle im Test, sechs in Boundary und Kriterien; der Kappungsfall hatte kein Kriterium; Typ- und Leerwertprüfung lagen laut Vertrag in Rust, wurden aber in `npm test` gezählt |
| 3 | 2026-12-03 | im Review | Runde-5-Befunde eingearbeitet |
| 4 | 2026-12-03 | `nicht bestanden` | Anlass und Fall 2 behaupteten einen englischen Rückfall, den `transcriptTrackWithoutIndex` (`:5149`) nur bei einer Untertitelsprache hat; der Nicht-String hatte zwei Herren (Rust-Vertrag, JS-Kriterium) und keinen Rust-Fall; Dev-Plan sprang von Stufe 5 auf 7 |
| 5 | 2026-12-03 | im Review | Runde-6-Befunde eingearbeitet |
| 6 | 2026-12-03 | `nicht bestanden` | die Amendments pinnten `# pass 659` für sieben Laufzeitfälle, es sind sechs (der siebte ist der cargo-Fall); die versprochene Amendments-Zeile zu `docs/77:310` fehlte |
| 7 | 2026-12-03 | im Review | Runde-7-Befunde eingearbeitet |
| 8 | 2026-12-03 | `nicht bestanden` | die Spec drehte zwei festgeschriebene Regeln aus `docs/33` um (`requestedLanguage` = Code der Zielspur; Abweichung = Fehler), ohne Amendments-Zeile |
| 9 | 2026-12-03 | im Review | Runde-8-Befunde eingearbeitet |

## Log

- **2026-12-03, angelegt.** Der Teil von `docs/80`, der das Schema zieht: `language`, die
  Typprüfung, `deliveredLanguage`, die zwei Meldungen und beide Artefaktzeilen. Die
  automatische Erkennung bleibt in `docs/80`.
