---
description: Mit language liefert browser_transcript englischen Text, obwohl das Video eine Untertitelspur in der gewünschten Sprache trägt — der Index der Tonspur zeigt dorthin. Die Sprache soll auch die Untertitelspur wählen.
status: proposed
---

# Die Sprache wählt auch die Untertitelspur

## Anlass

`docs/84` hat `language` eingebaut: das Argument wählt die **Tonspur**, `requestedLanguage` nennt
sie, `deliveredLanguage` sagt, welche Sprache die gelesene Datei trägt.

**Gemessen am 2026-12-05** an `<video-8-spuren>` über den HTTP-Endpunkt der Bridge:

| `language` | `requestedLanguage` | `deliveredLanguage` | `totalChars` |
|---|---|---|---|
| `en` | `en-US` | `en` | 8 798 |
| `de` | `de-DE` | `en` | 8 798 |
| `fr` | `fr-FR` | `en` | 8 798 |
| `hi` | `hi` | `en` | 8 798 |

Dasselbe Ergebnis in `docs/84:283–286`. Alle vier Aufrufe liefern denselben englischen Text,
obwohl `requestedLanguage` die gewählte Tonspur nennt.

**Die Ursache ist der Index, nicht ein fehlender Index.** Das Player-Menü führt neun Einträge,
darunter „Deutsch (automatisch erzeugt)". Nach der Menü-Arithmetik aus `docs/33` (M16:
`TRANSCRIPT_MENU_EXTRA_ENTRIES = 2`, `bridge.js:176–180`) sind das **sieben `captionTracks`** —
eine deutsche ist dabei. Heute liest der Code den `defaultCaptionTrackIndex` der gewählten
Tonspur (`bridge.js:5312`: `if (namedLanguage) return originalTrack;`). Zeigt der Index auf die
englische Spur, liefert der Lauf englischen Text, und die deutsche Spur bleibt liegen.

