---
description: Das Transkript kam aus dem vorigen Video, weil die gespeicherte Spuradresse an keine Video-Kennung gebunden ist. Eine Adresse aus einem anderen Video antwortet nicht mehr — dafür gibt es eine eigene Meldung neben der bestehenden.
status: proposed
---

# Das Transkript gehört zu dem Video, das im Tab steht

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
falschen Video. Wer ihn weiterreicht, erzählt Unsinn.

Ein **neuer** Tab für dasselbe Video antwortete anders (`The player's track menu has 4
entries instead of 5`), also nicht mit dem fremden Text. Der Fehler hängt an der
Wiederverwendung des Tabs.

## Ziel

1. **Ein Transkript gilt nur für das Video im Tab.** Eine Adresse aus einem anderen Video
   antwortet nicht.
2. **Stattdessen ein Fehler mit eigener Meldung:** „die Spur dieses Videos wurde noch nicht
   beobachtet" — und dieser Satz gilt nur, wenn die beobachteten Adressen zu einem anderen
   Video gehören.
3. **Die bestehenden Meldungen bleiben.** `no_address` behält seinen Wortlaut und seine
   Ursachen (nie gesehen, fremder Host, fremder Tab, verdrängter Eintrag); die neue Meldung
   kommt daneben, sie ersetzt nichts.
4. **Beide Clients.** Firefox und Chromium beobachten je eigene Adressen; beide brauchen die
   Bindung.

## Der Vertrag

**Die Bindung.** Die Suche bekommt die Video-Kennung des Tabs. Dafür entsteht eine neue
Funktion `videoIdOf(address)` — die Gegenrichtung zu `:4815`, beide Clients haben sie heute
nicht (0 Treffer über `extension/` und `chromium/`). Sie liest `v` aus der Adresse des Tabs,
leer, wenn die Adresse keine trägt.

`transcriptCaptionWireLookup` verwirft danach jeden Eintrag, dessen `videoId` von der
Kennung des Tabs abweicht. Die Regel „die neueste Anfrage einer Sprache gewinnt" bleibt; die
Bindung ist ein Filter davor, kein Ersatz.

**Die leere Kennung.** Ein Eintrag ohne `videoId` (`""`, etwa eine Anfrage ohne `v`) passt
auf **kein** Video. Das ist die Regel, die der Kommentar in `:4812` vorbereitet: „an address
without `v` … must not count as 'matches everything'".

**Zwei Fälle, zwei Meldungen.** Die Bindung erzeugt einen neuen Zustand, und er braucht einen
eigenen Satz:

| Lage | Meldung |
|---|---|
| Der Tab hat **gar keine** beobachtete Adresse (nie gesehen, fremder Host, verdrängt) | unverändert `noCaptionFileMessageFor` (`:5257`, geworfen `:5277`) |
| Der Tab hat Adressen, aber **alle gehören zu einem anderen Video** | neu: zwei Zeilen, siehe unten |
| Der Tab hat Adressen **ohne** `v` (leere Kennung) | unverändert `noCaptionFileMessageFor` — keine Adresse *dieses* Videos wurde gesehen |

Die neue Meldung:

```
The track of this video was not observed yet.
Reload the page or play it for a moment, then try again.
```

Fehlercode bleibt `transcript_failed`. Der Unterschied ist keine Wortklauberei: „nicht
beobachtet" ist für einen fremden Host falsch, für eine Adresse aus dem vorigen Video richtig.

## Amendments to previous spec docs

| Spec | Stelle | Steht dort | Wird zu |
|---|---|---|---|
| `docs/34-spurendatei-beobachten.md` | der Abschnitt zur Beobachtung der Spuranfragen | die Ablage je Tab, ohne Video-Vergleich | dieselbe Ablage; die Suche vergleicht zusätzlich die Video-Kennung, und eine leere Kennung passt auf kein Video (`docs/81`) |

## Non-goals

- **Kein Warten auf eine neue Anfrage.** Wer nichts beobachtet hat, bekommt den Fehler, nicht
  drei Sekunden Stille.
- **Kein Neuladen von selbst.** Die Meldung nennt den Schritt; das Werkzeug lädt nicht.
- **Kein zweiter Speicher.** Es bleibt bei einem Eintrag je Tab mit Liste.
- **Keine Änderung an `noCaptionFileMessageFor`.** Der Satz und seine vier Ursachen bleiben.
- **Chromium darf warten.** Wenn der Vertrag steht, zieht Chromium in einem eigenen Inkrement
  nach; diese Spec baut Firefox.

## Touch boundary

