---
description: Die beobachtete Spuradresse wird an die Video-Kennung des Tabs gebunden. Ein fremder Eintrag wird übersprungen, nicht gelöscht — und wer nur fremde Adressen hat, bekommt eine eigene Meldung statt fremden Text.
status: active
---

# Das Transkript gehört zu dem Video, das im Tab steht

**Betreiberentscheidung vom 2026-12-03:** Diese Spec übernimmt den Video-Vergleich aus
`docs/34` (dort Stufe 3, nie gebaut) — **ohne** das Löschen. Ein fremder Eintrag wird
übersprungen, nicht verworfen. Damit gibt es eine Regel an einer Stelle, und die Adresse
bleibt erhalten, falls der Betreiber zurücknavigiert.

## Anlass

Die Adresse der Spurtdatei stammt aus der Anfrage, die der Player stellt; die Erweiterung
beobachtet sie (`extension/bridge.js:4938`) und legt sie je Tab ab (`:4843`). Jeder Eintrag
trägt `videoId` (`:4815`) — und niemand liest es. Der Kommentar sagt es selbst (`:4812`):
„Nothing reads it yet; a later stage compares it against the tab's address".

Die Suche vergleicht nur `languageCode`, `kind` und `tlang` (`:4869–4880`). Bleibt von einem
früheren Video eine Adresse mit passender Sprache liegen, gewinnt sie.

**Gemessen am 2026-12-03:**

1. `<video-a>` im Tab, Fokus, `browser_transcript` ⇒ 18 962 Zeichen, erster Satz
   „In lokaler KI wurde einen Virus" (deutsche Tonspur).
2. Danach `<video-b>` **im selben Tab**; der Titel der Seite war der von `<video-b>`,
   `browser_transcript` ⇒ **wieder** 18 962 Zeichen, wieder der Text von `<video-a>`.
3. Zwei Aufrufe hintereinander: beide falsch, beide grün.

Das ist die schlimmste Sorte Antwort: kein Fehler, sondern ein plausibler Text aus dem
falschen Video. Ein **neuer** Tab für dasselbe Video antwortete anders (`The player's track
menu has 4 entries instead of 5`), also nicht mit dem fremden Text. Der Fehler hängt an der
Wiederverwendung des Tabs.

## Ziel

1. **Ein Transkript gilt nur für das Video im Tab.** Eine Adresse aus einem anderen Video
   antwortet nicht.
2. **Übersprungen, nicht gelöscht.** Der fremde Eintrag bleibt gespeichert; nur die Suche
   übergeht ihn.
3. **Ein eigener Satz für die Lage „nur fremde Adressen".** Er kommt **vor** dem Menü-Pfad,
   damit kein Sprung und kein Klick für ein Video passiert, dessen Spur gar nicht vorliegt.
4. **Die bestehenden Meldungen bleiben.** `no_address` behält seinen Wortlaut und seine
   Wege; `caption_failed` wird von der neuen Meldung nicht gefangen.
5. **Chromium trägt dieselbe Lücke** und zieht in einem eigenen Inkrement nach. Der Vertrag
   ist clientunabhängig formuliert; diese Spec baut Firefox.

## Der Vertrag

**Die Bindung.** Zwei Funktionen, beide in `extension/bridge.js`:

- `videoIdOf(address)` (neu) — die Gegenrichtung zu `:4815`, liest `v` aus einer Adresse,
  leer wenn keine da ist. Keiner der beiden Clients hat sie heute.
- `transcriptCaptionWireForeignOnly(tab)` (neu) — `true`, wenn der Tab **mindestens einen**
  Eintrag **mit nicht-leerer `videoId`** hat und **keiner** davon zur Kennung seiner Adresse
  passt. „Fremd“ heißt also: eine Kennung ist da, und sie ist eine andere.

`transcriptCaptionWireLookup` (`:4869`) bekommt danach einen zusätzlichen Vergleich:
`entry.videoId === videoIdOf(tab.url)`. Die Regel „die neueste Anfrage einer Sprache
gewinnt" bleibt; die Bindung ist ein Filter davor, kein Ersatz.

**Die leere Kennung.** Ein Eintrag ohne `videoId` (`""`, etwa eine Anfrage ohne `v`) passt
auf **kein** Video — die Regel, die der Kommentar in `:4812` vorbereitet: „an address without
`v` … must not count as 'matches everything'". Er zählt **weder als passend noch als
fremd**: `transcriptCaptionWireForeignOnly` gibt `false`, und die Antwort ist die alte
Meldung.

