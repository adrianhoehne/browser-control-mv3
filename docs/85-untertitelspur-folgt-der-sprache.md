---
description: Mit language liefert browser_transcript englischen Text, obwohl das Video eine Untertitelspur in der gewünschten Sprache trägt — der Index der Tonspur zeigt dorthin. Die Sprache soll auch die Untertitelspur wählen.
status: active
---

# Die Sprache wählt auch die Untertitelspur

## Anlass

`docs/84` hat `language` eingebaut: das Argument wählt die **Tonspur**, `requestedLanguage` nennt
sie, `deliveredLanguage` sagt, welche Sprache die gelesene Datei trägt.

**Gemessen am 2026-12-05** an `<video-8-spuren>` über den HTTP-Endpunkt der Bridge:

| Lauf | `language` | `requestedLanguage` | `deliveredLanguage` | `totalChars` |
|---|---|---|---|---|
| 2026-12-05, früh | `de` | `de-DE` | `en` | 8 798 |
| 2026-12-05, danach | `en` | `en-US` | `en` | 8 798 |
| 2026-12-05, danach | `fr` | `fr-FR` | `en` | 8 798 |
| 2026-12-05, danach | `es` | `es-US` | `en` | 8 798 |
| 2026-12-05, danach | `hi` | `hi` | `en` | 8 798 |

Die `de`-Zeile steht in `docs/84:262–268`, die vier anderen in `:282–287`; es sind zwei Läufe. Alle vier Aufrufe liefern denselben englischen Text,
obwohl `requestedLanguage` die gewählte Tonspur nennt.

**Die Ursache ist der Index, nicht ein fehlender Index.** Das **Untertitel-Panel** des Players
führt neun Einträge, darunter „Deutsch (automatisch erzeugt)". Nach der Menü-Arithmetik aus `docs/33` (M16:
`TRANSCRIPT_MENU_EXTRA_ENTRIES = 2`, `bridge.js:176–180`) sind das **sieben `captionTracks`** —
eine deutsche ist dabei. Heute liest der Code den `defaultCaptionTrackIndex` der gewählten
Tonspur (`bridge.js:5312`: `if (namedLanguage) return originalTrack;`). Zeigt der Index auf die
englische Spur, liefert der Lauf englischen Text, und die deutsche Spur bleibt liegen.

**Fehlte der Index, wäre es nicht Englisch.** `transcriptTrackWithoutIndex` (`:5355`) gibt bei
gemischtsprachiger Liste `null` zurück; der Aufrufer wirft dann „The video's original track
points at no subtitle track.“ (`:5293–5298`, ebenso `:5309`). Der Live-Text kann also nur aus dem
Index-Pfad stammen; die beiden Zweige sind unterscheidbar.

## Ziel

1. **Mit `language` liest das Werkzeug eine Untertitelspur dieser Sprache**, wenn es eine gibt —
   unabhängig davon, wohin der Index der Tonspur zeigt. Die Wahl setzt voraus, dass die Tonspur
   selbst gefunden wurde; ein Video mit `de`-Untertitelspur, aber ohne `de`-Tonspur, antwortet
   weiter „No track matches the language" (Bekannte Lücken).
2. **`deliveredLanguage` passt zu `language`**, solange eine passende Spur da ist.
3. **Ohne passende Spur bleibt es beim heutigen Verhalten**: Index-Spur lesen, sonst
   `transcriptTrackWithoutIndex`, sonst benannte Ablehnung.
4. **Der Betreiber belegt es** an `<video-8-spuren>` (Kriterium 5).

## Der Vertrag

**Die Reihenfolge der Untertitelspur-Wahl, wenn `language` gesetzt ist** (Schritt 1 ist der
neue; er ersetzt den heutigen `if (namedLanguage) return originalTrack;` in `:5312`):

