---
description: language wählt die Tonspur, die drei Meldungen sagen was passiert ist, und deliveredLanguage zeigt, was wirklich kam. Zweiter Teil der Teilung aus der zehnten Gate-Runde.
status: active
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
`:5164–5165`); haben sie **verschiedene** Sprachen, gibt `:5160` `null` zurück und der Aufrufer wirft
`transcript_failed` (`:5090`). Ein `language`, das nur den Audiotrack wählt, kann also eine andere Sprache liefern
oder scheitern, ohne dass es jemand merkt. Deshalb gehört `deliveredLanguage` in den Vertrag.

## Ziel

1. **Der Aufrufer nennt die Sprache.** `language` wählt die Tonspur; ohne das Argument bleibt
   es bei `docs/80`.
2. **Die Wahl ist reproduzierbar.** Bei mehreren Treffern entscheidet die Originalspur-Regel
   aus `docs/80`, und beide Listen im Text sind sortiert.
3. **Die Meldungen sagen, was passiert ist** — kein Treffer, mehrere Treffer, leere Liste.
4. **Die Antwort zeigt, was kam.** `requestedLanguage` nennt die gewählte Tonspur,
   `deliveredLanguage` die gelesene Datei; eine Abweichung wird gemeldet, nicht abgelehnt.
5. **Der Betreiber belegt es.** Kriterium 4.

## Der Vertrag

**Die Wahl.** Kandidaten sind die Spuren, deren Sprachcode passt. Vergleich ohne Rücksicht auf
Groß- und Kleinschreibung, und zwar auf **ganze Subtags**: `de` trifft `de-DE.10` und
`de-AT.10`, aber nicht `id.10`; `en-US` trifft `en-US.4`; `i` trifft nichts, weil kein
Sprachcode `i` ist; `DE` findet `de-DE.10`.

1. Genau eine ⇒ diese. Der Aufrufer nennt **mindestens so viel** wie die Spur: `en-US` trifft
   `en-US.4`, aber nicht eine Spur `en`.
2. Mehrere ⇒ die Originalspur-Erkennung aus `docs/80`, **und sie sieht nur die Kandidaten**
   (`transcriptOriginalAudioTrackOf(candidates)`, nicht `model.audioTracks`). Sonst gewinnt bei
   `de-DE.10, de-AT.10, en-US.4` mit `language: "de"` die englische Spur, und der Aufrufer
   bekommt Englisch. **Wirft die Erkennung eine Ablehnung, ersetzt die Sprachmeldung sie:** bei `de-DE.10` und `de-AT.10` fände die Erkennung keinen
   Kandidaten („no audio track without the dub suffix .3 or .10“); hier steht dann die
   Mehrdeutigkeitsmeldung unten.
3. Keine ⇒ Ablehnung mit den bekannten Sprachen.

**Die Meldungen, wörtlich.** Kein Treffer (der eingesetzte Wert wird auf die **ersten 40
Zeichen** gekürzt, ohne Auslassungszeichen, und Steuerzeichen fliegen vorher raus — gewählt,
 nicht gemessen, damit eine Aufrufer-Eingabe weder ungekürzt noch mit Zeilenumbruch
 zurückkommt):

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

In der **Sprachliste** der ersten Meldung steht der Teil vor dem Punkt (`de-DE.10` ⇒ `de-DE`),
doppelte Namen einmal; die Mehrdeutigkeitsmeldung nennt dagegen die vollen IDs (`de-AT.10`).
Auch der eingesetzte Wert in der Mehrdeutigkeitsmeldung wird auf 40 Zeichen gekürzt.
**Beide Listen werden mit `sort()` sortiert**, wie in `docs/80` — die Reihenfolge der
Modellspuren wechselt zwischen zwei Aufrufen, also darf der Satz nicht von ihr abhängen.