| Datei | Änderung |
|---|---|
| `extension/bridge.js` | `videoIdOf` (neu), `transcriptCaptionWireLookup` (`:4869`), die neue Konstante neben `noCaptionFileMessageFor` (`:5257`, geworfen `:5277`) |
| `test/extension.test.js` | Fälle mit zwei Videos in einem Tab |

Nicht angefasst: `chromium/**`, `extension/page-agent.js`, `bridge-rs/**` (die Bridge sieht
von diesem Filter nichts).

## Testing

1. **Fremde Adresse antwortet nicht:** Tab-Adresse `<video-b>`, beobachtete Adresse für
   Sprache `de` mit `v=<video-a>` ⇒ Fehler, und der Abruf der Spurtdatei findet **nicht**
   statt (`page.fetched` bleibt leer). Name: `bridge_withAnAddressOfAnotherVideo_shouldRefuse`.
2. **Die eigene Adresse antwortet:** Tab-Adresse `<video-a>`, Adresse mit `v=<video-a>` ⇒
   Text. Name: `bridge_withTheAddressOfThisVideo_shouldRead`.
3. **Leere Kennung passt auf nichts:** Eintrag mit `videoId: ""`, Tab auf `<video-a>` ⇒
   Fehler mit der **alten** Meldung, denn keine Adresse dieses Videos wurde gesehen. Name:
   `bridge_withAnAddressWithoutAVideo_shouldRefuseTheAddress`.
4. **Die Meldung nennt den Schritt:** der Fehler aus Fall 1 trägt beide Zeilen. Name:
   `bridge_withAnUnobservedVideo_shouldNameTheNextStep`.
5. **Die alte Meldung bleibt:** der Fall `transcript_captionWire_withoutAnEvent_shouldFail`
   (`:17146`) prüft weiter `track file` und `"en"`. Er bleibt unverändert grün und ist der
   Wächter dafür, dass `no_address` nicht umgetextet wurde.

Fall 2 ist heute grün und bleibt es: er ist ein **Wächter**, kein Rot-Beweis.

## Acceptance criteria

1. **Vier Fälle, alle grün:**
   `npm test 2>&1 | grep -cE '^ok [0-9]+ - bridge_(withAnAddressOfAnotherVideo|withTheAddressOfThisVideo|withAnAddressWithoutAVideo_shouldRefuseTheAddress|withAnUnobservedVideo)'`
   ⇒ `4`.
2. **Der Wortlaut der neuen Meldung:**
   `grep -c "The track of this video was not observed yet" extension/bridge.js` ⇒ `1`.
3. **Die alte Meldung ist unberührt:**
   `npm test 2>&1 | grep -cE '^ok [0-9]+ - transcript_captionWire_(withoutAnEvent_shouldFail|ignoresOtherHosts|ignoresOtherTabs)'`
   ⇒ `3`.
4. **Die Wirkung, nicht die Codeform:**
   `npm test 2>&1 | grep -cE '^ok [0-9]+ - bridge_withAnAddressOfAnotherVideo_shouldRefuse'`
   ⇒ `1`; der Fall prüft, dass die Spurtdatei **nicht** geholt wird. Ein `grep` auf
   `page.fetched` im Quelltext wäre **kein** Kriterium — die Bindung wird am Verhalten
   gemessen, nicht an einem Feldnamen.
5. **Der Altfall bleibt:** `transcript_captionWire_readsTheAddress` (`:17178`) ist grün
   (`^ok` ⇒ `1`).
6. **Nichts anderes bewegt sich:** `npm test` ⇒ `# fail 0`, `# cancelled 0`; `npm run check`
   ⇒ Exit 0; `bash scripts/parity.sh --impl rust --check` ⇒ `7/7` (die Bridge ist unberührt).

## Dev plan

1. **Den Fehler zuerst festhalten.** Fall 1 in der Fixture-Form „Tab zeigt auf `<video-b>`,
   die beobachtete Adresse trägt `v=<video-a>`" schreiben und **rot** sehen. Heute holt er die
   fremde Datei: `transcriptFetchOf` (`test/extension.test.js:15797–15811`) unterscheidet nur
   über `lang` und `kind`, `transcriptResourceOf` (`:15376`) hat `v=aaaaaaaaaaa` fest. Proof:
   `grep -cE '^not ok [0-9]+ - bridge_withAnAddressOfAnotherVideo'` ⇒ `1`.
   **Was der Beweis zeigt und was nicht:** er zeigt, dass die veraltete Adresse benutzt wird
   (`page.fetched[0]` trägt fremdes `v`) — nicht, dass ein bestimmter Text erscheint; das
   Fixture kann zwei Videos textlich nicht unterscheiden.
2. **Die Bindung.** `videoIdOf` bauen, in der Suche filtern, leere Kennung verwerfen. Fälle 1
   und 3 zuerst rot, dann grün; Fall 2 als Wächter beobachten (bleibt grün).