1. Untertitelspuren, deren Sprachcode zu `language` passt (Subtag-Regel aus `docs/84`).
   Kandidaten sind nur Spuren mit **lesbarem Namen**: `isUsableTranscriptTrack`
   (`:5381–5390`) **und** `name !== ""`. `isUsableTranscriptTrack` allein reicht nicht — sie
   prüft nur `typeof … === "string"`, und `""` ist ein String. Der Bestand filtert aus genau
   diesem Grund nach: `:5306` und `:5358` verlangen `languageCode !== ""`, `:5727` verlangt
   `name !== ""`. Ein Platzhalter mit leerem `languageCode` fällt schon durch die Subtag-Regel;
   der Platzhalter aus `extension/page-agent.js:1858` hat **alle vier** Felder leer, also fängt
   `name !== ""` ihn.

   **Nicht gefordert ist `vssId !== ""`.** Keine der drei Bestandsstellen prüft das Feld. Eine
   Spur mit Namen und leerer `vssId` wird also gelesen; sie steht als Bekannte Lücke.
   - Genau eine ⇒ diese.
   - **Eine** hochgeladene unter mehreren ⇒ diese (Rangfolge aus `docs/33:155–160`).
   - **Zwei** hochgeladene ⇒ Ablehnung.
   - **Zwei** automatische ⇒ Ablehnung (der bestehende Code lehnt dort ebenfalls ab).

   Der Ablehnungssatz ist **neu**, weil der bestehende (`:5375`) „Without an original-track index"
   behauptet und hier ein Index da sein kann:

   ```
   The subtitle tracks of the language "de" are not unambiguous (Deutsch (de), Deutsch 2 (de-2)).
   ```

   Gebaut parallel zu `ambiguousLanguageTracksMessageFor` (`bridge.js:5210`): sortierte
   **Labels** nach `transcriptTrackLabel` (`:5085`, `name (vssId)`), Sprachcode vorne. Das
   Beispiel nennt genau die Labels aus Fall 3 — kein anderer Wortlaut ist zulässig.
2. Keine passende ⇒ der heutige Weg, unverändert: `defaultCaptionTrackIndex` (`:5312`), sonst
   `transcriptTrackWithoutIndex` (`:5355`). **Es gibt keinen Rückfall auf die englisch/de-
   Präferenz aus `docs/33`** — unter gesetztem `language` kehrt `:5312` vorher zurück
   (`if (namedLanguage) return originalTrack;`), die Präferenz ab `:5313` läuft nicht. Fall 2,
   zweiter Arm, hält das fest.

**`language: "en"` folgt derselben Regel.** Heute entscheidet bei zwei englischen Spuren der
Index (`:5312`); nach Schritt 1 entscheidet die Rangfolge. Ist die hochgeladene die einzige
hochgeladene, wird sie gelesen — auch wenn der Index auf die automatische zeigt.

**Wo die Wahl sitzt, und was sie kosten muss.** `transcriptCaptionTrackForAudioTrackOf` (`:5288`)
sieht heute nur den Boolean `namedLanguage` (`:5279`, `:5288`). Die Signatur bekommt `language`.
**Schritt 1 muss vor der Index-Prüfung greifen** (`:5290–5311`), nicht statt `:5312`: sonst
bleibt der umgeschriebene Arm von `docs/84` rot, weil der Index weiter die englische Spur
liefert. Das ist keine Stilfrage, sondern die Stelle, an der die Spec hängt.

**Was sich nicht ändert.** Ohne `language` bleibt alles wie heute. Die drei Meldungen aus
`docs/84` bleiben. `requestedLanguage` nennt weiter die Tonspur.

## Non-goals

- **Kein `tlang`.** Eine *übersetzte* Untertitelspur bleibt beim Menü.
- **Keine Änderung an der Tonspur-Wahl** (`docs/84`).
- **Kein neuer Meldungstext außer dem Mehrdeutigkeitssatz.** Der bestehende Satz aus `:5375`
  behauptet einen fehlenden Index und passt hier nicht; ein neuer Satz für „zwei passende
  Spuren" ist die Ausnahme.
- **Chromium zuerst nicht.**

## Touch boundary

| Datei | Änderung |
|---|---|
| `extension/bridge.js` | die Untertitelspur-Wahl (`transcriptCaptionTrackForAudioTrackOf`, `:5288`) |
| `test/extension.test.js` | vier neue Fälle; der dritte Arm von `transcript_withALanguage_shouldReportTheDeliveredLanguage` (`:16913`) wird **in place** umgeschrieben (er verlangt heute `ok:false` und wird nach Schritt 1 grün) |
| `docs/84-sprache-waehlen.md` | Amendments-Zeile und datierter Log-Eintrag (Orchestrator) |
| `docs/76-chromium-socket.md` | Kriterium 6 (`:134`) auf `# pass 667` |
| `docs/README.md` | Registry-Zeile |
| `CHANGELOG.md` | eine Zeile in der obersten Sektion |