**Wo entschieden wird.** `readTranscriptFile` (`:5430`; die `null`-Zeile darin ist `:5432`)
fragt heute den Wait
(`transcriptCaptionWaitFor`) und bekommt `null`, wenn nichts passt — Herkunft verloren. Neu:
nach dem Wait und **vor** dem Menü-Pfad fragt `readTranscriptFile`
`transcriptCaptionWireForeignOnly(tab)`. Ist es wahr, endet der Lauf mit der neuen Meldung;
sonst läuft alles wie heute. Der Menü-Pfad (`:5357–5390`) wird nicht erreicht.

**Die neue Meldung:**

```
The track of this video was not observed yet.
Reload the page or play it for a moment, then try again.
```

Fehlercode `transcript_failed`. Sie gilt **nur** für „Adressen da, alle fremd". Für „gar
keine Adresse", fremden Host, fremden Tab, verdrängten Eintrag und `caption_failed` bleibt
`noCaptionFileMessageFor` (`:5257`, geworfen `:5277`) unverändert.

## Non-goals

- **Kein Löschen.** Anders als `docs/34:412` (Stufe 3) wird der fremde Eintrag behalten.
- **Kein zusätzliches Warten.** Der fremde Fall wartet die Frist ab (`TRANSCRIPT_CAPTION_DEADLINE_MS`),
  weil die Anfrage noch kommen könnte; danach kommt der Fehler.
- **Kein Neuladen von selbst.** Die Meldung nennt den Schritt.
- **Kein zweiter Speicher.** Es bleibt bei einem Eintrag je Tab mit Liste.
- **Keine Änderung an `noCaptionFileMessageFor`.**
- **Chromium nicht in diesem Inkrement** (Ziel 5).

## Touch boundary

| Datei | Änderung |
|---|---|
| `extension/bridge.js` | `videoIdOf` (neu), `transcriptCaptionWireForeignOnly` (neu), der Vergleich in `transcriptCaptionWireLookup` (`:4869`), die Abfrage in `readTranscriptFile` (`:5432`), eine neue Konstante neben `noCaptionFileMessageFor` (`:5257`) |
| `test/extension.test.js` | fünf Fälle, alle neu |
| `docs/34-spurendatei-beobachten.md` | Stufe 3, Kriterien 2/3/4 (Amendments) |
| `docs/76-chromium-socket.md` | Kriterium 6 (`:134`) auf `# pass 663` |
| `CHANGELOG.md` | eine Zeile unter `[Unreleased]` |

Nicht angefasst: `chromium/**`, `extension/page-agent.js`, `bridge-rs/**`.

## Testing

1. **Fremde Adresse antwortet nicht:** Tab-Adresse `<video-b>`, beobachtete Adresse `de` mit
   `v=<video-a>` ⇒ Fehler, und die Spurtdatei wird **nicht** geholt. Name:
   `transcript_withAnAddressOfAnotherVideo_shouldRefuse`.
2. **Die eigene Adresse antwortet:** Tab-Adresse `<video-a>`, Adresse mit `v=<video-a>` ⇒
   Text. Name: `transcript_withTheAddressOfThisVideo_shouldRead` — **neu**, heute gibt es
   keinen Fall dieses Namens (gemessen `0`).
3. **Leere Kennung passt auf nichts:** Eintrag mit `videoId: ""`, Tab auf `<video-a>` ⇒
   Fehler mit der **alten** Meldung (keine Adresse dieses Videos wurde gesehen). Name:
   `transcript_withAnAddressWithoutAVideo_shouldRefuseTheAddress`.
4. **Die neue Meldung, im Wortlaut:** ein eigener Fall, der den Fehler aus Fall 1 wiederholt
   und **beide Zeilen** prüft — er ist der einzige Ort, der den Text pinnt, ein Quelltext-Grep
   braucht es nicht. Name: `transcript_withOnlyForeignAddresses_shouldNameTheNextStep`.
5. **Nichts wird gelöscht:** Tab auf `<video-b>`, fremde Adresse beobachtet; Aufruf ⇒ neue
   Meldung und kein Abruf der fremden Datei. Dann Tab zurück auf `<video-a>`, Aufruf ⇒ Text.
   Name: `transcript_afterReturningToTheFirstVideo_shouldReadAgain`.
