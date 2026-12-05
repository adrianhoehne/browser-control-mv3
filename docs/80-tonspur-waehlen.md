---
description: Videos mit acht Tonspuren sind für browser_transcript nicht lesbar, weil die Regel "kein .3-Suffix" nur eine Sorte Dub kennt. .4 wird als Originalspur erkannt, die Ablehnung zählt sortiert auf.
status: active
---

# Die Originalspur wird erkannt, nicht geraten

Dieses Inkrement ist **geteilt** aus der dritten Gate-Runde. Es ändert die Erkennung und die
Meldung, aber **kein Schema**: das Argument `language` ist `docs/83`.

## Anlass

`browser_transcript` sucht die Originalspur unter den Tonspuren des Modells. Die Regel steht
in `extension/bridge.js:5051` (und `chromium/bridge.js:4943`): jede Spur mit dem Suffix
`.3` ist eine Übersetzung, also ist die Originalspur die einzige **ohne** dieses Suffix.

**Gemessen am 2026-12-03** an `<video-8-spuren>` (acht Tonspuren):

```
The original track is not unambiguous
(de-DE.10, fr-FR.10, id.10, en-US.4, it.10, es-US.10, pt-BR.10, hi.10).
```

Acht Spuren, sieben mit dem Suffix `.10`, die Originalspur mit `.4`. Die Regel kennt nur
`.3`, also bleiben acht Kandidaten, und das Werkzeug lehnt ab.

**Die Reihenfolge ist nicht stabil.** Fünf Aufrufe am selben Tag (Journal: fünf
`transcript failed` zwischen 07:31 und 09:01), vier davon mit verschiedener Reihenfolge:

| Aufruf | erste drei Einträge |
|---|---|
| `?v=<video-8-spuren>` | `pt-BR.10, fr-FR.10, de-DE.10` |
| `&cc_load_policy=1&cc_lang_pref=de` | `de-DE.10, fr-FR.10, id.10` |
| `&cc_lang_pref=en` | `es-US.10, en-US.4, pt-BR.10` |
| `&hl=en` | `hi.10, es-US.10, de-DE.10` |

Der fünfte Aufruf war die Wiederholung des ersten; seine Reihenfolge steht nicht im Log.

**Ein Sprachparameter im Aufruf hilft nicht.** Alle Aufrufe scheiterten gleich. Der Parameter
ändert die Oberfläche und die Untertitelspur, nicht die Tonspuren des Modells.

## Ziel

1. **Die Originalspur wird erkannt.** `.4` gewinnt, `.10` zählt als Dub, die leere
   `audioTrackId` bleibt der Ein-Spur-Sonderfall. Ob der Lauf danach **Text** liefert,
   entscheidet die Untertitelspur, nicht diese Spec — Kriterium 6 misst es.
2. **Die Meldung ist stabil.** Die Kandidaten stehen in einer festen Ordnung, und zwei
   Aufrufe geben denselben Satz.
3. **Der Betreiber belegt es an einem echten Video.** Kriterium 6.

## Der Vertrag

**Die Erkennung** (`transcriptOriginalAudioTrackOf`, `:5047`), in dieser Reihenfolge:

1. Genau eine Spur insgesamt ⇒ diese (unverändert, der Fall mit leerem `audioTrackId`).
2. Genau eine Spur mit dem Suffix `.4` ⇒ diese. Die gemessene Form der Originalspur
   (`en-US.4`, zweimal belegt: `docs/33-spurwahl.md:140–143` und `<video-8-spuren>`).
3. Genau eine Spur mit nicht-leerem `audioTrackId`, ohne `.3` und ohne `.10` ⇒ diese.
4. Sonst: Ablehnung.

**Die Meldungen, wörtlich.** Mehrere Kandidaten, sortiert mit `sort()` **auf den
`audioTrackId`-Strings, ohne Vergleichsfunktion** (Codepoint-Ordinal, nicht `localeCompare` —
die Ordnung darf nicht an ICU hängen, und der gepinnte Fall muss jede Sortierung überstehen):

```
The original track is not unambiguous (de-DE.4, en-US.4).
```

Kein Kandidat übrig (etwa nur Dubs):

```
The original track is not unambiguous (no audio track without the dub suffix .3 or .10).
```

Der Satz aus dem Anlass (acht Spuren, `.10`-Einträge) ist die **gemessene alte** Meldung. Nach
den neuen Regeln 2 und 3 entsteht er nicht wieder und wird **nicht** gepinnt.

## Non-goals

- **Keine Sprachwahl.** Das Argument `language` ist `docs/83`; hier ändert sich kein Schema.
- **Kein Menü-Klick für die Tonspur.** Der Weg über das Player-Menü bleibt für die
  Untertitelspur.