Nicht angefasst: `bridge-rs/**`, `scripts/parity/expected/**`, `chromium/**`,
`extension/page-agent.js`. **Dieses Inkrement fasst kein Artefakt an.**

## Testing

Datei für alle Fälle: `test/extension.test.js`.

1. **Die Sprache gewinnt gegen den Index:** Modell mit Tonspur `de-DE.10`, deren
   `defaultCaptionTrackIndex` auf die Spur **`en`** zeigt, und einer Spur `de` daneben;
   `language: "de"` ⇒ `deliveredLanguage: "de"` und der deutsche Text. Name:
   `transcript_withALanguage_shouldReadTheMatchingCaptionTrack`.
2. **Ohne passende Spur bleibt der Index:** dasselbe Modell ohne `de`-Spur, **und der Index
   muss danach auf eine vorhandene Spur zeigen** (`defaultCaptionTrackIndex: 0`) — sonst zeigt
   er aus der Liste heraus und der Text kommt aus `transcriptTrackWithoutIndex`, nicht aus dem
   Index. `language: "de"` ⇒ `deliveredLanguage: "en"` (Wächter).

   **Zweiter Arm — die Präferenz bleibt aus:** derselbe Aufbau, der Index zeigt auf eine
   `it`-Spur, daneben liegt eine `en`-Spur; `language: "de"` ⇒ `deliveredLanguage: "it"`.
   Ohne diesen Arm überlebt ein Bau, der unter `language` die englisch/de-Präferenz aus
   `docs/33` wieder aktiviert — die Spec verbietet das, kein Fall fing es. Name bleibt
   `transcript_withoutAMatchingCaptionTrack_shouldReadTheIndexTrack`.
3. **Zwei hochgeladene passende Spuren:** Modell mit zwei `de`-Spuren, **in der Reihenfolge
   `Deutsch 2 (de-2)` zuerst, `Deutsch (de)` danach** (die erwartete Meldung ist sortiert, die
   Modellreihenfolge nicht — so fällt ein fehlendes `sort()` auf), beide hochgeladen, **und einer
   dritten Spur `en`, auf die der Index zeigt**. `language: "de"` ⇒ `transcript_failed` mit dem
   Satz aus dem Vertrag, wörtlich. Der Index ist der Grund, warum der Fall rot ist: ohne Schritt 1
   liest der alte Pfad die `en`-Spur und antwortet `ok:true`. Name:
   `transcript_withTwoMatchingUploadedTracks_shouldRefuse`.

   **Zweiter Arm — leeres Label:** dasselbe Modell, aber eine der beiden `de`-Spuren trägt
   `name: ""` (und `vssId: ""`, wie der Platzhalter aus `page-agent.js:1858`). Sie ist kein
   Kandidat, also bleibt genau eine passende Spur, und der Lauf liest sie
   (`deliveredLanguage: "de"`). Ohne den `name`-Filter stünde `, Deutsch (de)` in der Meldung —
   gemessen 2026-12-05 in einer Kopie.

   **Dritter Arm — zwei automatische:** Modell mit zwei `de`-Spuren, beide `kind: "asr"`, und der
   Index auf `en`. `language: "de"` ⇒ Ablehnung mit demselben Satz und den Labels der beiden
   automatischen Spuren. Ohne diesen Arm bliebe der vierte Ausgang des Vertrags ungeprüft.
4. **`en` folgt derselben Regel.** Spuren `a.en` (automatisch) und `.en` (hochgeladen), Index
   auf die automatische, beide Sprachen sind `en` — **nur Text und Adresse trennen sie**
   (gemessen 2026-12-05: heute liefert der Fall den automatischen Text). Die Cues liegen unter
   zwei Schlüsseln, wie `cuesKeyOf` (`test/extension.test.js:15740`) sie bildet:
   `texts: { en: "This is a 3.", "en/asr": "This is a three." }`. Der Fall prüft **den
   hochgeladenen Text** (`"This is a 3."`) sowie `page.fetched[0]` ohne `kind=asr`. Name:
   `transcript_withAnEnglishLanguage_shouldPreferTheUploadedTrack`.