6. **Die alte Meldung bleibt:** `transcript_captionWire_withoutAnEvent_shouldFail`
   (`:17146`) prüft weiter `track file` und `"en"` und bleibt unverändert. Er ist der
   **Wächter** dafür, dass `no_address` nicht umgetextet wurde.

Fall 2 ist neu; die Rolle des Wächters übernimmt der bestehende
`transcript_captionWire_readsTheAddress` (`:17178`), der grün bleibt.

## Acceptance criteria

1. **Vier Fälle, grün:**
   `npm test 2>&1 | grep -cE '^ok [0-9]+ - transcript_(withAnAddressOfAnotherVideo_shouldRefuse|withTheAddressOfThisVideo_shouldRead|withAnAddressWithoutAVideo_shouldRefuseTheAddress|withOnlyForeignAddresses_shouldNameTheNextStep)'`
   ⇒ `4`.
2. **Die alte Meldung ist unberührt:**
   `npm test 2>&1 | grep -cE '^ok [0-9]+ - transcript_captionWire_(withoutAnEvent_shouldFail|ignoresOtherHosts|ignoresOtherTabs)'`
   ⇒ `3` — und `transcript_captionWire_ignoresOtherTabs` (`:16979`) prüft weiter nur den
   Fehlercode, wie heute. Der Wortlaut-Wächter ist `withoutAnEvent`.
3. **Die Wirkung, nicht die Codeform:**
   `npm test 2>&1 | grep -cE '^ok [0-9]+ - transcript_withAnAddressOfAnotherVideo_shouldRefuse'`
   ⇒ `1`; der Fall prüft, dass die Spurtdatei **nicht** geholt wird. Ein `grep` auf
   `page.fetched` im Quelltext wäre **kein** Kriterium.
4. **Nichts wird gelöscht, am Verhalten geprüft** — in dieser Reihenfolge, sonst prüft der
   Fall die Lösch-Variante nicht:
   `npm test 2>&1 | grep -cE '^ok [0-9]+ - transcript_afterReturningToTheFirstVideo_shouldReadAgain'`
   ⇒ `1`. Der Fall ruft **zuerst** auf `<video-b>` auf (neue Meldung, `page.fetched` leer — die
   fremde Adresse wird nachgeschlagen und darf nicht greifen), dann zurück auf `<video-a>` ⇒
   Text. Würde die Suche den fremden Eintrag löschen, wäre der zweite Aufruf nicht zu
   belegen.
5. **Nichts anderes bewegt sich:** `npm test` ⇒ `# fail 0`, `# cancelled 0`; `npm run check`
   ⇒ Exit 0; `bash scripts/parity.sh --impl rust --check` ⇒ `7/7` (die Bridge ist unberührt).

## Dev plan

1. **Den Fehler zuerst festhalten.** Fall 1 in der Fixture-Form „Tab zeigt auf `<video-b>`,
   die beobachtete Adresse trägt `v=<video-a>`" schreiben und **rot** sehen. Heute holt er die
   fremde Datei: `transcriptFetchOf` (`test/extension.test.js:15797–15811`) unterscheidet nur
   über `lang` und `kind`, `transcriptResourceOf` (`:15376`) hat `v=aaaaaaaaaaa` fest. Proof:
   `grep -cE '^not ok [0-9]+ - transcript_withAnAddressOfAnotherVideo'` ⇒ `1`.
   **Was der Beweis zeigt:** dass die veraltete Adresse benutzt wird (`page.fetched[0]` trägt
   fremdes `v`) — nicht, dass ein bestimmter Text erscheint; das Fixture kann zwei Videos
   textlich nicht unterscheiden.
2. **Die Bindung.** `videoIdOf` und den Vergleich bauen, leere Kennung verwerfen. Fall 1 und 3
   zuerst rot, dann grün; Fall 2 als Wächter beobachten.
3. **Die Meldung.** `transcriptCaptionWireForeignOnly`, die Abfrage in `readTranscriptFile`
   vor dem Menü-Pfad, die neue Konstante. Fälle 4 und 5.
4. **Abnahme.** Kriterien 1–5 mit Ist-Werten. Live: `<video-a>`, dann `<video-b>` im selben
   Tab ⇒ neue Meldung statt fremdem Text. Ergebnis in den Log.
5. **Abschluss.** `CHANGELOG.md` eine Zeile unter `[Unreleased]`; danach Orchestrator-Arbeit:
   `docs/34` (Amendments, Stufe 3 ersetzt), `docs/README.md`, `status: active`, `## Review`,
   `## Log`.