- **Chromium zuerst nicht.** Diese Spec baut Firefox; Chromium zieht in einem eigenen
  Inkrement nach.

## Touch boundary

| Datei | Änderung |
|---|---|
| `extension/bridge.js` | `transcriptOriginalAudioTrackOf` (`:5047`), die Meldung (`:5058–5059`) und darin der Null-Zweig (`:5059`) |
| `test/extension.test.js` | vier Fälle mit Modell-Attrappen |
| `docs/76-chromium-socket.md` | Kriterium 6 (`:134`) auf `# pass 652` |
| `CHANGELOG.md` | eine Zeile unter `[Unreleased]` |

Nicht angefasst: `bridge-rs/**` (kein Schema, kein Artefakt), `chromium/**`,
`extension/page-agent.js`.

## Testing

1. **`.4` gewinnt:** Modell mit `de-DE.3, en-US.4, fr-FR.7` ⇒ `en-US.4`. Der Grund für diese
   Form: mit zwei `.10`-Dubs schöbe die Dub-Liste die beiden schon aus den Kandidaten, und
   Regel 2 wäre nicht bewiesen — wer sie strich, behielte `652 pass`. Mit `fr-FR.7` bleiben
   zwei Kandidaten, und nur `.4` entscheidet. Name:
   `transcript_withOneOriginalTrack_shouldPickTheFour`.
2. **Sortierte Ablehnung:** Modell mit **zwei** `.4`-Spuren (`en-US.4`, `de-DE.4`) ⇒
   Ablehnung, `(de-DE.4, en-US.4)`. Name: `transcript_withTwoOriginals_shouldNameThemSorted`.
   Dieselbe Lage prüft der bestehende Fall `…withTwoCandidates_shouldFail` (`:16548`) schon —
   neu ist allein die **Ordnung**.
3. **Kein Kandidat:** Modell mit `de-DE.3, fr-FR.10` ⇒ Ablehnung mit dem neuen Satz. Name:
   `transcript_withOnlyDubs_shouldNameTheSuffixes`.
4. **Regel 3, der Annahme-Zweig:** Modell mit `de-DE.3, fr-FR.10, en-GB.7` ⇒ `en-GB.7`
   (kein `.4`, keine leere ID, genau eine Spur ohne Dub-Suffix). Name:
   `transcript_withASuffixlessOriginal_shouldPickIt` — ohne diesen Fall kann Kriterium 1 grün
   werden, obwohl Regel 3 nie gebaut wurde.
5. **Zwei Altfälle bleiben:** ein Video mit einer Spur und leerem `audioTrackId` ⇒ Original
   (`transcript_trackForOriginalAudio_withASingleTrackWithoutId`, `:16438`); und zwei
   `.4`-Spuren ⇒ Ablehnung, wie heute (`transcript_trackForOriginalAudio_withTwoCandidates_shouldFail`,
   `:16548`, prüft `includes` der beiden IDs). Beide bleiben grün — **Wächter**, keine
   Rot-Beweise.

## Acceptance criteria

1. **Vier neue Fälle, grün** (Fall 1 strichgeprüft: Regel 2 entfernt ⇒ `# fail 1`):
   `npm test 2>&1 | grep -cE '^ok [0-9]+ - transcript_(withOneOriginalTrack_shouldPickTheFour|withTwoOriginals_shouldNameThemSorted|withOnlyDubs_shouldNameTheSuffixes|withASuffixlessOriginal_shouldPickIt)'`
   ⇒ `4`. Der vierte Name ist der Fall für Vertragsregel 3 — fehlt er in der Alternation,
   kann die Regel wegfallen, ohne dass ein Kriterium rot wird.
2. **Die Altfälle bleiben:**
   `npm test 2>&1 | grep -cE '^ok [0-9]+ - transcript_trackForOriginalAudio_(withASingleTrackWithoutId|withTwoCandidates_shouldFail)'`
   ⇒ `2`. Die Fallnamen werden in keinem Kommentar wiederholt — `docs/33:552–553` zählt
   `grep -c 'transcript_trackForOriginalAudio' test/extension.test.js` ⇒ `4`, und ein
   Kommentar mit dem Namen macht daraus `5`.
3. **Dieses Inkrement fasst kein Artefakt an** (der Grund für die Teilung). Geprüft am
   Arbeitsbaum gegen `HEAD`, nicht gegen eine alte Basis und nicht am Commit — der
   Implementer committet nicht (`CONTRIBUTING.md`, Schritt 5), `git show HEAD` zeigte ihm den
   Doku-Commit und wäre vakuum-grün:
   `git status --porcelain --untracked-files=all -- bridge-rs scripts/parity/expected | wc -l` ⇒ `0`;
   `bash scripts/parity.sh --impl rust --check` ⇒ `7/7 wie erwartet`.