**Fehlte der Index, wäre es nicht Englisch.** `transcriptTrackWithoutIndex` (`:5355`) lehnt bei
gemischtsprachiger Liste ab (`:5375`, „The video's original track points at no subtitle track.").
Der Live-Text kann also nur aus dem Index-Pfad stammen; die beiden Zweige sind unterscheidbar.

## Ziel

1. **Mit `language` liest das Werkzeug eine Untertitelspur dieser Sprache**, wenn es eine gibt —
   unabhängig davon, wohin der Index der Tonspur zeigt.
2. **`deliveredLanguage` passt zu `language`**, solange eine passende Spur da ist.
3. **Ohne passende Spur bleibt es beim heutigen Verhalten**: Index-Spur lesen, sonst
   `transcriptTrackWithoutIndex`, sonst benannte Ablehnung.
4. **Der Betreiber belegt es** an `<video-8-spuren>` (Kriterium 5).

## Der Vertrag

**Die Reihenfolge der Untertitelspur-Wahl, wenn `language` gesetzt ist** (Schritt 1 ist der
neue; er ersetzt den heutigen `if (namedLanguage) return originalTrack;` in `:5312`):

1. Untertitelspuren, deren Sprachcode zu `language` passt (Subtag-Regel aus `docs/84`).
   - Genau eine ⇒ diese.
   - Mehrere ⇒ die Rangfolge aus `docs/33:155–160`: **eine** hochgeladene gewinnt gegen
     automatische; **zwei** hochgeladene sind eine benannte Ablehnung, mit dem bestehenden Satz
     aus `:5375` (die Meldung nennt die beiden IDs).
2. Keine passende ⇒ der heutige Weg, unverändert: `defaultCaptionTrackIndex` (`:5312`), sonst
   `transcriptTrackWithoutIndex` (`:5355`). **Es gibt keinen Rückfall auf die englisch/de-
   Präferenz aus `docs/33`** — die läuft unter gesetztem `language` nicht (`:5264–5271`).

**`language: "en"` folgt derselben Regel.** Heute entscheidet bei zwei englischen Spuren der
Index (`:5312`); nach Schritt 1 entscheidet die Rangfolge. Ist die hochgeladene die einzige
hochgeladene, wird sie gelesen — auch wenn der Index auf die automatische zeigt.

**Wo die Wahl sitzt.** `transcriptCaptionTrackForAudioTrackOf` (`:5288`) sieht heute nur den
Boolean `namedLanguage` (`:5279`, `:5288`). Die Signatur bekommt `language` und macht die Wahl
dort, wo auch der Index gelesen wird — oder `transcriptTargetTrackOf` (`:5274`) wählt vor und
reicht die Spur hinein. Der Bau entscheidet das; der Vertrag bindet nur das Ergebnis.

**Was sich nicht ändert.** Ohne `language` bleibt alles wie heute. Die drei Meldungen aus
`docs/84` bleiben. `requestedLanguage` nennt weiter die Tonspur.

## Non-goals

- **Kein `tlang`.** Eine *übersetzte* Untertitelspur bleibt beim Menü.
- **Keine Änderung an der Tonspur-Wahl** (`docs/84`).
- **Kein neuer Meldungstext.** Für „zwei hochgeladene" gilt der bestehende Satz aus `:5375`.
- **Chromium zuerst nicht.**

## Touch boundary

| Datei | Änderung |
|---|---|
| `extension/bridge.js` | die Untertitelspur-Wahl (`transcriptCaptionTrackForAudioTrackOf`, `:5288`) |
| `test/extension.test.js` | zwei neue Fälle; der dritte Arm von `transcript_withALanguage_shouldReportTheDeliveredLanguage` (`:16913`) wird **in place** umgeschrieben (er verlangt heute `ok:false` und wird nach Schritt 1 grün) |
| `docs/84-sprache-waehlen.md` | Amendments-Zeile und datierter Log-Eintrag (Orchestrator) |
| `docs/76-chromium-socket.md` | Kriterium 6 (`:134`) auf `# pass 665` |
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
2. **Ohne passende Spur bleibt der Index:** dasselbe Modell ohne `de`-Spur; `language: "de"` ⇒
   `deliveredLanguage: "en"` (die Index-Spur). Name:
   `transcript_withoutAMatchingCaptionTrack_shouldReadTheIndexTrack`.
3. **Zwei hochgeladene passende Spuren:** `de` und `de-AT`, beide hochgeladen, `language: "de"`
   ⇒ `transcript_failed` mit dem Satz aus `:5375` und beiden IDs. Name:
   `transcript_withTwoMatchingUploadedTracks_shouldRefuse`.
4. **`en` folgt derselben Regel:** Spuren `a.en` (automatisch) und `.en` (hochgeladen), Index auf
   die automatische, `language: "en"` ⇒ die hochgeladene. Name:
   `transcript_withAnEnglishLanguage_shouldPreferTheUploadedTrack`.
5. **Der Altfall bleibt:** `transcript_trackForOriginalAudio_withASingleTrackWithoutId` bleibt
   grün — Wächter.

Der umgeschriebene Arm aus `docs/84` (Fall 2, dritter Arm: Spuren `en`+`fr`, kein Index,
`language: "fr"`) liest nach Schritt 1 die französische Spur und prüft `requestedLanguage: "fr-FR"`
**und** `deliveredLanguage: "fr"`.

## Acceptance criteria

1. **Fünf Fälle, grün:**
   `npm test 2>&1 | grep -cE '^ok [0-9]+ - transcript_(withALanguage_shouldReadTheMatchingCaptionTrack|withoutAMatchingCaptionTrack_shouldReadTheIndexTrack|withTwoMatchingUploadedTracks_shouldRefuse|withAnEnglishLanguage_shouldPreferTheUploadedTrack|trackForOriginalAudio_withASingleTrackWithoutId)'`
   ⇒ `5`.
2. **Der umgeschriebene Arm ist grün:**
   `npm test 2>&1 | grep -cE '^ok [0-9]+ - transcript_withALanguage_shouldReportTheDeliveredLanguage'`
   ⇒ `1`.
3. **Kein Artefakt bewegt sich:**
   `git status --porcelain --untracked-files=all -- bridge-rs scripts/parity/expected chromium | wc -l`
   ⇒ `0`; `bash scripts/parity.sh --impl rust --check` ⇒ `7/7 wie erwartet`.
4. **Die Fallzahl steht:**
   `npm test 2>&1 | grep -c '^# pass 665'` ⇒ `1`, dazu `# fail 0` und `# cancelled 0`;
   `npm run check` ⇒ Exit 0.
5. **Der Live-Beleg (Betreiber):** `<video-8-spuren>` mit `language: "de"` ⇒
   `deliveredLanguage` beginnt mit `de`, **und** die erste Segmentzeile ist deutsch (der Text,
   nicht nur das Feld). Beides in den Log. **Ohne diesen Haken ist die Spec nicht abgenommen.**

## Dev plan

1. **Der Fall zuerst.** Fall 1 mit Index auf die `en`-Spur schreiben und rot sehen — heute
   liefert derselbe Aufruf `en`. Proof:
   `grep -cE '^not ok [0-9]+ - transcript_withALanguage_shouldReadTheMatchingCaptionTrack'` ⇒ `1`
   vorher, `^ok …` ⇒ `1` danach.
2. **Die Wahl.** Schritt 1 aus dem Vertrag einbauen (Signatur bekommt `language`), inklusive der
   Rangfolge für mehrere passende Spuren. Fälle 3 und 4 zuerst rot; Fall 2 und 5 als Wächter
   beobachten (bleiben grün).
3. **Der alte Arm.** Den dritten Arm von `transcript_withALanguage_shouldReportTheDeliveredLanguage`
   (`:16913`) in place umschreiben; er war unter der alten Regel `ok:false`. Proof: Kriterium 2.
4. **Der Live-Beleg.** `<video-8-spuren>` mit `language: "de"` über den HTTP-Endpunkt;
   `deliveredLanguage` und erste Segmentzeile in den Log.
5. **Abschluss.** Kriterien 1–5, `CHANGELOG.md`, `docs/84` (Amendments und Log-Eintrag),
   `docs/76` (`# pass 665`), `docs/README.md`, `status: active`, `## Review`, `## Log`.

## Bekannte Lücken (2026-12-05)

- **Die Subtag-Regel ist eine Wiederholung.** Sie steht in `docs/84`; ein gemeinsamer Helfer wäre
  besser, ist aber nicht Teil dieser Spec.
- **Das Menü ist eine zweite Quelle.** Diese Spec liest die Spuren aus dem Modell. Weichen Menü
  und Modell ab, gilt das Modell; die 9 = 7 + 2-Arithmetik ist der einzige Beleg für die
  `captionTracks` dieses Videos.
- **Mehrere Sprachen, keine passende:** dann bleibt es beim Index — auch wenn der auf eine
  dritte Sprache zeigt. Das ist gewollt, aber es heißt, `language` kann weiterhin eine andere
  Sprache liefern, wenn das Video die gewünschte nicht hat.

## Open questions

Keine.

## Amendments to previous spec docs

| Spec | Stelle | Steht dort | Wird zu |
|---|---|---|---|
| `docs/84-sprache-waehlen.md` | `:82` (Vertrag, „Die gelieferte Sprache") | die gewählte Tonspur, **und die Untertitelspur, auf die ihr `defaultCaptionTrackIndex` zeigt** | zuerst eine Untertitelspur in der Sprache des Arguments, sonst der Index (`docs/85`) |
| `docs/84-sprache-waehlen.md` | Kriterium 4 (`:175–182`) | blockiert, solange eine `de`-Untertitelspur da ist und `deliveredLanguage` nicht deutsch ist | bleibt gültig; `docs/85` erfüllt es. Der dritte Arm von Fall 2 (`test/extension.test.js:16913`) wird von `docs/85` umgeschrieben |

## Review

| Runde | Datum | Urteil | Grund |
|---|---|---|---|
| 1 | 2026-12-05 | `nicht bestanden` | die Diagnose war unbelegt und falsch (heute greift der **Index**-Pfad `bridge.js:5312`, nicht der fehlende Index); Fall 1 prüfte den falschen Pfad; der dritte Arm von `docs/84` Fall 2 (`test/extension.test.js:16913`) wird rot und war nicht genannt; `## Amendments` fehlte; die Boundary verbot `docs/**` und schwieg zu `CHANGELOG.md`; die Fallzahl hatte keine Zahl; zwei Vertragslücken (zwei hochgeladene Treffer, `language: "en"`); der „Rückfall aus `docs/33`" war der falsche Rückfall |
| 2 | 2026-12-05 | im Review | Runde-1-Befunde eingearbeitet |

## Log

- **2026-12-05, angelegt.** Anlass: `docs/84` Kriterium 4 blockiert live.
- **2026-12-05, Runde 1 eingearbeitet.** Der Prüfer hat die Diagnose in einer Kopie gemessen und
  widerlegt: ein **fehlender** Index hätte abgelehnt (`transcriptTrackWithoutIndex`, `:5355`),
  nicht Englisch geliefert. Der Live-Text kommt aus `:5312`, wo der Index auf die englische Spur
  zeigt. Anlass, Fall 1 und die Bekannten Lücken sind entsprechend umgeschrieben; Fall 1 baut
  jetzt einen **brauchbaren** Index auf die `en`-Spur. Dazu: der dritte Arm von
  `test/extension.test.js:16913` wird in der Boundary und in Stufe 3 genannt, `## Amendments`
  für `docs/84` ergänzt, `docs/76`/`docs/README.md`/`CHANGELOG.md` in die Boundary, `# pass 665`
  als eigenes Kriterium, zwei Vertragslücken geschlossen (zwei hochgeladene Treffer ⇒ Ablehnung,
  `en` folgt derselben Regel), der Rückfall heißt jetzt `transcriptTrackWithoutIndex`, und die
  Anker sind berichtigt (`:5288`, `:5312`, `docs/33:155–160`).