5. **Der Altfall bleibt:** `transcript_trackForOriginalAudio_withASingleTrackWithoutId` bleibt
   grün — Wächter.

Der umgeschriebene Arm aus `docs/84` (Fall 2, dritter Arm, `test/extension.test.js:16906–16935`:
Spuren `en`+`fr`, kein Index, `language: "fr"`) liest nach Schritt 1 die französische Spur und
prüft `requestedLanguage: "fr-FR"` **und** `deliveredLanguage: "fr"`.

Dabei fällt die Zeile `assert.deepStrictEqual(ambiguousPage.fetched, [])` (`:16934`) weg — sie
sichert zu, dass **nichts** geholt wurde, und das gilt nach dem Umbau nicht mehr. Die zweite
Stelle mit demselben Muster (`:17271`) bleibt unberührt.

**Derselbe Fall behält einen vierten Arm**, sonst verliert der Zweig „mehrere
Untertitelsprachen, kein Index ⇒ benannte Ablehnung" (`docs/33:159–160`) seinen einzigen Fall:
Spuren `en`+`fr`, kein Index, **kein** `language` ⇒ `transcript_failed` mit „points at no
subtitle track".

## Acceptance criteria

1. **Fünf Fälle, grün:**
   `npm test 2>&1 | grep -cE '^ok [0-9]+ - transcript_(withALanguage_shouldReadTheMatchingCaptionTrack|withoutAMatchingCaptionTrack_shouldReadTheIndexTrack|withTwoMatchingUploadedTracks_shouldRefuse|withAnEnglishLanguage_shouldPreferTheUploadedTrack|trackForOriginalAudio_withASingleTrackWithoutId)$'`
   ⇒ `5` (vier neue Fälle plus der Wächter; das `$` hält Namen mit Suffix draußen).
2. **Der umgeschriebene Arm ist grün, und der vierte Arm existiert:**
   `npm test 2>&1 | grep -cE '^ok [0-9]+ - transcript_withALanguage_shouldReportTheDeliveredLanguage'`
   ⇒ `1` **und** `sed -n '/transcript_withALanguage_shouldReportTheDeliveredLanguage/,/^});/p' test/extension.test.js | grep -cF 'deliveredLanguage, "fr"'`
   ⇒ `2` (heute `1`; der Schnitt bindet die Zahl an den Fall, ein dateiweiter Zähler zählt
   beliebige Stellen mit und liefert `3`) **und**
   `grep -cF 'points at no subtitle track' test/extension.test.js` ⇒ `1`. Die erste und die dritte Zahl sind heute schon `1`; die erste fällt durch den Umbau
   auf `0`, die dritte bleibt nur mit dem vierten Arm — ohne ihn kann der Zweig „mehrere
   Sprachen, kein Index" verschwinden, ohne dass ein Kriterium rot wird. Rot ist heute allein
   die mittlere Zahl.
3. **Der neue Satz steht wörtlich im Test:**
   `grep -cF 'The subtitle tracks of the language "de" are not unambiguous (Deutsch (de), Deutsch 2 (de-2)).' test/extension.test.js`
   ⇒ `1`.
4. **Kein Artefakt bewegt sich:**
   `git status --porcelain --untracked-files=all -- bridge-rs scripts/parity/expected chromium | wc -l`
   ⇒ `0`; `bash scripts/parity.sh --impl rust --check` ⇒ `7/7 wie erwartet`.
5. **Die Fallzahl steht:** vier neue Fälle heben `npm test` von `663` auf **`667`**:
   `npm test 2>&1 | grep -c '^# pass 667'` ⇒ `1`,
   `npm test 2>&1 | grep -c '^# fail 0'` ⇒ `1`,
   `npm test 2>&1 | grep -c '^# cancelled 0'` ⇒ `1`;
   `npm run check` ⇒ Exit 0.
6. **Der Live-Beleg (Betreiber):** `<video-8-spuren>` mit `language: "de"` ⇒
   `deliveredLanguage` beginnt mit `de`, **und** die erste Segmentzeile ist deutsch. Beides in den
   Log, die Zeile wörtlich. **Ohne diesen Haken ist die Spec nicht abgenommen.**