4. **Wächter (kein Rot-Beweis): kein `localeCompare` in der Datei.**
   `grep -c "localeCompare" extension/bridge.js` ⇒ `0`.
   Warum es bleibt: ein späterer Umbau soll die Sortierung nicht wieder an ICU hängen.
   Warum es nicht mehr verspricht: heute ist der Wert schon `0`, und `new Intl.Collator()`
   wäre ebenfalls grün. Die Ordnung trägt der Fall aus Kriterium 1.
5. **Nichts anderes bewegt sich:** `npm test` ⇒ `# fail 0`, `# cancelled 0`; `npm run check`
   ⇒ Exit 0.
6. **Der Live-Beleg (Betreiber):** `<video-8-spuren>` öffnen, `browser_transcript` aufrufen ⇒
   Text, und `deliveredLanguage` ist eine Sprache, die das Video trägt; der Wert kommt in den
   Log. **Zwei Ausgänge zählen:** die Sprache der Originalspur, oder `transcript_failed` mit
   „points at no subtitle track“, falls die Originalspur keinen brauchbaren
   `defaultCaptionTrackIndex` trägt (Bekannte Lücken). Beides wird abgelesen, nicht geraten;
   der Ausgang steht im Log. Ohne diesen Haken ist die Spec nicht abgenommen.

## Dev plan

1. **Die Erkennung.** Regeln 2 und 3 in `transcriptOriginalAudioTrackOf`, `""` bleibt
   ausgeschlossen. Fälle 1, 2 **und 4** zuerst schreiben und rot sehen (`^not ok` ⇒ `1` je
   Fall). Fall 4 ist der Beleg für Regel 3 — ohne ihn bliebe sie unbewacht.
2. **Die beiden Meldungen.** Sortierung mit `sort()`, der „nur Dubs"-Satz. Fall 3 zuerst rot;
   die **Ordnung** pinnt Fall 2. Proof: `^not ok` ⇒ `1` vorher.
3. **Der Live-Beleg.** `<video-8-spuren>` am laufenden Dienst, Ergebnis in den Log.
4. **Abschluss.** Kriterien 1–6, `CHANGELOG.md`. Danach Orchestrator-Arbeit:
   `docs/33-spurwahl.md` (Amendments), `docs/README.md`, `status: active`, `## Review`,
   `## Log`.

## Bekannte Lücken (2026-12-03)

- **`.4` ist eine Beobachtung, keine Zusage.** Zwei Videos zeigten sie. Ein drittes Muster
  wäre ein neuer Fall für dieselbe Meldung.
- **Die Dub-Suffixe sind geraten.** `.3` (`docs/33`) und `.10` (heute) sind belegt, andere
  nicht. Trägt **eine** Spur ein unbekanntes Suffix, wählt Regel 3 sie; tragen **alle** ein
  unbekanntes, landet der Lauf bei der Ablehnung.
- **Der Live-Beleg braucht ein Video mit Tonspuren.** `<video-8-spuren>` kann verschwinden.
- **Die Tonspur allein macht den Lauf nicht lesbar.** Die Untertitelspur hängt an
  `en-US.4.defaultCaptionTrackIndex` (`extension/bridge.js:5084`); fehlt der Index, greift
  `transcriptTrackWithoutIndex` (aufgerufen `:5088`, definiert `:5149`) und kann erneut ablehnen. Kriterium 6 misst, ob es
  trägt.
- **Chromium bleibt zurück,** bis ein eigenes Inkrement nachzieht.

## Open questions

Keine.

## Amendments to previous spec docs

| Spec | Stelle | Steht dort | Wird zu |
|---|---|---|---|
| `docs/33-spurwahl.md` | `:132–143` | „Der Original-Audiotrack ist an der ID erkennbar … alle mit Suffix `.3`" | `.4` ist die Originalspur, `.10` ist ebenfalls ein Dub, die leere `audioTrackId` bleibt der Ein-Spur-Sonderfall (`docs/80`) |
| `docs/76-chromium-socket.md` | Kriterium 6 (`:134`) | `# pass 646` | `648` (nach `docs/79`) → `652` (vier Fälle aus diesem Inkrement), datierter Nachtrag |
| `docs/33-spurwahl.md` | Kriterium 1 (`:548–553`), `:693`, `:787` | die alte Regel: Original = einzige Spur ohne `.3`, bei ungleich eins Kandidat Fehler | dieselbe Regel mit `.4` und `.10`; eine `.4` unter mehreren Nicht-`.3`-Spuren ist kein Fehler mehr |
| `docs/33-spurwahl.md` | `:150–153` | „Bei mehreren Tracks bleibt die Regel unverändert; mehrere Kandidaten ohne `.3`-Suffix bleiben ein benannter Fehler" | mehrere Kandidaten **ohne** `.3` sind kein Fehler mehr, wenn genau eine `.4` darunter ist; erst zwei `.4`-Spuren lehnen ab |

