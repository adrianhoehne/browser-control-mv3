---
description: language wählt die Tonspur, die drei Meldungen sagen was passiert ist, und deliveredLanguage zeigt, was wirklich kam. Zweiter Teil der Teilung aus der zehnten Gate-Runde.
status: proposed
---

# Die Sprache wird gewählt

Zweiter Teil der Teilung. `docs/83` bringt das Argument ins Schema; hier wird es benutzt. Der
Unterschied ist die Reichweite: dieses Inkrement fasst **keine** Artefaktzeile an.

## Anlass

`<video-8-spuren>` trägt acht Tonspuren (`docs/80`). Nach `docs/80` wird die Originalspur
erkannt — aber wer die **deutsche** Dub-Spur lesen will, hat keinen Weg.

**Die zweite Hälfte des Problems.** Der Audiotrack allein entscheidet die Antwort nicht:
`transcriptTargetTrackOf` (`extension/bridge.js:5082`) liest den `defaultCaptionTrackIndex`
der gewählten Tonspur. Fehlt der Index, greift `transcriptTrackWithoutIndex` (`:5149`): sind
die brauchbaren Untertitelspuren **eine** Sprache, gewinnt diese (hochgeladen vor automatisch,
`:5164–5165`); haben sie **verschiedene** Sprachen, endet der Lauf mit `transcript_failed`
(`:5160`). Ein `language`, das nur den Audiotrack wählt, kann also eine andere Sprache liefern
oder scheitern, ohne dass es jemand merkt. Deshalb gehört `deliveredLanguage` in den Vertrag.

## Ziel

1. **Der Aufrufer nennt die Sprache.** `language` wählt die Tonspur; ohne das Argument bleibt
   es bei `docs/80`.
2. **Die Wahl ist reproduzierbar.** Bei mehreren Treffern entscheidet die Originalspur-Regel
   aus `docs/80`, und beide Listen im Text sind sortiert.
3. **Die Meldungen sagen, was passiert ist** — kein Treffer, mehrere Treffer, leere Liste.
4. **Die Antwort zeigt, was kam.** `requestedLanguage` nennt die gewählte Tonspur,
   `deliveredLanguage` die gelesene Datei; eine Abweichung wird gemeldet, nicht abgelehnt.
5. **Der Betreiber belegt es.** Kriterium 6.

## Der Vertrag

**Die Wahl.** Kandidaten sind die Spuren, deren Sprachcode passt. Vergleich ohne Rücksicht auf
Groß- und Kleinschreibung, und zwar auf **ganze Subtags**: `de` trifft `de-DE.10` und
`de-AT.10`, aber nicht `id.10`; `en-US` trifft `en-US.4`; `i` trifft nichts, weil kein
Sprachcode `i` ist; `DE` findet `de-DE.10`.

1. Genau eine ⇒ diese.
2. Mehrere ⇒ die Originalspur-Erkennung aus `docs/80`. **Wirft `docs/80` eine Ablehnung,
   ersetzt die Sprachmeldung sie:** bei `de-DE.10` und `de-AT.10` fände die Erkennung keinen
   Kandidaten („no audio track without the dub suffix .3 or .10“); hier steht dann die
   Mehrdeutigkeitsmeldung unten.
3. Keine ⇒ Ablehnung mit den bekannten Sprachen.

**Die Meldungen, wörtlich.** Kein Treffer (der eingesetzte Wert wird auf die **ersten 40
Zeichen** gekürzt, ohne Auslassungszeichen — gewählt, nicht gemessen, damit eine
Aufrufer-Eingabe nicht ungekürzt zurückkommt):

```
No track matches the language "xx". The video carries: de-DE, en-US, es-US, fr-FR, hi, id, it, pt-BR.
```

Namenlose Tonspuren fallen aus der Liste (`audioTrackId: ""`); trägt **keine** Spur einen
Namen, steht dort:

```
No track matches the language "xx". The video names no audio track.
```

Mehrere Spuren derselben Sprache:

```
The tracks of the language "de" are not unambiguous (de-AT.10, de-DE.10).
```

Der Sprachcode in der Liste ist der Teil vor dem Punkt (`de-DE.10` ⇒ `de-DE`), doppelte Namen
einmal. **Beide Listen werden mit `sort()` sortiert**, wie in `docs/80` — die Reihenfolge der
Modellspuren wechselt zwischen zwei Aufrufen, also darf der Satz nicht von ihr abhängen.

**Was `requestedLanguage` nennt.** Bei gesetztem `language` den Sprachcode der **gewählten
Tonspur**, nicht den der Untertitelspur. Ohne `language` bleibt es, wie es ist.

