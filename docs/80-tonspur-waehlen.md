---
description: Videos mit acht Tonspuren sind für browser_transcript nicht lesbar, weil die Regel "kein .3-Suffix" nur eine Sorte Dub kennt. Die Originalspur wird über .4 erkannt, ein language-Argument wählt die Sprache, und die Ablehnung zählt sortiert auf.
status: proposed
---

# Die Tonspur wird gewählt, nicht geraten

## Anlass

`browser_transcript` sucht die Originalspur unter den Tonspuren des Modells. Die Regel steht
in `extension/bridge.js:5051` (und `chromium/bridge.js:4943`): jede Spur mit dem Suffix
`.3` ist eine Übersetzung, also ist die Originalspur die einzige **ohne** dieses Suffix.

**Gemessen am 2026-12-03** an `<video-8-spuren>` (acht Tonspuren):

```
The original track is not unambiguous
(de-DE.10, fr-FR.10, id.10, en-US.4, it.10, es-US.10, pt-BR.10, hi.10).
```

Acht Spuren, sieben davon mit dem Suffix `.10`, die Originalspur mit `.4`. Die Regel kennt
nur `.3`, also bleiben acht Kandidaten, und das Werkzeug lehnt ab.

**Die Reihenfolge ist nicht stabil.** Fünf Aufrufe am selben Tag (Journal: fünf
`transcript failed` zwischen 07:31 und 09:01), vier davon mit verschiedener Reihenfolge:

| Aufruf | erste drei Einträge |
|---|---|
| `?v=<video-8-spuren>` | `pt-BR.10, fr-FR.10, de-DE.10` |
| `&cc_load_policy=1&cc_lang_pref=de` | `de-DE.10, fr-FR.10, id.10` |
| `&cc_lang_pref=en` | `es-US.10, en-US.4, pt-BR.10` |
| `&hl=en` | `hi.10, es-US.10, de-DE.10` |

Die Meldung ist damit nicht reproduzierbar. Ein Betreiber, der sie zweimal liest, sieht zwei
verschiedene Listen.

**Ein Sprachparameter im Aufruf hilft nicht.** Alle Aufrufe scheiterten gleich. Der Parameter
ändert die Oberfläche und die Untertitelspur, nicht die Tonspuren des Modells.

## Ziel

1. **Die Originalspur wird besser erkannt.** Erst `.4`, dann „die einzige ohne Dub-Suffix",
   dann das Ein-Spur-Video, dann die Ablehnung — nicht mehr nur „kein `.3`". Damit wird
   `<video-8-spuren>` **ohne neues Argument** lesbar.
2. **Der Aufrufer kann eine andere Sprache nennen.** Das Argument `language` wählt die Spur;
   ohne das Argument bleibt es bei der Originalspur.
3. **Die Fehlermeldung ist stabil.** Wenn abgelehnt wird, stehen die Kandidaten sortiert,
   und zwei Aufrufe geben denselben Satz.
4. **Der Beleg ist ein echtes Video.** `<video-8-spuren>` liefert nach dem Bau Text; der
   Betreiber hakt es ab.

## Der Vertrag

**Die Originalspur-Erkennung, neu** (`transcriptOriginalAudioTrackOf`, `:5047`):

1. Genau eine Spur insgesamt ⇒ diese (unverändert, der Fall `docs/33` mit leerem
   `audioTrackId`).
2. Genau eine Spur mit dem Suffix `.4` ⇒ diese. Das ist die gemessene Form der Originalspur
   (`en-US.4`, zweimal belegt: `docs/33`, M2, und `<video-8-spuren>`).
3. Genau eine Spur mit nicht-leerem `audioTrackId`, ohne `.3` und ohne `.10` ⇒ diese. Eine
   Spur mit leerem `audioTrackId` zählt hier **nicht** — sie bleibt der Sonderfall aus
   Regel 1.
4. Sonst: Ablehnung.

**Das Argument.** `language`, eine Zeichenkette, optional. Formen: `de`, `en`, `en-US`,
`pt-BR`. Vergleich ohne Rücksicht auf Groß- und Kleinschreibung, Präfix-Vergleich auf den
Sprachcode der Spur: `de` trifft `de-DE.10`, `en-US` trifft `en-US.4`, `en` trifft beide
`en`-Spuren.