3. **Die Meldung.** Neue Konstante und eigener Fehlerpfad für „Adressen da, alle fremd";
   `noCaptionFileMessageFor` bleibt. Fall 4.
4. **Abnahme.** Kriterien 1–6 mit Ist-Werten. Live: `<video-a>`, dann `<video-b>` im selben
   Tab ⇒ neue Meldung statt fremdem Text. Ergebnis in den Log.
5. **Abschluss.** `CHANGELOG.md` eine Zeile unter `[Unreleased]`; danach Orchestrator-Arbeit:
   `docs/34` (der Abschnitt zur Beobachtung bekommt den Video-Vergleich), `docs/README.md`,
   `status: active`, `## Review`, `## Log`.

Stufe 2 hängt an Stufe 1: ohne den roten Fall ist nicht belegt, dass die Bindung der Grund
war.

## Bekannte Lücken (2026-12-03)

- **Der Live-Beleg braucht zwei Videos mit Untertiteln.** Ohne Spur entsteht der Fehler aus
  `docs/79`, und die Bindung wird nicht geprüft.
- **Chromium bleibt zurück.** Dort steht dieselbe Lücke, bis ein Inkrement nachzieht.
- **Ein Tab mit zwei Videos in einem Dokument** (SPA-Wechsel ohne Navigation) ist nicht
  gemessen. Die Tab-Adresse ändert sich dabei; ob `videoIdOf` greift, ist offen. Der
  Live-Beleg in Stufe 4 ist der normale Wechsel per Navigation, nicht dieser Fall.
- **Die Menü-Meldung `4 entries instead of 5`** (frischer Tab, `<video-b>`) ist ein eigener
  Fehler und nicht Teil dieser Spec.

## Open questions

Keine.

## Review

| Runde | Datum | Urteil | Grund |
|---|---|---|---|
| 1 | 2026-12-03 | `nicht bestanden` | Die neue Meldung hätte `no_address` ersetzt und vier bestehende Fälle gerissen, die `"en"` und `track file` prüfen; sie war außerdem für drei der vier `no_address`-Ursachen falsch; Fall 2 war als Rot-Beweis deklariert, obwohl er heute grün ist; Kriterium 3 maß eine Codeform (`entry.videoId`), Kriterium 4 nannte einen Fallnamen, den es nicht gibt; der Rot-Beweis beschrieb eine Wirkung, die das Fixture nicht erzeugen kann |
| 2 | 2026-12-03 | `nicht bestanden` | Fall 3 (leere `videoId`) fiel durch beide Zeilen der Zwei-Fälle-Tabelle, sein Wortlaut war ungepinnt; der Abschnitt `## Amendments` fehlte, obwohl Stufe 5 `docs/34` ändert; „vier Ursachen" war keine Zahl aus dem Baum; drei Zeilenanker lagen daneben; Kriterium 4 war kein Kriterium |
| 3 | 2026-12-03 | im Review | Runde-2-Befunde eingearbeitet, siehe Log |

## Log

- **2026-12-03, angelegt.** Anlass gemessen: nach `<video-a>` antwortete `<video-b>` im
  selben Tab zweimal mit 18 962 Zeichen aus dem ersten Video; Titel und Seite waren korrekt.
- **2026-12-03, Runde 1 eingearbeitet.** Die neue Meldung ersetzt nichts: sie gilt nur, wenn
  der Tab Adressen hat, die alle zu einem anderen Video gehören; `noCaptionFileMessageFor`
  und die vier Fälle, die seinen Wortlaut prüfen, bleiben. `videoIdOf` ist als neue Funktion
  benannt (die Gegenrichtung zu `:4815`). Fall 2 ist Wächter, nicht Rot-Beweis. Stufe 1 sagt,
  was das Fixture beweisen kann (die veraltete Adresse wird geholt) und was nicht (ein
  bestimmter Text). Kriterium 3 misst jetzt die unberührte alte Meldung statt einer
  Codeform. Video-Kennungen sind Platzhalter.

- **2026-12-03, Runde 2 eingearbeitet.** Die Zwei-Fälle-Tabelle hat eine dritte Zeile: eine
  Adresse ohne `v` gehört zu keinem Video und antwortet mit der **alten** Meldung; Fall 3
  pinnt das im Namen (`…_shouldRefuseTheAddress`). `## Amendments` trägt die Änderung an
  `docs/34`. „Vier Ursachen" ist durch die Aufzählung ersetzt. Die Anker sind berichtigt
  (`:4843` Ablage, `:5257` Konstante, `:5277` Wurf, `:17146` Fallname). Kriterium 4 ist
  wieder ein Kommando.