**Die gelieferte Sprache.** `deliveredLanguage` nennt die Sprache der gelesenen Datei. Weicht
sie von `language` ab, bleibt der Lauf gültig — die Antwort ist die Wahrheit über eine andere
Spur, und der Betreiber sieht es am Feld.

## Non-goals

- **Kein Schema.** Das Argument und seine Prüfungen sind `docs/83`; dieses Inkrement baut
  darauf.
- **Kein `tlang`.** Eine übersetzte Untertitelspur bleibt beim Menü.
- **Keine Änderung an der Originalspur-Erkennung.** Sie ist `docs/80`.
- **Chromium zuerst nicht.**

## Touch boundary

| Datei | Änderung |
|---|---|
| `extension/bridge.js` | die Wahl mit `language` und die drei Meldungen |
| `test/extension.test.js` | fünf Fälle |

**Alle Zeilenanker sind der Stand nach `docs/82` und `docs/83`.**

Nicht angefasst: `bridge-rs/**`, `scripts/parity/expected/**`, `chromium/**`.

## Testing

1. **Das Argument wählt:** Modell mit `de-DE.10, en-US.4, fr-FR.10`, `id.10` und einer
   Untertitelspur `fr`; `language: "fr"` ⇒ der Lauf liest die französische Spur
   (`requestedLanguage: "fr-FR"`). Dazu die Sonden, die einen naiven Vergleich ausschließen:
   `language: "i"` ⇒ **kein** Kandidat (im Modell steht `id.10`, also träfe `startsWith` es),
   und `language: "DE"` ⇒ `de-DE.10` (ohne Kleinschreibung kein Treffer). Name:
   `transcript_withALanguage_shouldPickThatTrack`.