## Review

| Runde | Datum | Urteil | Grund |
|---|---|---|---|
| 1 | 2026-12-03 | im Review | Neu geschnitten aus `docs/79` nach dem dritten Block |
| 2 | 2026-12-03 | `nicht bestanden` | Amendments deckten `docs/33` Kriterium 1 und zwei weitere Stellen nicht, die die alte `.3`-Regel wörtlich wiederholen; `docs/76` fehlte in der Boundary |
| 3 | 2026-12-03 | im Review | Runde-5-Befunde eingearbeitet |
| 4 | 2026-12-03 | `nicht bestanden` | Kriterium 3 prüfte `bridge-rs/` gegen `4c48950` und wäre nach `docs/82` rot; Vertragsregel 3 (Spur ohne Dub-Suffix) hatte keinen Fall, Kriterium 1 konnte grün werden, ohne dass sie gebaut ist |
| 5 | 2026-12-03 | im Review | Runde-6-Befunde eingearbeitet |
| 6 | 2026-12-03 | `nicht bestanden` | Kriterium 1 verlangte `4` aus drei Namen (der neue Regel-3-Fall blieb ungezählt); Kriterium 3 las `HEAD` und war vor dem Commit vakuum-grün, weil der Implementer nicht committet |
| 7 | 2026-12-03 | im Review | Runde-7-Befunde eingearbeitet |
| 8 | 2026-12-03 | **`bestanden`** | alle sieben Runde-7-Befunde nachgemessen und erledigt; nur Nits (Dev-Plan nennt Fall 4, Amendments `:132–143`, `.11`-Satz) |
| 9 | 2026-12-03 | gebaut und abgenommen | vier neue Fälle plus zwei Wächter, Rot-Beweise in beiden Richtungen, Striche gegen die Implementierung: `.10` aus der Dub-Liste ⇒ 2 fail, Regel 3 entfernt ⇒ 1 fail, Regel 2 entfernt ⇒ 1 fail (nach dem Verschärfen von Fall 1); `npm test` 648 → 652 |

## Log

- **2026-12-03, angelegt.** Acht Spuren an `<video-8-spuren>`, Dub-Suffix `.10`, Original
  `en-US.4`; fünf Aufrufe im Journal, vier Reihenfolgen. Das Schema-Argument `language` ist
  abgetrennt (`docs/83`), weil es die Artefakte zieht und dieser Teil nicht.

- **2026-12-03, Kriterien verschlankt.** Kriterium 4 sagt jetzt, was es prüft (kein
  `localeCompare`) und was nicht (keine ICU-Abhängigkeit). Es bleibt als Wächter, weil ein
  späterer Umbau die Sortierung sonst wieder an ICU hängen könnte.

- **2026-12-03, gebaut und abgenommen.** `transcriptOriginalAudioTrackOf` kennt jetzt vier
  Regeln in Reihenfolge (eine Spur / `.4` / einzige ohne `.3` und `.10` / Ablehnung), die
  Ablehnung sortiert mit `sort()` auf den `audioTrackId`-Strings. Vier neue Fälle, zwei
  Wächter bleiben grün. `npm test` 648 → **652**, `# fail 0`, `# cancelled 0`;
  `npm run check` 45 Dateien; `parity --check` `7/7`; kein Artefakt berührt (Arbeitsbaum-Sonde
  `0`). **Nach dem Bau nachgezogen:** Fall 1 prüfte Regel 2 nicht — mit zwei `.10`-Dubs schob
  die Dub-Liste die Kandidaten schon weg. Das Modell ist jetzt `de-DE.3, en-US.4, fr-FR.7`;
  Regel 2 entfernt ⇒ `# fail 1`. **Offen: der Live-Beleg** (Kriterium 6).

- **2026-12-05, Live-Beleg (Kriterium 6).** `<video-8-spuren>` am laufenden Dienst, **ohne**
  `language` ⇒ Text statt Ablehnung: `deliveredLanguage: "en"`, `requestedLanguage: "en"`,
  `totalChars: 8798`, erster Satz „Just 48 hours after a 240 megabyte loop". Vor dem Inkrement
  endete derselbe Aufruf mit „The original track is not unambiguous (… acht IDs …)".
  **Kriterium 6 ist erfüllt.**