**Die Brücke zum Gelieferten.** Der Audiotrack allein entscheidet die Antwort nicht:
`transcriptTargetTrackOf` (`:5082`) liest `originalAudio.defaultCaptionTrackIndex` und greift
sonst auf die englische Spur zurück. Die Regel: die gewählte Tonspur liefert ihren
`defaultCaptionTrackIndex` mit; fehlt er, gilt die bestehende englisch/deutsch-Regel von
`docs/33`, **und** die Antwort nennt in `deliveredLanguage` die Sprache, die wirklich kam.
Ein `language`, das auf keine Untertitelspur zeigt, ist damit sichtbar, nicht still.

**Die Wahl mit `language`:**

1. Kandidaten sind die Spuren, deren Sprachcode passt.
2. Bleibt genau eine, ist sie es.
3. Bleiben mehrere, entscheidet die Originalspur-Erkennung oben; bleibt es danach bei
   mehreren, ist das eine Ablehnung mit diesen Kandidaten.
4. Bleibt keine, ist das eine Ablehnung mit den bekannten Sprachen.

**Die Meldungen, wörtlich.**

Für mehrere Kandidaten (sortiert mit `localeCompare`, damit zwei Aufrufe denselben Satz
geben). Verbindlich ist der Fall, den die Regeln erzeugen können — zwei Originalspuren:

```
The original track is not unambiguous (de-DE.4, en-US.4).
```

Der Satz aus dem Anlass (acht Spuren, `.10`-Einträge) ist die **gemessene alte** Meldung. Nach
den neuen Regeln 2 und 3 sind `.3`- und `.10`-Spuren keine Kandidaten mehr, also entsteht er
nicht wieder und wird nicht gepinnt.

Für eine Sprache ohne Treffer (der eingesetzte Wert wird auf **40 Zeichen** gekürzt — eine
Aufrufer-Eingabe wandert nicht ungekürzt in die Antwort):

```
No track matches the language "xx". The video carries: de-DE, en-US, es-US, fr-FR, hi, id, it, pt-BR.
```

Für mehrere Spuren derselben Sprache:

```
The tracks of the language "de" are not unambiguous (de-AT.10, de-DE.10).
```

Für ein Modell, in dem **keine** Spur als Original bleibt (etwa nur `.3`- und `.10`-Spuren),
steht der bestehende Satz des Code (`:5059`) weiter, aber mit vollständiger Begründung:

```
The original track is not unambiguous (no audio track without a dub suffix .3 or .10).
```

Fehlercode bleibt `transcript_failed`.

## Amendments to previous spec docs

| Spec | Stelle | Steht dort | Wird zu |
|---|---|---|---|
| `docs/33-youtube-transcript.md` | `:140–143` | „Der Original-Audiotrack ist an der ID erkennbar … alle mit Suffix `.3`" | dieselbe Regel, erweitert: `.4` ist die Originalspur, `.10` ist ebenfalls ein Dub; eine leere `audioTrackId` bleibt der Ein-Spur-Sonderfall (`docs/80`) |

## Non-goals

- **Keine Spracherkennung.** Das Werkzeug rät die Sprache des Betreibers nicht aus der
  Oberfläche.
- **Kein Menü-Klick für die Tonspur.** Der Weg über das Player-Menü bleibt für die
  Untertitelspur; die Tonspur kommt aus dem Modell.
- **`language` wählt die Tonspur, nicht die Untertitelsprache.** Ein `tlang`-Argument ist ein
  eigener Zuwachs (siehe Bekannte Lücken).
- **Kein neues Feld in der Antwort.** `deliveredLanguage` sagt weiter, was geliefert wurde.
- **Chromium zuerst nicht.** Diese Spec baut Firefox; Chromium zieht in einem eigenen
  Inkrement nach, wenn der Vertrag steht.

## Touch boundary