**Die englische Präferenz läuft nicht, wenn `language` gesetzt ist.** Ohne `language` gilt die
Regel aus `docs/33`: die Originalspur, sonst Englisch, sonst die Originalspur mit ihrer
Sprache. Mit `language` gilt stattdessen: die gewählte Tonspur, und die Untertitelspur, auf die
ihr `defaultCaptionTrackIndex` zeigt. Ohne diesen Satz könnte Zweig 1 von Fall 2 nie grün
werden — `fr-FR` zeigt auf die französische Spur, `docs/33` würde trotzdem Englisch liefern.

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
| `extension/bridge.js` | die Wahl mit `language` und die drei Meldungen; `requestedLanguage` in `transcriptCaptionResultOf` (`:5288`, heute `target.languageCode`) |
| `test/extension.test.js` | fünf Fälle |
| `docs/33-spurwahl.md` | Amendments (`:57–62`, Kriterium 7 `:608–609`) |
| `docs/76-chromium-socket.md` | Kriterium 6 (`:134`) auf `# pass 658` |
| `CHANGELOG.md` | eine Zeile unter `[Unreleased]` |

**Alle Zeilenanker sind der Stand heute, vor `docs/79`, `docs/80`, `docs/82` und `docs/83`** —
alle vier schreiben `extension/bridge.js`; der Umsetzer prüft jeden Anker vor dem Bau nach.

Nicht angefasst: `bridge-rs/**`, `scripts/parity/expected/**`, `chromium/**` — dieses
Inkrement ändert keine Zeile davon.

## Testing

Datei für alle fünf Fälle: `test/extension.test.js`.

1. **Das Argument wählt, an der geholten Datei geprüft** — der Fall stirbt heute schon an
   `expected 'fr-FR', actual 'en'`; die beiden Sonden werden über Mutanten belegt
   (`startsWith` statt Subtag-Vergleich ⇒ rot, `toLowerCase` weg ⇒ rot): Modell mit `de-DE.10, en-US.4,
   fr-FR.10` und `id.10`; `en-US.4` zeigt auf die `en`-Untertitelspur, `fr-FR.10` auf die
   französische. Ohne `language` liefert der Lauf `deliveredLanguage: "en"`; mit
   `language: "fr"` liefert er `fr`, und `page.fetched[0]` trägt die französische Adresse
   (Muster `docs/80` Fall 1, `transcript_withOneOriginalTrack_shouldPickTheFour`; das Idiom
   steht in `test/extension.test.js:16407`). `requestedLanguage` ist dann `fr-FR`. Dazu die Sonden, die einen
   naiven Vergleich ausschließen: `language: "i"` ⇒ **kein** Kandidat (im Modell steht `id.10`,
   also träfe `startsWith` es) und `language: "DE"` ⇒ `de-DE.10`. Name:
   `transcript_withALanguage_shouldPickThatTrack`.