## Dev plan

1. **Der Fall zuerst.** Fall 1 mit Index auf die `en`-Spur schreiben und rot sehen — heute
   liefert derselbe Aufruf `en`. Proof:
   `grep -cE '^not ok [0-9]+ - transcript_withALanguage_shouldReadTheMatchingCaptionTrack'` ⇒ `1`
   vorher, `^ok …` ⇒ `1` danach.
2. **Die Wahl.** Schritt 1 aus dem Vertrag einbauen (Signatur bekommt `language`), inklusive der
   Rangfolge für mehrere passende Spuren. **Fälle 2, 3 und 4 schreiben** — 3 und 4 zuerst rot,
   Fall 2 als Wächter (bleibt grün); Fall 5 bleibt ebenfalls Wächter.
3. **Der alte Arm und sein vierter.** Den dritten Arm von
   `transcript_withALanguage_shouldReportTheDeliveredLanguage` (`:16906–16935`) in place
   umschreiben (er war unter der alten Regel `ok:false`, und die Zeile `:16934` fällt weg) und den
   **vierten Arm** daneben setzen: dieselben Spuren ohne `language` ⇒ Ablehnung. Proof: Kriterium 2
   mit allen drei Zahlen.
4. **Der Live-Beleg (Betreiber).** `<video-8-spuren>` mit `language: "de"` über den
   HTTP-Endpunkt; `deliveredLanguage` und erste Segmentzeile in den Log. Eine Browser-Messung ist
   keine Umsetzer-Arbeit (`CONTRIBUTING.md`, Schritt 5).
5. **Abschluss.** Kriterien 1–5, `CHANGELOG.md`, `docs/84` (Amendments und Log-Eintrag),
   `docs/76` (`# pass 667`), `docs/README.md`, `status: active`, `## Review`, `## Log`.

## Bekannte Lücken (2026-12-05)

- **Die Subtag-Regel ist eine Wiederholung.** Sie steht in `docs/84`; ein gemeinsamer Helfer wäre
  besser, ist aber nicht Teil dieser Spec.
- **Das Menü ist eine zweite Quelle.** Diese Spec liest die Spuren aus dem Modell. Weichen Menü
  und Modell ab, gilt das Modell; die 9 = 7 + 2-Arithmetik ist der einzige Beleg für die
  `captionTracks` dieses Videos.
- **Mehrere Sprachen, keine passende:** dann bleibt es beim Index — auch wenn der auf eine
  dritte Sprache zeigt. Das ist gewollt, aber es heißt, `language` kann weiterhin eine andere
  Sprache liefern, wenn das Video die gewünschte nicht hat.
- **Eine Spur mit Namen und leerer `vssId` bleibt wählbar.** Kein Bestandsfilter prüft `vssId`;
  diese Spec folgt dem Bestand. Ob eine solche Spur lesbar ist, hängt am Pfad (Menüklick über
  `name`, Draht über `lang`/`kind`) — gemessen ist die Form nicht.
- **Ohne die passende Tonspur gibt es keine Sprachwahl.** Die Untertitelspur-Wahl hängt hinter
  der Tonspur-Wahl; ein Video mit `de`-Untertiteln, aber ohne `de`-Tonspur, antwortet weiter
  `No track matches the language`.

## Open questions

Keine.

## Amendments to previous spec docs