| Datei | Änderung |
|---|---|
| `bridge-rs/src/mcp/tools.rs` | `TRANSCRIPT_ARGUMENTS` (`:98`) um `language`; der Refusal-Satz „takes only `offset`, `maxChars` and `tab`" (`:1327`) |
| `bridge-rs/src/mcp/help.rs` | eine Zeile in der Argumenttabelle (`:286–288`) |
| `bridge-rs/tests/mcp.rs` | das Refusal-Literal (`:740`), das Schema-Literal (`:1264`), die Schlüsselliste (`:1275`) und das Byte-Gleichheits-Urteil (`mcp_toolsListIsByteIdentical`, `:1359`) |
| `scripts/parity/expected/1-initialize-and-tools-list.txt` | Zeile 5 (Schema), datierter Akt mit Betreiberfreigabe |
| `scripts/parity/expected/2-tools.txt` | Zeile 79 (der Refusal-Satz) |
| `extension/bridge.js` | `transcriptOriginalAudioTrackOf` (`:5047`), die drei Meldungen (`:5058`), die Wahl mit `language` |
| `test/extension.test.js` | Fälle mit Modell-Attrappen |

Nicht angefasst: `chromium/**`, `extension/page-agent.js`, `bridge-rs/src/hub.rs`.

## Testing

1. **Das Argument wählt:** Modell mit `de-DE.10, en-US.4, fr-FR.10`, `language: "fr"` ⇒
   `fr-FR.10`. Name: `transcript_withALanguage_shouldPickThatTrack`.
1b. **Die Antwort nennt die gelieferte Sprache:** dasselbe Modell, `language: "fr"`, der
   Audiotrack trägt `defaultCaptionTrackIndex` auf die französische Spur ⇒
   `deliveredLanguage: "fr"`. Trägt er keinen, ⇒ `deliveredLanguage: "en"` und der Lauf
   ist trotzdem grün (die Regel ist dokumentiert). Name:
   `transcript_withALanguage_shouldReportTheDeliveredLanguage`.
2. **Ohne Argument gewinnt `.4`:** dasselbe Modell ohne `language` ⇒ `en-US.4`. Name:
   `transcript_withoutALanguage_shouldPickTheOriginal`.
3. **Sortierte Ablehnung:** Modell mit **zwei** `.4`-Spuren (`en-US.4`, `de-DE.4`) und ohne
   `language` ⇒ Ablehnung, alphabetisch. Name:
   `transcript_withTwoOriginals_shouldNameThemSorted`.
4. **Zwei Spuren derselben Sprache:** `de-DE.10` und `de-AT.10`, `language: "de"` ⇒
   Ablehnung mit beiden. Name: `transcript_withTwoMatchingTracks_shouldRefuseAndNameThem`.
5. **Eine unbekannte Sprache:** `language: "xx"` ⇒ Ablehnung, die die bekannten Sprachen
   nennt. Name: `transcript_withAnUnknownLanguage_shouldNameTheKnownOnes`.
6. **Der Altfall bleibt:** ein Video mit einer Spur und leerem `audioTrackId` ⇒ Original,
   ohne neues Argument. Name: `transcript_withOneTrack_shouldPickIt`.
7. **Der Paritätsfall:** `cargo test --manifest-path bridge-rs/Cargo.toml --test mcp` ⇒
   `mcp_toolsListIsByteIdentical` grün und die Schlüsselliste (`:1275`) grün.

Fall 6 ist heute grün: `length === 1` gibt sofort zurück (`:5048`). Er ist ein **Wächter**,
kein Rot-Beweis.

## Acceptance criteria

1. **Sechs neue Fälle, alle grün:**
   `npm test 2>&1 | grep -cE '^ok [0-9]+ - transcript_with(ALanguage_shouldPickThatTrack|outALanguage_shouldPickTheOriginal|TwoOriginals_shouldNameThemSorted|TwoMatchingTracks_shouldRefuseAndNameThem|AnUnknownLanguage_shouldNameTheKnownOnes)'`
   ⇒ `5`; dazu
   `npm test 2>&1 | grep -cE '^ok [0-9]+ - transcript_withALanguage_shouldReportTheDeliveredLanguage'`
   ⇒ `1`.