## Bekannte Lücken (2026-12-03)

- **Die Regel „leere Kennung passt auf nichts" ist eine Annahme.** Dass echte
  `api/timedtext`-Anfragen immer `v` tragen, ist nicht gemessen. Fehlt `v` in einer echten
  Anfrage, entsteht `no_address` für ein Video, dessen Adresse sehr wohl da war — dann ist
  der Fehler schlimmer als der heutige. Mitschnitt im Profil des Betreibers nötig.
- **Der Live-Beleg braucht zwei Videos mit Untertiteln.** Ohne Spur entsteht der Fehler aus
  `docs/79`.
- **Chromium bleibt zurück.**
- **Ein Tab mit zwei Videos in einem Dokument** (SPA-Wechsel ohne Navigation) ist nicht
  gemessen; der Live-Beleg ist der normale Wechsel per Navigation.
- **Die Menü-Meldung `4 entries instead of 5`** (frischer Tab, `<video-b>`) ist ein eigener
  Fehler, nicht Teil dieser Spec.

## Open questions

Keine.

## Amendments to previous spec docs

| Spec | Stelle | Steht dort | Wird zu |
|---|---|---|---|
| `docs/34-spurendatei-beobachten.md` | Stufe 3 (`:406–422`) | der Vergleich in `transcriptCaptionWireLookup`, **verwerfen und löschen**, drei Fälle `_survivesTabSwitch`, `_forgetsOnClose`, `_forgetsOnNavigate` | ersetzt: der Vergleich wird gebaut, aber **ohne** Löschen, mit den Fällen aus `docs/81`. Die drei Fälle aus `docs/34` werden nicht gebaut |
| `docs/34-spurendatei-beobachten.md` | Kriterien 3/4 (`⇒ 12`, `_survivesTabSwitch ⇒ 1` in `:139`, `_forgetsOnClose ⇒ 1` in `:144–145`, `_forgetsOnNavigate ⇒ 1`) | zwölf Fälle, drei davon für das Löschen | die Zählung entfällt; alle drei Fälle werden nicht gebaut, `docs/81` zählt seine eigenen fünf Fälle. Kriterium 2 (`_ignoresOtherHosts`, `_ignoresOtherTabs`) bleibt unberührt |
| `docs/76-chromium-socket.md` | Kriterium 6 (`:134`) | `# pass 646` | `# pass 663` (fünf Fälle aus diesem Inkrement, nach `docs/79`, `docs/82`, `docs/80`, `docs/83` und `docs/84`, nach 79, 82, 80 und 83), datierter Nachtrag |

## Review

| Runde | Datum | Urteil | Grund |
|---|---|---|---|
| 1 | 2026-12-03 | `nicht bestanden` | neue Meldung hätte `no_address` ersetzt und vier Fälle gerissen; Fall 2 als Rot-Beweis deklariert; Kriterium maß eine Codeform; Fallname erfunden |
| 2 | 2026-12-03 | `nicht bestanden` | Fall 3 fiel durch die Zwei-Fälle-Tabelle; `## Amendments` fehlte; „vier Ursachen" war keine Zahl; drei Anker daneben |
| 3 | 2026-12-03 | `nicht bestanden` | **Kern:** `docs/34:412–422` schreibt denselben Filter schon vor (nie gebaut) — zwei Specs, zwei Regeln; der „eigene Fehlerpfad" hatte keine Stelle (`transcriptCaptionWireLookup` gibt für beide Lagen `null`); Ziel 4 widersprach dem Non-goal; `noCaptionFileMessageFor` hat fünf Wege, nicht vier |
| 4 | 2026-12-03 | im Review | **Betreiberentscheidung:** diese Spec übernimmt den Vergleich aus `docs/34`, ohne Löschen; Stufe 3 dort ist ersetzt (Amendments oben). Die Entscheidung steht in der Review-Zeile und im Log |
| 5 | 2026-12-03 | `nicht bestanden` | die Definition von `transcriptCaptionWireForeignOnly` machte die reine Leer-`videoId`-Lage fremd (Widerspruch zu Kriterium 3); Fall 2 galt als Wächter, existierte aber nicht; Kriterium 5 konnte „nicht gelöscht“ nicht beweisen; `docs/34`/`docs/76` fehlten in der Boundary |
| 6 | 2026-12-03 | im Review | Runde-5-Befunde eingearbeitet |
| 7 | 2026-12-03 | gebaut und abgenommen | Bindung über die Video-Kennung, eigene Meldung für „nur fremde Adressen“, kein Löschen; fünf Fälle, sieben Mutantenproben (leere Kennung passend bzw. fremd, Bindung ohne `foreignOnly`, Löschen im Lookup, Löschen im `foreignOnly`-Zweig, Bindung matcht nie) — jede von genau den erwarteten Fällen gefangen; `npm test` 658 → 663 |