| Spec | Stelle | Steht dort | Wird zu |
|---|---|---|---|
| `docs/84-sprache-waehlen.md` | `:82` (Vertrag, „Die gelieferte Sprache") | die gewählte Tonspur, **und die Untertitelspur, auf die ihr `defaultCaptionTrackIndex` zeigt** | zuerst eine Untertitelspur in der Sprache des Arguments, sonst der Index (`docs/85`) |
| `docs/84-sprache-waehlen.md` | Kriterium 4 (`:175–182`) | blockiert, solange eine `de`-Untertitelspur da ist und `deliveredLanguage` nicht deutsch ist | bleibt gültig; `docs/85` erfüllt es. Der dritte Arm von Fall 2 (`test/extension.test.js:16913`) wird von `docs/85` umgeschrieben |
| `docs/84-sprache-waehlen.md` | Fall 2, dritter Arm (`:135–136`) | Spuren `en`+`fr`, kein Index, `language: "fr"` ⇒ `transcript_failed` | ⇒ die französische Spur wird gelesen (`requestedLanguage: "fr-FR"`, `deliveredLanguage: "fr"`); ein vierter Arm behält die Ablehnung ohne `language` |
| `docs/84-sprache-waehlen.md` | `:289–291` (Log, „der Rückfall aus `docs/33` greift") | der Rückfall aus `docs/33` | der Index der gewählten Tonspur zeigt auf die englische Spur; die Präferenz ab `:5313` läuft unter `language` nicht (`bridge.js:5312`) |
| `docs/84-sprache-waehlen.md` | `:209–210` („`language` wählt die Tonspur, **nicht die Untertitelsprache**") | die Tonspur, nicht die Untertitelsprache | die Tonspur **und**, wenn vorhanden, die Untertitelspur derselben Sprache (`docs/85`) |

## Review

| Runde | Datum | Urteil | Grund |
|---|---|---|---|
| 1 | 2026-12-05 | `nicht bestanden` | die Diagnose war unbelegt und falsch (heute greift der **Index**-Pfad `bridge.js:5312`, nicht der fehlende Index); Fall 1 prüfte den falschen Pfad; der dritte Arm von `docs/84` Fall 2 (`test/extension.test.js:16913`) wird rot und war nicht genannt; `## Amendments` fehlte; die Boundary verbot `docs/**` und schwieg zu `CHANGELOG.md`; die Fallzahl hatte keine Zahl; zwei Vertragslücken (zwei hochgeladene Treffer, `language: "en"`); der „Rückfall aus `docs/33`" war der falsche Rückfall |
| 2 | 2026-12-05 | `nicht bestanden` | die Fallzahl war falsch (vier neue Fälle ergeben 667, nicht 665); Fall 4 war heute schon grün und damit kein Rot-Beweis; der wiederverwendete Satz aus `:5375` behauptete einen fehlenden Index, den Schritt 1 nicht voraussetzt; `:5375` war außerdem die falsche Zeile für „points at no subtitle track" (`:5293–5298`); Fall 2 prüfte den Index nicht; der Umbau löschte den einzigen Fall für „mehrere Sprachen ohne Index"; Fall 3 war nur am Meldungstext rot; zwei Amendments fehlten |
| 3 | 2026-12-05 | `nicht bestanden` | Kriterium 2 war heute schon grün und der vierte Arm hing an keinem Kriterium; der neue Satz war in drei Fassungen widersprüchlich (IDs gegen Labels, `de-2` in keinem Fall) und von keinem Kriterium gepinnt; `docs/84:289–291` behauptete weiter die widerlegte Diagnose ohne Amendments-Zeile; Fall 4s Träger war als Objektliteral mit zwei `en`-Schlüsseln nicht baubar |
| 4 | 2026-12-05 | `nicht bestanden` | der Vertrag behauptete, `isUsableTranscriptTrack` filtere leere `vssId`/`name` — sie prüft nur Typen, und `""` ist ein String; gemessen stand danach `, Deutsch (de)` in der agentengelesenen Meldung, ohne dass ein Kriterium rot wurde. Dazu: „zwei automatische ⇒ Ablehnung“ hatte keinen Fall, „Player-Menü“ war das falsche Panel, und Kriterium 2 las sich vakuos |
| 5 | 2026-12-05 | `nicht bestanden` | die `vssId`-Hälfte des Kandidatenfilters hatte keine Quelle und keinen Fall — keine der drei zitierten Bestandsstellen prüft `vssId`, und ein Umsetzer, der nur `name` prüft, bestand alle Kriterien; die Sortierung des neuen Satzes war nicht gepinnt (Fall 3 lieferte schon sortiert); der Anlass mischte zwei Läufe; der Dev-Plan schrieb Fall 2 nirgends |
| 6 | 2026-12-05 | im Review | Runde-5-Befunde eingearbeitet |
| 7 | 2026-12-05 | gebaut und abgenommen | vier neue Fälle plus ein umgeschriebener Arm; Rot-Beweise am alten Code in beiden Richtungen; vier Mutantenproben (Schritt 1 weg ⇒ 4 rot, `name`-Filter weg ⇒ nur Fall 3, `sort()` weg ⇒ nur Fall 3, Präferenz wieder an ⇒ der neue Arm in Fall 2); `npm test` 663 → 667, kein Artefakt berührt |
| 5 | 2026-12-05 | im Review | Runde-4-Befunde eingearbeitet |

## Log

- **2026-12-05, angelegt.** Anlass: `docs/84` Kriterium 4 blockiert live.
- **2026-12-05, Runde 1 eingearbeitet.** Der Prüfer hat die Diagnose in einer Kopie gemessen und
  widerlegt: ein **fehlender** Index hätte abgelehnt (`transcriptTrackWithoutIndex`, `:5355`),
  nicht Englisch geliefert. Der Live-Text kommt aus `:5312`, wo der Index auf die englische Spur
  zeigt. Anlass, Fall 1 und die Bekannten Lücken sind entsprechend umgeschrieben; Fall 1 baut
  jetzt einen **brauchbaren** Index auf die `en`-Spur. Dazu: der dritte Arm von
  `test/extension.test.js:16913` wird in der Boundary und in Stufe 3 genannt, `## Amendments`
  für `docs/84` ergänzt, `docs/76`/`docs/README.md`/`CHANGELOG.md` in die Boundary, `# pass 667`
  als eigenes Kriterium, zwei Vertragslücken geschlossen (zwei hochgeladene Treffer ⇒ Ablehnung,
  `en` folgt derselben Regel), der Rückfall heißt jetzt `transcriptTrackWithoutIndex`, und die
  Anker sind berichtigt (`:5288`, `:5312`, `docs/33:155–160`).

- **2026-12-05, Runde 2 eingearbeitet.** Die Zahl ist **667** (vier neue Fälle, nicht zwei). Fall 4
  bekommt einen Träger — zwei `en`-Spuren unterscheiden sich nur in Text und Adresse, sonst wäre
  er grün ohne Schritt 1. Der Mehrdeutigkeitssatz ist **neu** (parallel zu
  `ambiguousLanguageTracksMessageFor`, `:5210`), weil „Without an original-track index" hier
  falsch wäre; das Non-goal nennt die Ausnahme. Der Beleg für „points at no subtitle track"
  zeigt auf `:5293–5298`. Fall 2 setzt den Index nach dem Entfernen auf `0`, Fall 3 bekommt
  einen Index auf eine dritte Spur, damit der alte Pfad ihn rot macht. Der umgeschriebene Arm
  behält einen vierten Arm für „mehrere Sprachen ohne Index". Dazu: die Wahl muss **vor** der
  Index-Prüfung greifen (`:5290–5311`), sonst bleibt der umgeschriebene Arm rot; zwei weitere
  Amendments zu `docs/84` (`:135–136`, `:209–210`); Kriterium 4 nennt die Befehle für `# fail 0`
  und `# cancelled 0`; Stufe 4 und 5 trennen Betreiber- und Umsetzer-Arbeit; eine bekannte
  Lücke für „Untertitelsprache ohne passende Tonspur".

- **2026-12-05, Runde 3 eingearbeitet.** Kriterium 2 ist dreiteilig: der Fallname, `grep -cF
  'deliveredLanguage, "fr"'` ⇒ `3` (heute `2`) und `grep -cF 'points at no subtitle track'` ⇒ `1`
  (der vierte Arm). Der neue Satz ist jetzt gepinnt (eigenes Kriterium 3) und nennt **Labels**
  nach `transcriptTrackLabel`, nicht IDs; Fall 3 trägt genau diese Labels (`Deutsch (de)`,
  `Deutsch 2 (de-2)`). Fünfte Amendments-Zeile für `docs/84:289–291`. Fall 4 nennt die
  Cue-Schlüssel `en` und `en/asr` (wie `cuesKeyOf`, `:15740`). Dazu: Anlass zitiert
  `docs/84:262–268` und `:282–287` statt `:283–286`; der dritte Arm steht als
  `:16906–16935`, und die Zeile `:16934` fällt beim Umbau weg (Stufe 3 nennt sie); Kandidaten
  sind nur brauchbare Spuren (`isUsableTranscriptTrack`, `:5306`).
  **Nicht geteilt:** die vier offenen Punkte sind eine Kriteriumszeile, ein Satz im Vertrag,
  ein Fixture-Schlüssel und eine Amendments-Zeile — kein neuer Zuschnitt. Die Entscheidung steht
  hier, damit der nächste Leser sie nicht suchen muss.

- **2026-12-05, Runde 4 eingearbeitet.** Der Kandidatenfilter heißt jetzt „`isUsableTranscriptTrack`
  **und** nicht-leere `vssId` und `name`", mit dem Beleg, dass die Funktion nur Typen prüft und der
  Bestand an drei Stellen nachfiltert. Fall 3 hat zwei weitere Arme: **leeres Label** (die Spur
  fällt aus den Kandidaten, genau eine bleibt ⇒ `deliveredLanguage: "de"`) und **zwei
  automatische** (⇒ Ablehnung). Beides in Fall 3, damit die Zahl bei `667` bleibt. Das Panel
  heißt „Untertitel-Panel", nicht „Player-Menü". Kriterium 2 sagt, welche der drei Zahlen heute
  schon `1` ist und welche fällt.

- **2026-12-05, Runde 5 eingearbeitet.** Der Kandidatenfilter ist jetzt `isUsableTranscriptTrack`
  **und** `name !== ""`; `vssId` ist **nicht** gefordert, weil keine der drei Bestandsstellen das
  Feld prüft — eine Spur mit Namen und leerer `vssId` bleibt wählbar und steht als Bekannte
  Lücke. Fall 3 stellt die Modellreihenfolge auf `Deutsch 2 (de-2)` vor `Deutsch (de)`, damit ein
  fehlendes `sort()` auffällt. Der Anlass trennt die zwei Läufe (`de` aus `docs/84:262–268`, die
  vier anderen aus `:282–287`). Stufe 2 schreibt Fall 2 mit. Kriterium 1 endet auf `$`, Kriterium 2
  bindet die mittlere Zahl per `sed` an den Fall.

- **2026-12-05, gebaut und abgenommen.** `transcriptCaptionTrackForLanguageOf` (neu, `:5322`) wählt
  vor der Index-Prüfung; `ambiguousCaptionTracksMessageFor` (`:5227`) trägt den neuen Satz,
  parallel zu `:5210`. Vier neue Fälle und ein umgeschriebener Arm mit viertem Arm.
  `npm test` 663 → **667**, `# fail 0`, `# cancelled 0`; `npm run check` 45 Dateien;
  `parity --check` `7/7`; `git status` über `bridge-rs`, Artefakte und `chromium` ⇒ `0`.
  **Vier Mutantenproben:** Schritt 1 weggelassen ⇒ Fälle 1, 3, 4 und der umgeschriebene Arm rot;
  `name`-Filter weggelassen ⇒ nur Fall 3 mit `(, Deutsch (de))`; `sort()` weggelassen ⇒ nur
  Fall 3; Präferenz aus `docs/33` unter `language` wieder an ⇒ **zuerst nichts** — deshalb hat der
  Umsetzer Fall 2 um einen zweiten Arm ergänzt (`deliveredLanguage: "it"`), der genau das fängt.
  **Abweichung von Kriterium 2:** der `sed`-Schnitt liefert heute `1` und nach dem Bau `2`, nicht
  `2`/`3` — die `3` gilt dateiweit. Das Kriterium nennt jetzt die gemessene Zahl.
  **Offen: der Live-Beleg** (Kriterium 6, Betreiber).

- **2026-12-06, Live-Beleg (Kriterium 6) erfüllt.** Am laufenden Dienst, neu geladene Erweiterung
  (`0.9.0`), neu installierte Bridge: `<video-8-spuren>` mit `language: "de"` über den
  HTTP-Endpunkt ⇒

  ```
  requestedLanguage: "de-DE"   deliveredLanguage: "de"   totalChars: 10784
  erste Segmentzeile: "Nur 48 Stunden nachdem ein 240 -"
  ```

  Vor dem Inkrement lieferte derselbe Aufruf `deliveredLanguage: "en"` mit englischem Text
  (`docs/84:262–268`). Beides steht, Feld **und** Text. **Kriterium 6 ist erfüllt.**