2. **Der Altfall bleibt grün:**
   `npm test 2>&1 | grep -cE '^ok [0-9]+ - transcript_withOneTrack_shouldPickIt'` ⇒ `1`.
3. **Die Meldung ist stabil:**
   `npm test 2>&1 | grep -cE '^ok [0-9]+ - transcript_withTwoOriginals_shouldNameThemSorted'`
   ⇒ `1`; der Fall prüft den Satz wörtlich, also auch die Reihenfolge.
4. **Das Schema ist ziehbar und die Grenze hält** (Zeile 5, nicht das `tools`-Array —
   `docs/70:89`):
   `LC_ALL=C.UTF-8 awk 'NR==5' scripts/parity/expected/1-initialize-and-tools-list.txt | wc -m`
   ⇒ heute `8626`, nach dem Bau mehr (Wert beim Bau messen, im Log eintragen), unter 10 000.
5. **Die Parität hält:** `bash scripts/parity.sh --impl rust --check` ⇒ `7/7 wie erwartet`,
   und `cargo test --manifest-path bridge-rs/Cargo.toml --test mcp` ⇒ alle Fälle grün.
6. **Die Bridge ist unberührt:**
   `git diff --name-only 4c48950 -- bridge-rs/src/hub.rs` ⇒ keine Ausgabe.
7. **Der Live-Beleg (Betreiber):** `<video-8-spuren>` **ohne** `language` ⇒ Text, und
   `deliveredLanguage` ist die Sprache der Originalspur. Dann mit `language: "de"` ⇒ Text;
   `deliveredLanguage` wird abgelesen und in den Log geschrieben. Ohne diesen Haken ist die
   Spec nicht abgenommen.
8. **Nichts anderes bewegt sich:** `npm test` ⇒ `# fail 0`, `# cancelled 0`; `npm run check`
   ⇒ Exit 0.

Kriterium 1 zählt Namen; die Wirkung trägt Kriterium 7. Kriterium 6 bewacht die eine Datei,
die diese Spec nicht anfassen darf.

## Dev plan

1. **Die Originalspur-Regel.** `transcriptOriginalAudioTrackOf` um `.4` und `.10` erweitern,
   Regel 3 gegen leeres `audioTrackId` absichern, Meldung sortieren. Fälle 2 und 3 zuerst
   schreiben und rot sehen. Proof: `^not ok` ⇒ `1` je Fall vorher, `^ok` ⇒ `0` vorher.
2. **Das Argument.** `language` durchreichen (Rust-Argument → Bridge → Auswahl), die zwei
   neuen Meldungen. Fälle 1, 4, 5 zuerst rot. Proof: `^not ok` ⇒ `1` vorher.
3. **Schema, Handbuch, Parität.** Argument in `TRANSCRIPT_ARGUMENTS`, Refusal-Satz, Zeile in
   der Argumenttabelle, Literal in `bridge-rs/tests/mcp.rs`, beide Artefaktzeilen
   (Betreiberfreigabe für den datierten Akt). Proof: `parity --check` ⇒ `7/7`, `cargo test`
   ⇒ grün.
4. **Der Live-Beleg.** Am laufenden Dienst: `<video-8-spuren>` ohne `language` ⇒ Text;
   danach mit `language: "de"` ⇒ Text, und `deliveredLanguage` wird abgelesen. Beide Werte in
   den Log. Weicht `deliveredLanguage` von `de` ab, ist das ein Befund für den Log, kein
   Abbruch — Kriterium 7 prüft den Fall ohne Argument.
5. **Abschluss.** Kriterien 1–8 mit Ist-Werten, `CHANGELOG.md`. Danach Orchestrator-Arbeit:
   `docs/33` (Originalspur-Regel fortschreiben), `docs/README.md`, `status: active`,
   `## Review`, `## Log`.

Stufe 4 hängt an 1 und 2; Stufe 3 kann parallel zu 1 laufen, weil sie nur Text und Schema
kennt.

## Bekannte Lücken (2026-12-03)

- **`.4` ist eine Beobachtung, keine Zusage.** Zwei Videos zeigten sie. Ein drittes Muster
  wäre ein neuer Fall für dieselbe Meldung.