2. **Die Antwort nennt das Gelieferte:** Modell mit **zwei** Untertitelsprachen (`en`, `fr`);
   die gewählte Tonspur trägt `defaultCaptionTrackIndex` auf die französische Spur ⇒
   `requestedLanguage: "fr-FR"` **und** `deliveredLanguage: "fr"`. Ohne Index und mit **einer**
   Untertitelsprache (`en`) ⇒ `deliveredLanguage: "en"` (Ein-Sprachen-Regel). Ohne Index und
   mit **zwei** ⇒ `transcript_failed` („points at no subtitle track"). Der erste Zweig ist
   heute rot, weil `requestedLanguage` den Code der Zielspur trägt. Name:
   `transcript_withALanguage_shouldReportTheDeliveredLanguage`.
3. **Zwei Spuren derselben Sprache:** Modell mit `de-DE.10`, `de-AT.10` **und** `en-US.4` (der
   Fall, der die Kandidaten-Idee entscheidet), `language: "de"` ⇒ Ablehnung mit
   `error.code: "transcript_failed"`, `(de-AT.10, de-DE.10)` in dieser Ordnung — **nicht**
   `en-US.4`. **Zweiter Arm:** Modell `de-DE.7, de-DE.10, en-US.4`, `language: "de"` ⇒ `de-DE.7`
   gewinnt (`requestedLanguage: "de-DE"`), denn `.7` ist nach `docs/80` Regel 3 die
   Originalspur. Ohne diesen Arm besteht „mehr als ein Kandidat ⇒ sofort ablehnen" alle
   Kriterien. Datei `test/extension.test.js`. Name:
   `transcript_withTwoMatchingTracks_shouldRefuseAndNameThem`.
4. **Eine unbekannte Sprache:** Modell mit den acht Spuren aus dem Anlass (`de-DE.10, fr-FR.10,
   id.10, en-US.4, it.10, es-US.10, pt-BR.10, hi.10`), `language: "xx"` ⇒ Ablehnung mit der
   sortierten Sprachliste, `error.code: "transcript_failed"`. Dazu dasselbe Modell ohne benannte Tonspur (nur Einträge
   mit `audioTrackId: ""`) ⇒ der Satz `The video names no audio track.` Name:
   `transcript_withAnUnknownLanguage_shouldNameTheKnownOnes`.
5. **Die Kürzung:** `language` mit 60 Zeichen, kein Treffer ⇒ die Meldung spiegelt **genau die
   ersten 40 Zeichen**, ohne Auslassungszeichen. **Zweiter Arm:** derselbe Wert mit
   eingebettetem `\n` ⇒ die Meldung trägt keinen Zeilenumbruch, weiterhin genau 40 Zeichen.
   Datei `test/extension.test.js`. Name:
   `transcript_withALongLanguage_shouldShortenItInTheMessage`.

## Acceptance criteria

1. **Fünf Fälle, grün:**
   `npm test 2>&1 | grep -cE '^ok [0-9]+ - transcript_with(ALanguage_shouldPickThatTrack|ALanguage_shouldReportTheDeliveredLanguage|TwoMatchingTracks_shouldRefuseAndNameThem|AnUnknownLanguage_shouldNameTheKnownOnes|ALongLanguage_shouldShortenItInTheMessage)'`
   ⇒ `5`.
2. **Beide Listen stehen im Test wörtlich, in dieser Ordnung:**
   `grep -cF 'The tracks of the language "de" are not unambiguous (de-AT.10, de-DE.10).' test/extension.test.js`
   ⇒ `1` und
   `grep -cF 'The video carries: de-DE, en-US, es-US, fr-FR, hi, id, it, pt-BR.' test/extension.test.js`
   ⇒ `1`. Zwei Zahlen nennen ihre Quelle, also müssen beide Sätze gepinnt sein — ein
   `includes("de-DE")` wäre grün, obwohl die Reihenfolge von der Modellreihenfolge abhängt.
3. **Dieses Inkrement fasst kein Artefakt an**, geprüft am Arbeitsbaum gegen `HEAD` (der
   Implementer committet nicht; `docs/82` und `docs/83` haben `bridge-rs/` vorher angefasst, ein
   Diff gegen `4c48950` wäre dauerhaft rot):
   `git status --porcelain --untracked-files=all -- bridge-rs scripts/parity/expected chromium | wc -l`
   ⇒ `0`;
   `bash scripts/parity.sh --impl rust --check` ⇒ `7/7 wie erwartet`.
4. **Der Live-Beleg (Betreiber):** `<video-8-spuren>` mit `language: "de"` ⇒ die Antwort trägt
   Text und ein `deliveredLanguage`. **Blockiert wird nur, wenn das Modell eine `de`-Untertitelspur
   trägt und die gewählte Tonspur trotzdem woanders hinzeigt** — erkennbar daran, dass
   `requestedLanguage` mit `de` beginnt und `deliveredLanguage` das nicht tut; beide Werte stehen
   im Log. Dann trägt `language` nicht bis zur gelieferten Spur. Trägt das Video für die Tonspur keinen `defaultCaptionTrackIndex` und
   hat mehrere Untertitelsprachen, ist der zulässige Ausgang `transcript_failed` mit „points at
   no subtitle track“; auch der steht im Log. Das ist die Grenze zwischen Werkzeuglauf (darf
   scheitern) und Abnahme (liest den Ausgang).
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
4. **Der Live-Beleg (Betreiber).** `<video-8-spuren>` mit `language: "de"`; `requestedLanguage`
   und `deliveredLanguage` in den Log. Eine Browser-Messung ist keine Umsetzer-Arbeit
   (`CONTRIBUTING.md`, Schritt 5).
5. **Abschluss.** Kriterien 1–5; `docs/33`-Amendments ziehen, `docs/76` Kriterium 6,
   `CHANGELOG.md`. Danach Orchestrator-Arbeit: `docs/README.md`, `status: active`, `## Review`,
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
| 2 | 2026-12-03 | `nicht bestanden` | Kriterium 3 prüfte gegen `4c48950` und war nach `docs/82`/`docs/83` dauerhaft rot; `docs/33`, `docs/76` und `CHANGELOG.md` fehlten in der Boundary; die Meldung „names no audio track“ hatte keinen Fall; Fall 1 prüfte die Wahl nur über ein Etikett; die Ablehnungen nannten keinen Fehlercode; „Kriterium 6“ zeigte ins Leere (es ist 4); Kriterium 4 blockierte einen Ausgang, den der Vertrag für gültig erklärt |
| 3 | 2026-12-03 | im Review | Runde-10-Teilungsbefunde eingearbeitet |
| 4 | 2026-12-03 | `nicht bestanden` | Regel 2 sagte nicht, worauf die Originalspur-Erkennung läuft (Kandidaten oder alle Spuren) — mit allen Spuren liefert `language: "de"` still Englisch; Kriterium 2 hatte kein Kommando, die sortierte Sprachliste war nirgends auf Wortlaut gepinnt |
| 5 | 2026-12-03 | **`bestanden`** | Runde-12-Punkte erledigt; zwei Vertragssätze hatten noch keinen Fall (Regel 2 Ablehnungszweig, Steuerzeichen) — als Nits mitgenommen |
| 6 | 2026-12-03 | im Review | Nits aus Runde 13 eingearbeitet |
| 7 | 2026-12-03 | gebaut und abgenommen | fünf Fälle, jeder mit einer eigenen Mutantenprobe (Regel 2 weg, Kandidaten auf alle Spuren, `startsWith`, `toLowerCase` weg, `sort()` weg, Kürzung vor der Reinigung); `npm test` 653 → 658; kein Artefakt berührt (Arbeitsbaum-Sonde `0`) |

## Log

- **2026-12-03, angelegt.** Geteilt nach `CONTRIBUTING.md`, Schritt 4 (sechster Block).
  Die Runde-9- und Runde-10-Befunde, die hierher gehören, sind eingearbeitet: Fall 2 ist jetzt
  in seinem ersten Zweig heute rot (zwei Untertitelsprachen, `requestedLanguage`), die Sonde
  `language: "i"` steht gegen ein Modell **mit** `id.10`, die Kürzung heißt „genau die ersten
  40 Zeichen", und beide Listen sind sortiert. Die Regel „ein falscher Typ gehört zur Bridge"
  bleibt in `docs/83`; hier gibt es keine Typ- und keine Leerwertprüfung.

- **2026-12-03, gebaut und abgenommen.** Sechs neue Helfer in `extension/bridge.js` (Sprachcode,
  Subtag-Vergleich, Kürzung, zwei Meldungen, Kandidatenwahl), `transcriptTargetTrackOf` gibt
  jetzt `{ target, requestedLanguage }` zurück. `npm test` 653 → **658**, `# fail 0`,
  `# cancelled 0`; `npm run check` 45 Dateien; `parity --check` `7/7`; `git status` über
  `bridge-rs`, `scripts/parity/expected` und `chromium` ⇒ `0` (dieses Inkrement fasst kein
  Artefakt an). **Sechs Mutantenproben, jede von genau einem Fall gefangen:** Regel 2 entfernt
  ⇒ Fall 3; Kandidaten auf `model.audioTracks` ⇒ Fall 3; `startsWith` ⇒ Fall 1; `toLowerCase`
  weg ⇒ Fall 1; `sort()` weg ⇒ Fall 3; Kürzung vor der Steuerzeichen-Reinigung ⇒ Fall 5.
  **Zwei Sätze nachgezogen, die der Vertrag nicht hatte:** mit `language` läuft die
  Englisch-Präferenz aus `docs/33` **nicht** (sonst könnte Fall 2 nie grün werden), und Fall 1
  entscheidet seine beiden Sonden nicht selbst — sie sind über die Mutanten belegt.
  **Offen: der Live-Beleg** (Kriterium 4) und die 40-Zeichen-Kürzung in der
  Mehrdeutigkeitsmeldung, die kein Fall prüft (Bekannte Lücken).

- **2026-12-05, Live-Beleg (Kriterium 4).** `<video-8-spuren>` mit `language: "de"` über den
  HTTP-Endpunkt der Bridge (`POST /mcp`, weil der MCP-Client dieser Sitzung das neue Argument
  noch nicht im Schema hat) ⇒

  ```
  requestedLanguage: "de-DE"   deliveredLanguage: "en"   totalChars: 8798
  ```

  `requestedLanguage` nennt also die **gewählte Tonspur** (`de-DE`), nicht mehr die
  Untertitelspur — das ist die neue Regel. `deliveredLanguage: "en"` ist nach Kriterium 4 der
  zulässige Ausgang, **wenn** das Video keine `de`-Untertitelspur trägt; ob es eine trägt, ist
  nicht gemessen (die Untertitelspuren des Modells sind über die Werkzeuge nicht abrufbar,
  `browser_eval` ist auf YouTube blockiert). **Kriterium 4 ist damit zur Hälfte belegt.**

- **2026-12-05, Kriterium 4 blockiert.** Die Bedingung habe ich nachgemessen: das Player-Menü
  führt unter „Untertitel" neun Einträge, darunter **„Deutsch (automatisch erzeugt)"** — das
  Video trägt also eine `de`-Untertitelspur. Damit greift die Bedingung aus Kriterium 4: die
  gewählte Tonspur zeigt woanders hin, und `deliveredLanguage: "en"` ist **nicht** der
  zulässige Ausgang, sondern der Fehler. Gemessen mit vier Sprachen über den HTTP-Endpunkt:

  | `language` | `requestedLanguage` | `deliveredLanguage` | `totalChars` |
  |---|---|---|---|
  | `en` | `en-US` | `en` | 8 798 |
  | `fr` | `fr-FR` | `en` | 8 798 |
  | `es` | `es-US` | `en` | 8 798 |
  | `hi` | `hi` | `en` | 8 798 |

  Alle vier liefern denselben englischen Text. Die Dub-Spuren tragen also keinen brauchbaren
  `defaultCaptionTrackIndex`, und der Rückfall aus `docs/33` greift. `requestedLanguage` sagt
  dann „de-DE", während der Text englisch ist — die zwei Felder erzählen zwei Geschichten.
  Das ist der Anlass für `docs/85`: mit `language` soll eine vorhandene Untertitelspur dieser
  Sprache gelesen werden, statt auf Englisch zurückzufallen.

- **2026-12-06, Kriterium 4 erfüllt.** `docs/85` ist gebaut: `<video-8-spuren>` mit
  `language: "de"` liefert `requestedLanguage: "de-DE"` **und** `deliveredLanguage: "de"` mit
  deutschem Text (10 784 Zeichen, erste Zeile „Nur 48 Stunden nachdem ein 240 -"). Die Bedingung
  aus Kriterium 4 — das Modell trägt eine `de`-Untertitelspur, und die Spur zeigt woanders hin —
  ist damit aufgelöst. Der blockierende Eintrag vom 2026-12-05 bleibt als Verlauf stehen.
