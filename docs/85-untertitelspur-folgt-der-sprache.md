---
description: Mit language liefert browser_transcript englischen Text, obwohl das Video eine Untertitelspur in der gewünschten Sprache trägt. Die Sprache soll auch die Untertitelspur wählen.
status: proposed
---

# Die Sprache wählt auch die Untertitelspur

## Anlass

`docs/84` hat `language` eingeführt: das Argument wählt die Tonspur, und `deliveredLanguage`
sagt, welche Sprache die gelesene Datei trägt. Der Vertrag lässt den Rückfall aus `docs/33`
zu, wenn die gewählte Tonspur keinen brauchbaren `defaultCaptionTrackIndex` trägt.

**Gemessen am 2026-12-05** an `<video-8-spuren>`. Das Player-Menü führt unter „Untertitel"
neun Einträge, darunter „Deutsch (automatisch erzeugt)". Das Video trägt also eine
`de`-Untertitelspur. Vier Aufrufe über den HTTP-Endpunkt der Bridge:

| `language` | `requestedLanguage` | `deliveredLanguage` | `totalChars` |
|---|---|---|---|
| `en` | `en-US` | `en` | 8 798 |
| `fr` | `fr-FR` | `en` | 8 798 |
| `es` | `es-US` | `en` | 8 798 |
| `hi` | `hi` | `en` | 8 798 |

Alle vier liefern denselben englischen Text. `requestedLanguage` sagt „de-DE", der Text ist
englisch. Die zwei Felder erzählen zwei Geschichten, und der Aufrufer merkt es erst, wenn er
den Text liest.

## Ziel

1. **Mit `language` liest das Werkzeug eine Untertitelspur dieser Sprache, wenn es eine gibt.**
2. **`deliveredLanguage` und `language` passen zusammen**, solange eine passende Spur da ist.
3. **Ohne passende Spur bleibt es beim heutigen Verhalten** — Rückfall und ehrliches
   `deliveredLanguage`.
4. **Der Betreiber belegt es** an `<video-8-spuren>` (Kriterium 5).

## Der Vertrag

**Die Reihenfolge der Untertitelspur-Wahl, wenn `language` gesetzt ist:**

1. Eine Untertitelspur, deren Sprachcode zu `language` passt (gleiche Subtag-Regel wie
   `docs/84`: `de` trifft `de-DE`, nicht `id`). Gibt es genau eine, ist sie es.
2. Gibt es mehrere, gilt die bestehende Reihenfolge aus `docs/33` innerhalb dieser Menge
   (hochgeladen vor automatisch).
3. Gibt es keine, bleibt es bei `docs/84`: `defaultCaptionTrackIndex` der gewählten Tonspur,
   sonst der Rückfall aus `docs/33`.

**Was sich nicht ändert.** Ohne `language` bleibt alles wie heute. Die drei Meldungen aus
`docs/84` bleiben. `requestedLanguage` nennt weiter die Tonspur.

**Die Antwort zeigt die Wahrheit.** Trägt die gelesene Spur die gewünschte Sprache, ist
`deliveredLanguage` deren Sprachcode. Weicht er ab, ist das ein Befund für den Aufrufer — kein
Fehler, aber sichtbar.

## Non-goals

- **Kein `tlang`.** Eine *übersetzte* Untertitelspur bleibt beim Menü.
- **Keine Änderung an der Tonspur-Wahl.** Die steht in `docs/84` und bleibt.
- **Keine Änderung an den Meldungen.**
- **Chromium zuerst nicht.**

## Touch boundary

| Datei | Änderung |
|---|---|
| `extension/bridge.js` | die Untertitelspur-Wahl in `transcriptCaptionTrackForAudioTrackOf` (heute `:5240`) |
| `test/extension.test.js` | zwei Fälle |

Nicht angefasst: `bridge-rs/**`, `scripts/parity/expected/**`, `chromium/**`, `docs/**`.
**Dieses Inkrement fasst kein Artefakt an.**

## Testing