## Log

- **2026-12-03, angelegt.** Anlass gemessen: nach `<video-a>` antwortete `<video-b>` im selben
  Tab zweimal mit 18 962 Zeichen aus dem ersten Video; Titel und Seite waren korrekt.
- **2026-12-03, Runden 1–2 eingearbeitet.** Neue Meldung ersetzt nichts; `videoIdOf` als neue
  Funktion; Fall 2 als Wächter; dritte Tabellenzeile für die leere Kennung; Kriterium misst
  die Wirkung.
- **2026-12-03, Runde 3 und Betreiberentscheidung.** Der Prüfer maß: `docs/34:412–422` schreibt
  den Video-Vergleich in Stufe 3 schon vor, gebaut ist er nie (`transcript_captionWire_*` 9
  statt 12 Fälle, `_forgetsOnNavigate` 0 Treffer). Der Betreiber hat entschieden: **diese Spec
  übernimmt, ohne Löschen.** Der Seam ist jetzt benannt (`transcriptCaptionWireForeignOnly`,
  Abfrage in `readTranscriptFile` vor dem Menü-Pfad), Ziel 5 sagt, dass Chromium nachzieht
  statt mitgebaut zu werden, und die Fälle heißen `transcript_*` nach der Dateikonvention.
  Die Annahme „echte Anfragen tragen immer `v`" steht in den Bekannten Lücken.

- **2026-12-03, Kriterien verschlankt.** Der Grep auf die beiden Zeilen der neuen Meldung ist
  gestrichen; Fall 4 pinnt den Wortlaut. Aus sechs Kriterien wurden fünf.

- **2026-12-03, gebaut und abgenommen.** `videoIdOf` und `transcriptCaptionWireForeignOnly`
  sind neu, die Suche prüft die Video-Kennung und verwirft eine leere. Die Abfrage sitzt in
  `readTranscriptFile` nach dem Wait und **vor** dem Menü-Pfad; der fremde Eintrag bleibt
  gespeichert. `npm test` 658 → **663**, `# fail 0`, `# cancelled 0`; `npm run check` 45
  Dateien; `parity --check` `7/7`; `bridge-rs/src/hub.rs` unberührt.
  **Sieben Mutantenproben, jede von genau den erwarteten Fällen gefangen:** leere Kennung als
  passend ⇒ Fall 3; leere Kennung als fremd ⇒ Fall 3; Bindung ohne `foreignOnly`-Zweig ⇒
  Fälle 1, 4, 5; fremden Eintrag im Lookup gelöscht ⇒ Fälle 1, 4, 5; erst im
  `foreignOnly`-Zweig gelöscht ⇒ **nur Fall 5**; Bindung matcht nie ⇒ Fälle 2 und 5.
  **Abweichung von der Spec:** Stufe 2 sagte, Fall 1 werde mit der Bindung allein grün — er
  läuft dann in den Menü-Pfad und endet `not_readable`; grün wird er erst mit der Meldung aus
  Stufe 3. Die Umsetzung wirft direkt in `readTranscriptFile`, ohne neues `outcome`.
  **Offen: der Live-Beleg** (Stufe 4, Betreiber).

- **2026-12-05, Live-Beleg (Stufe 4).** Am laufenden Dienst: `<video-a>` gelesen
  (18 430 Zeichen), dann `<video-b>` **im selben Tab** ⇒ **dessen eigener Text** (2 089
  Zeichen, erster Satz „[♪♪♪]"), nicht mehr der fremde. Danach zurück auf `<video-a>` ⇒
  wieder 18 430 Zeichen, also **nichts gelöscht**. Vor dem Inkrement lieferte `<video-b>` die
  18 962 Zeichen von `<video-a>`. **Die falsche Antwort ist weg.**
  Die neue Meldung trat dabei nicht auf: der Player stellte für `<video-b>` eine eigene
  Anfrage, also gab es keine „nur fremde Adressen"-Lage. Diese Lage ist nur über den
  Testfall belegt, nicht live.