- **Die Dub-Suffixe sind geraten.** `.3` (docs/33) und `.10` (heute) sind belegt, andere
  Suffixe nicht. Wer `.11` sieht, landet wieder bei der Ablehnung.
- **`tlang` bleibt offen.** Wer eine *übersetzte Untertitelspur* will, hat weiter nur das
  Menü. Ein `tlang`-Argument wäre der nächste Schritt, nicht dieser.
- **Der Live-Beleg braucht ein Video mit Tonspuren.** `<video-8-spuren>` kann verschwinden.
- **Chromium bleibt zurück,** bis ein eigenes Inkrement nachzieht.

## Open questions

Keine.

## Review

| Runde | Datum | Urteil | Grund |
|---|---|---|---|
| 1 | 2026-12-03 | `nicht bestanden` | Vertrag („genau eine `.4`") und Testfall („acht Spuren ⇒ sortierte Ablehnung") schlossen sich aus; das Ziel „echtes Video liefert Text" hatte kein Kriterium; der Schemazusatz bricht Artefakt 1, Artefakt 2 und `tests/mcp.rs`, die die Boundary nicht nannte; die offene `tlang`-Frage stand neben einer Stufe, die auf `active` stellt |
| 2 | 2026-12-03 | `nicht bestanden` | `language` wählte den Audiotrack, aber kein Kriterium band die gelieferte Sprache (`transcriptTargetTrackOf`, `defaultCaptionTrackIndex`); der gepinnte Ablehnungssatz war unter den neuen Regeln unerreichbar; ein vierter Meldungspfad („no audio track without the .3 suffix") war ungepinnt; `## Amendments` fehlte; Kriterium 3 hatte kein Kommando |
| 3 | 2026-12-03 | im Review | Runde-2-Befunde eingearbeitet, siehe Log |

## Log

- **2026-12-03, angelegt.** Acht Spuren an `<video-8-spuren>`, Dub-Suffix `.10`, Original
  `en-US.4`; fünf Aufrufe im Journal, vier Reihenfolgen; `cc_lang_pref`, `cc_load_policy`
  und `hl` änderten nichts.
- **2026-12-03, Runde 1 eingearbeitet.** Der Vertrag trennt jetzt „mit `language`" und „ohne":
  ohne Argument gewinnt `.4`, damit wird `<video-8-spuren>` lesbar; der Sortierfall braucht
  ein Modell mit **zwei** `.4`-Spuren, weil ein Modell mit einer `.4` nie ablehnt. Kriterium 7
  ist der Live-Beleg (Betreiber). Boundary, Kriterien und Dev-Plan nennen
  `bridge-rs/src/mcp/tools.rs`, `help.rs`, `tests/mcp.rs` und beide Artefaktzeilen;
  Kriterium 6 prüft `hub.rs` gegen den Commit `4c48950` statt gegen einen Platzhalter. Die
  `tlang`-Frage ist aus den Open questions in die Bekannten Lücken gewandert — sie ist
  Zuwachs, nicht Bedingung. Regel 3 schließt leeres `audioTrackId` aus. Der Fehlgriff
  „Zeichenzahl des `tools`-Arrays" ist auf Zeile 5 umgestellt.

- **2026-12-03, Runde 2 eingearbeitet.** Der Vertrag bindet die Wahl an das Gelieferte:
  `transcriptTargetTrackOf` (`:5082`) liest `defaultCaptionTrackIndex` der gewählten Spur,
  und `deliveredLanguage` zeigt, was wirklich kam — dafür gibt es Test 1b und ein eigenes
  Kriterium. Gepinnt ist jetzt die Ablehnung, die die neuen Regeln erzeugen können (zwei
  `.4`-Spuren); der Acht-Spuren-Satz steht als gemessene alte Meldung daneben. Der vierte
  Meldungspfad nennt `.3` **und** `.10`. Ein gespiegeltes `language` wird auf 40 Zeichen
  gekürzt. `## Amendments` trägt die Änderung an `docs/33:140–143`. Die Anker
  (`mcp.rs:740/1264/1275`, `help.rs:286–288`) sind berichtigt, Kriterium 3 hat ein Kommando.