1. **Die Sprache gewinnt:** Modell mit Tonspur `de-DE.10` (ohne brauchbaren Index), einer
   Untertitelspur `en` und einer `de`; `language: "de"` ⇒ `deliveredLanguage: "de"` und der
   deutsche Text. Name: `transcript_withALanguage_shouldReadTheMatchingCaptionTrack`.
2. **Ohne passende Spur bleibt der Rückfall:** dasselbe Modell ohne `de`-Untertitelspur;
   `language: "de"` ⇒ `deliveredLanguage: "en"`. Name:
   `transcript_withoutAMatchingCaptionTrack_shouldFallBack`.
3. **Ohne `language` bleibt alles:** Wächter — der bestehende Fall
   `transcript_trackForOriginalAudio_withASingleTrackWithoutId` bleibt grün.

## Acceptance criteria

1. **Zwei Fälle, grün:**
   `npm test 2>&1 | grep -cE '^ok [0-9]+ - transcript_(withALanguage_shouldReadTheMatchingCaptionTrack|withoutAMatchingCaptionTrack_shouldFallBack)'`
   ⇒ `2`.
2. **Der Altfall bleibt:**
   `npm test 2>&1 | grep -cE '^ok [0-9]+ - transcript_trackForOriginalAudio_withASingleTrackWithoutId'`
   ⇒ `1`.
3. **Kein Artefakt bewegt sich:**
   `git status --porcelain --untracked-files=all -- bridge-rs scripts/parity/expected chromium | wc -l`
   ⇒ `0`; `bash scripts/parity.sh --impl rust --check` ⇒ `7/7 wie erwartet`.
4. **Nichts anderes bewegt sich:** `npm test` ⇒ `# fail 0`, `# cancelled 0`; `npm run check`
   ⇒ Exit 0.
5. **Der Live-Beleg (Betreiber):** `<video-8-spuren>` mit `language: "de"` ⇒
   `deliveredLanguage` beginnt mit `de`. Der Wert kommt in den Log. **Ohne diesen Haken ist die
   Spec nicht abgenommen** — er ist der Grund für dieses Inkrement.

## Dev plan

1. **Der Fall zuerst.** Fall 1 schreiben und rot sehen: heute liefert dasselbe Modell `en`.
   Proof: `grep -cE '^not ok [0-9]+ - transcript_withALanguage_shouldReadTheMatchingCaptionTrack'`
   ⇒ `1` vorher, `^ok …` ⇒ `1` danach.
2. **Die Wahl.** Die drei Schritte aus dem Vertrag in `transcriptCaptionTrackForAudioTrackOf`
   einbauen. Fall 2 als Wächter beobachten (bleibt grün).
3. **Der Live-Beleg.** `<video-8-spuren>` mit `language: "de"` über den HTTP-Endpunkt, Wert in
   den Log.
4. **Abschluss.** Kriterien 1–5, `CHANGELOG.md`, `docs/76` (Fallzahl), `docs/README.md`,
   `status: active`, `## Review`, `## Log`.

## Bekannte Lücken (2026-12-05)

- **Die Subtag-Regel ist eine Wiederholung.** Sie steht in `docs/84` und wird hier erneut
  gebraucht; ein gemeinsamer Helfer wäre besser, ist aber nicht Teil dieser Spec.
- **Das Menü ist eine zweite Quelle.** Diese Spec liest die Spuren aus dem Modell, nicht aus
  dem Player-Menü. Weichen die beiden ab, gilt das Modell.
- **Ob jede Dub-Spur überhaupt einen Index trägt, ist nicht gemessen.** Die vier Messungen
  oben legen nahe, dass dieser Video keine trägt.

## Open questions

Keine.

## Review

| Runde | Datum | Urteil | Grund |
|---|---|---|---|
| 1 | 2026-12-05 | im Review | Neu, aus dem blockierenden Kriterium 4 in `docs/84` |

## Log

- **2026-12-05, angelegt.** Anlass: `docs/84` Kriterium 4 blockiert, weil das Video eine
  `de`-Untertitelspur trägt (Player-Menü, neun Einträge) und `language: "de"` trotzdem
  englischen Text liefert. Vier Sprachen gemessen, alle vier `deliveredLanguage: "en"`.