2. **Die Antwort nennt das Gelieferte:** Modell mit **zwei** Untertitelsprachen (`en`, `fr`);
   die gewählte Tonspur trägt `defaultCaptionTrackIndex` auf die französische Spur ⇒
   `requestedLanguage: "fr-FR"` **und** `deliveredLanguage: "fr"`. Ohne Index und mit **einer**
   Untertitelsprache (`en`) ⇒ `deliveredLanguage: "en"` (Ein-Sprachen-Regel). Ohne Index und
   mit **zwei** ⇒ `transcript_failed` („points at no subtitle track"). Der erste Zweig ist
   heute rot, weil `requestedLanguage` den Code der Zielspur trägt. Name:
   `transcript_withALanguage_shouldReportTheDeliveredLanguage`.
3. **Zwei Spuren derselben Sprache:** `de-DE.10` und `de-AT.10`, `language: "de"` ⇒ Ablehnung,
   `(de-AT.10, de-DE.10)` in dieser Ordnung. Name:
   `transcript_withTwoMatchingTracks_shouldRefuseAndNameThem`.
4. **Eine unbekannte Sprache:** `language: "xx"` ⇒ Ablehnung mit der sortierten Sprachliste.
   Name: `transcript_withAnUnknownLanguage_shouldNameTheKnownOnes`.
5. **Die Kürzung:** `language` mit 60 Zeichen, kein Treffer ⇒ die Meldung spiegelt **genau die
   ersten 40 Zeichen**, ohne Auslassungszeichen. Name:
   `transcript_withALongLanguage_shouldShortenItInTheMessage`.

## Acceptance criteria

1. **Fünf Fälle, grün:**
   `npm test 2>&1 | grep -cE '^ok [0-9]+ - transcript_with(ALanguage_shouldPickThatTrack|ALanguage_shouldReportTheDeliveredLanguage|TwoMatchingTracks_shouldRefuseAndNameThem|AnUnknownLanguage_shouldNameTheKnownOnes|ALongLanguage_shouldShortenItInTheMessage)'`
   ⇒ `5`.
2. **Die Ordnung ist festgeschrieben:** Fall 3 prüft den ganzen Satz wörtlich, also auch die
   Reihenfolge; Kriterium 1 zählt ihn.
3. **Nichts am Schema bewegt sich:**
   `git diff --name-only 4c48950 -- bridge-rs/ scripts/parity/expected/` ⇒ keine Ausgabe;
   `bash scripts/parity.sh --impl rust --check` ⇒ `7/7 wie erwartet`.
4. **Der Live-Beleg (Betreiber):** `<video-8-spuren>` mit `language: "de"` ⇒ die Antwort trägt
   Text und ein `deliveredLanguage`. **Das Feld muss deutsch sein** (`de` oder `de-DE`; der
   gemessene Wert steht im Log); ist es `en` oder eine andere Sprache, blockiert der Befund die
   Abnahme. Trägt das Video für die Tonspur keinen `defaultCaptionTrackIndex` und hat mehrere
   Untertitelsprachen, ist der zulässige Ausgang `transcript_failed` mit „points at no subtitle
   track“; auch der steht im Log. Das ist die Grenze zwischen Werkzeuglauf (darf scheitern) und
   Abnahme (liest den Ausgang).
5. **Nichts anderes bewegt sich:** `npm test` ⇒ `# fail 0`, `# cancelled 0`; `npm run check`
   ⇒ Exit 0.

## Dev plan

1. **Die Wahl.** `language` durchreichen, Sprachcode-Ableitung (`de-DE.10` ⇒ `de-DE`, doppelt
   einmal), Sortierung der Liste. Fälle 1, 3 und 4 zuerst schreiben und rot sehen — Fall 1 über
   die Sonden, nicht über einen `startsWith`-Vergleich. Proof je Fall:
   `grep -cE '^not ok [0-9]+ - <Fallname>'` ⇒ `1` vorher, `grep -cE '^ok [0-9]+ - <Fallname>'`
   ⇒ `1` danach.
2. **Die drei Meldungen.** Kein Treffer, namenlose Liste, Mehrdeutigkeit; Kürzung auf die ersten
   40 Zeichen. Fall 5 zuerst rot. Proof: `^not ok` ⇒ `1` vorher, mit Fallnamen.
3. **Das Gelieferte.** Fall 2 mit seinen drei Zweigen; `requestedLanguage` nennt die Tonspur.
   Proof: `grep -cE '^not ok [0-9]+ - transcript_withALanguage_shouldReportTheDeliveredLanguage'`
   ⇒ `1` vorher (heute trägt das Feld den Code der Zielspur).
4. **Der Live-Beleg.** `<video-8-spuren>` mit `language: "de"`, Wert in den Log.
5. **Abschluss.** Kriterien 1–5, `CHANGELOG.md`; `docs/33`-Amendments ziehen, `docs/76`
   Kriterium 6. Danach Orchestrator-Arbeit: `docs/README.md`, `status: active`, `## Review`,
   `## Log`.

## Bekannte Lücken (2026-12-03)

- **Die 40 Zeichen sind gewählt, nicht gemessen** (wie `TRANSCRIPT_CAPTION_WIRE_LIMIT` in
  `docs/34`). Der Fall prüft, dass die Kürzung bei 40 endet.
- **`language` wählt die Tonspur, nicht die Untertitelsprache.** Eine übersetzte
  Untertitelspur bleibt beim Menü; `tlang` wäre der nächste Schritt.
- **Weicht `deliveredLanguage` ab, ist der Lauf trotzdem gültig.** Das ist Absicht: die Antwort
  zeigt die Wahrheit, statt zu raten.
- **Beschreibung und Handbuch-`## Returns` nennen `language` nicht** (siehe `docs/83`).
- **Chromium bleibt zurück.**

## Open questions

Keine.

## Amendments to previous spec docs

| Spec | Stelle | Steht dort | Wird zu |
|---|---|---|---|
| `docs/33-spurwahl.md` | `:57–62` und Kriterium 7 (`:608–609`) | „`requestedLanguage` ist der `languageCode` der Zielspur … eine Abweichung wäre ein Fehler“ | mit `language` nennt `requestedLanguage` die **Tonspur**; eine Abweichung der gelieferten Sprache wird über `deliveredLanguage` gemeldet, nicht abgelehnt. Ohne `language` bleibt die alte Regel |
| `docs/76-chromium-socket.md` | Kriterium 6 (`:134`) | `# pass 653` (nach `docs/83`) | `658` (fünf Fälle aus diesem Inkrement), datierter Nachtrag |

## Review

| Runde | Datum | Urteil | Grund |
|---|---|---|---|
| 1 | 2026-12-03 | im Review | Neu geschnitten aus dem Dokument, das in Runde 10 sechsmal blockiert wurde: hier bleibt die Wahl samt Meldungen und `deliveredLanguage`, ohne eine Artefaktzeile |

## Log

- **2026-12-03, angelegt.** Geteilt nach `CONTRIBUTING.md`, Schritt 4 (sechster Block).
  Die Runde-9- und Runde-10-Befunde, die hierher gehören, sind eingearbeitet: Fall 2 ist jetzt
  in seinem ersten Zweig heute rot (zwei Untertitelsprachen, `requestedLanguage`), die Sonde
  `language: "i"` steht gegen ein Modell **mit** `id.10`, die Kürzung heißt „genau die ersten
  40 Zeichen", und beide Listen sind sortiert. Die Regel „ein falscher Typ gehört zur Bridge"
  bleibt in `docs/83`; hier gibt es keine Typ- und keine Leerwertprüfung.
