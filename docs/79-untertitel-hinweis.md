---
description: Ohne eingeschaltete Untertitelspur fehlt die Zeile im Player-Menü. Die Meldung nennt den nächsten Schritt, statt den Betreiber raten zu lassen.
status: proposed
---

# Ohne Spur sagt die Meldung, was zu tun ist

## Anlass

`browser_transcript` liest die Spur über das Menü des Players. Ohne aktive Untertitelspur
steht dort keine Zeile, und das Werkzeug antwortet (`extension/bridge.js:373`,
`chromium/bridge.js:425`):

```
The track row in the player's settings menu was not found.
```

**Gemessen am 2026-12-03** an `<video-de>` (deutsche Tonspur, Untertitel aus): ohne Spur
genau diese Meldung, viermal hintereinander. Mit einer aktiven Spur oder mit
`cc_load_policy=1` im Aufruf derselben Seite:

```
requestedLanguage: "de", deliveredLanguage: "de",
source: "ytplayer.bootstrapPlayerResponse", totalChars: 19777
```

Der Satz ist nicht falsch, aber er führt in die Irre. Er klingt nach einem Fehler des
Werkzeugs. In Wahrheit fehlt eine Einstellung, die der Betreiber in zwei Klicks setzt.

## Ziel

1. **Die Meldung nennt den nächsten Schritt:** Untertitel im Player einschalten, dann
   erneut aufrufen.
2. **Die Werkzeugbeschreibung sagt es vorab.** Sie ist heute fünf Sätze lang
   (`BROWSER_TRANSCRIPT_DESCRIPTION`, `bridge-rs/src/mcp/tools.rs:443`); ein Satz kommt
   hinzu, keiner fällt weg.
3. **Beide Clients sagen dasselbe.** Firefox und Chromium tragen die Zeile je einmal.

## Der Vertrag

Die Meldung wird zu:

```
The track row in the player's settings menu was not found.
Turn subtitles on in the player, then try again.
```

Zwei Zeilen, ein `\n`. Kein neuer Fehlercode, kein neues Feld: `transcript_failed` bleibt.

**Der Beschreibungszusatz, wörtlich.** An `BROWSER_TRANSCRIPT_DESCRIPTION` hängt ein Satz:

```
The player needs a subtitle track that is switched on.
```

Er kommt **ans Ende** der fünf Sätze, damit kein bestehender Satz wandert:
`help_contract.rs:685` (`transcriptManual_shouldSayThatCharsCanExceedMaxChars`) bewacht den
Satz zu `maxChars`. Die Grenze `tools/list` 10 000 bleibt (`docs/71`); Zeile 5 des Artefakts
liegt heute bei 8 626 Zeichen, der Zusatz kostet 55 plus ein Leerzeichen.

## Amendments to previous spec docs

| Spec | Stelle | Steht dort | Wird zu |
|---|---|---|---|
| `docs/33-youtube-transcript.md` | der Menü-Abschnitt | der Weg über das Einstellungsmenü, ohne Bedingung | derselbe Weg, mit einem Satz: eine eingeschaltete Untertitelspur ist Voraussetzung, und die Meldung sagt es (`docs/79`) |

## Non-goals

- **Kein Einschalten von selbst.** Das Werkzeug klickt die Untertitel nicht an. Es sagt,
  was fehlt.
- **Kein `cc_load_policy` im Aufruf.** Der Parameter half in der Messung, aber ein Werkzeug
  schreibt die Adresse des Betreibers nicht um.
- **Kein Eingriff in den Menü-Pfad.** `docs/33` bekommt einen Satz (Amendments), der Weg
  selbst bleibt, wie er ist.

## Touch boundary

| Datei | Änderung |
|---|---|
| `extension/bridge.js` | `TRANSCRIPT_MENU_ROW_MISSING_MESSAGE` (`:372–373`) |
| `chromium/bridge.js` | dieselbe Konstante (`:425`) |
| `bridge-rs/src/mcp/tools.rs` | ein Satz an `BROWSER_TRANSCRIPT_DESCRIPTION` (`:443`) |
| `bridge-rs/src/mcp/help.rs` | die Zusammenfassung `TRANSCRIPT` (`:279`) bekommt denselben Hinweis — `docs/77:74` nennt Handbuch und Beschreibung als Pflichtpaar |
| `bridge-rs/tests/help_contract.rs` | ein Fall für den neuen Satz im Handbuch |
| `bridge-rs/tests/mcp.rs` | das Literal `TRANSCRIPT_TOOL_DESCRIPTION` (`:724`), die Assertion darauf (`:1261`) und das Byte-Gleichheits-Urteil (`mcp_toolsListIsByteIdentical`, `:1359`) |
| `scripts/parity/expected/1-initialize-and-tools-list.txt` | Zeile 5, datierter Akt mit Betreiberfreigabe (`docs/77:74`, `:220`) |
| `test/extension.test.js` | ein Fall auf den Wortlaut |
| `test/chromium-tools.test.js` | ein Fall; `pageAnswer` (`:120–135`) braucht `transcriptMenu: { outcome: "no_row" }` |

Nicht angefasst: `extension/page-agent.js`, `chromium/page-agent.js`, `bridge-rs/src/hub.rs`.

## Testing

1. **Der Wortlaut, Firefox:** ein Fall, der die Meldung ohne Spur erzwingt und beide Zeilen
   prüft. Der Pfad ist schon getestet (`transcript_captionRow_absent_shouldFail`); der neue
   Fall prüft den Text. Name: `bridge_withoutASubtitleTrack_shouldNameTheNextStep`.
2. **Der Wortlaut, Chromium:** derselbe Fall in `test/chromium-tools.test.js`, über den
   Menü-Zweig, der heute ungetestet ist. Name:
   `chromiumTools_withoutASubtitleTrack_shouldNameTheNextStep`.
3. **Die Beschreibung:** `cargo test --manifest-path bridge-rs/Cargo.toml --test help_contract`
   trägt einen Fall, der den neuen Satz im Handbuch und in der Beschreibung findet. Name:
   `transcriptManual_shouldNameTheSubtitleCondition`.

## Acceptance criteria

1. **Die Meldung nennt den Schritt:**
   `npm test 2>&1 | grep -cE '^ok [0-9]+ - (bridge_withoutASubtitleTrack_shouldNameTheNextStep|chromiumTools_withoutASubtitleTrack_shouldNameTheNextStep)'`
   ⇒ `2`.
2. **Der alte Satz bleibt der erste, in beiden Clients** — zwei Greps und eine
   Reihenfolgeprobe:
   `grep -c "Turn subtitles on in the player" extension/bridge.js` ⇒ `1`;
   `grep -c "Turn subtitles on in the player" chromium/bridge.js` ⇒ `1`;
   `grep -A1 "track row in the player's settings menu was not found" extension/bridge.js | tail -n +2 | grep -c "Turn subtitles on"` ⇒ `1`
   (`tail -n +2` wirft die Trefferzeile weg — sonst wäre die Probe grün, wenn beide Sätze in
   einer Zeile stünden).
3. **Die Beschreibung nennt die Bedingung:**
   `cargo test --manifest-path bridge-rs/Cargo.toml --test help_contract 2>&1 | grep -c '^test transcriptManual_shouldNameTheSubtitleCondition ... ok'`
   ⇒ `1`.
4. **Die Grenze hält** (Zeile 5, nicht das `tools`-Array — `docs/70:89`):
   `LC_ALL=C.UTF-8 awk 'NR==5' scripts/parity/expected/1-initialize-and-tools-list.txt | wc -m`
   ⇒ heute `8626`, nach dem Bau mehr (der Wert wird beim Bau gemessen und im Log
   eingetragen); er bleibt unter 10 000.
5. **Die Parität hält:** `bash scripts/parity.sh --impl rust --check` ⇒ `7/7 wie erwartet`.
6. **Nichts anderes bewegt sich:** `npm test` ⇒ `# fail 0`, `# cancelled 0`; `npm run check`
   ⇒ Exit 0; `cargo test --manifest-path bridge-rs/Cargo.toml` ⇒ alle Blöcke grün.
7. **Der Live-Beleg (Betreiber):** `<video-de>` mit **ausgeschalteten** Untertiteln öffnen,
   `browser_transcript` aufrufen ⇒ die neue Meldung mit beiden Zeilen. Danach Untertitel
   einschalten, erneut aufrufen ⇒ Text. Beide Beobachtungen trägt der Betreiber in den Log
   ein. Ohne diesen Haken ist die Spec nicht abgenommen.

Kriterium 2 ist ein Wächter: es hält den alten Satz als ersten fest, damit der Zusatz nicht
an seine Stelle tritt.

## Dev plan

1. **Firefox.** `TRANSCRIPT_MENU_ROW_MISSING_MESSAGE` um die zweite Zeile erweitern; den Fall
   `bridge_withoutASubtitleTrack_shouldNameTheNextStep` zuerst schreiben und rot sehen
   (`grep -cE '^not ok [0-9]+ - <Name>'` ⇒ `1`), dann die Änderung. Proof: `^ok` ⇒ `1`,
   `^not ok` ⇒ `0`.
2. **Chromium.** Dieselbe Zeile in `chromium/bridge.js`; `transcriptMenu` in `pageAnswer`
   ergänzen; Fall `chromiumTools_withoutASubtitleTrack_shouldNameTheNextStep`, gleiche
   Reihenfolge. Proof: `^not ok` ⇒ `1` vorher, `^ok` ⇒ `1` danach.
3. **Beschreibung.** Den Satz anhängen, das Literal in `bridge-rs/tests/mcp.rs:1261` und
   Zeile 5 des Artefakts ziehen; Fall `transcriptManual_shouldNameTheSubtitleCondition`.
   Proof: `cargo test --test help_contract` ⇒ der neue Name fehlt vorher (`0`) und steht
   danach (`1`).
4. **Der Live-Beleg.** `<video-de>` ohne Untertitel öffnen, `browser_transcript` aufrufen,
   Meldung abschreiben; dann Untertitel einschalten und erneut aufrufen. Beide Zeilen in den
   Log. Das ist Kriterium 7.
5. **Abschluss.** Kriterien 1–7 mit Ist-Werten, `CHANGELOG.md` eine Zeile unter
   `[Unreleased]`. Danach Orchestrator-Arbeit: `docs/33` (Amendments-Zeile), `docs/README.md`
   (Statusspalte), `status: active`, `## Review`, `## Log`.

Stufe 3 hängt an 1 und 2 nicht.

## Bekannte Lücken (2026-12-03)

- **Der Hinweis hilft nur, wenn der Betreiber ihn liest.** Ein Agent, der die Meldung
  durchreicht, handelt nicht danach.
- **`cc_load_policy` bleibt draußen.** Wer es kennt, spart den Klick; das Werkzeug sagt es
  nicht.
- **Nicht gemessen, ob die Zeile bei *jedem* Player-Layout fehlt.** Ein Layout ohne
  Einstellungsmenü hätte dieselbe Meldung und einen falschen Rat.
- **Der Live-Beleg ist ein Kriterium, kein Nachgedanke.** Kriterium 7 prüft an einem echten
  Video, dass die Meldung erscheint; der Betreiber trägt das Ergebnis in den Log ein.

## Open questions

Keine.

## Review

| Runde | Datum | Urteil | Grund |
|---|---|---|---|
| 1 | 2026-12-03 | `nicht bestanden` | Kriterien 3/4 hingen an `test/help-contract.test.js`, das es nicht gibt; „drei Sätze" widersprach den fünf echten; Kriterium 2 war als `grep -c` über zwei Dateien nicht erfüllbar; die Parität der Artefakte fehlte in Boundary und Kriterien |
| 2 | 2026-12-03 | `nicht bestanden` | Boundary nannte `help.rs` und `help_contract.rs` nicht, obwohl Kriterium 3 sie verlangt; der Live-Beleg war an eine Stufe verwiesen, die ihn nicht enthielt; Non-goal und Stufe 5 widersprachen sich zu `docs/33`; die Reihenfolgeprobe war grün, wenn beide Sätze in einer Zeile standen; `## Amendments` fehlte |
| 3 | 2026-12-03 | im Review | Runde-2-Befunde eingearbeitet, siehe Log |

## Log

- **2026-12-03, angelegt.** Anlass gemessen an `<video-de>`: ohne Spur `track row … not
  found` (viermal), mit Spur `de`, 19 777 Zeichen. `cc_load_policy=1` im Aufruf half
  ebenfalls, bleibt aber draußen.
- **2026-12-03, Runde 1 eingearbeitet.** Die Beschreibungsprüfung läuft über
  `cargo test --test help_contract` (ein JS-Testfile dieses Namens gibt es nicht). Der
  Vertrag pinnt den englischen Satz wörtlich und nennt die fünf bestehenden Sätze als
  Bestand. Kriterium 2 grept einzeln und prüft die Reihenfolge. Boundary und Kriterien
  führen `bridge-rs/tests/mcp.rs` und Zeile 5 des Paritätsartefakts. Der Chromium-Fall
  zieht nach `test/chromium-tools.test.js`, weil dort der `pageAnswer`-Rig liegt. Die
  Video-Kennungen sind Platzhalter (`docs/README.md`, „Platzhalter in den Messungen").

- **2026-12-03, Runde 2 eingearbeitet.** Boundary nennt `bridge-rs/src/mcp/help.rs` (`TRANSCRIPT`,
  `:279`) und `bridge-rs/tests/help_contract.rs`; der Live-Beleg ist Kriterium 7 und Stufe 4.
  Der Non-goal-Satz zu `docs/33` sagt jetzt „kein Eingriff in den Menü-Pfad", und der neue
  Abschnitt `## Amendments to previous spec docs` trägt die Änderung. Die Reihenfolgeprobe
  wirft mit `tail -n +2` die Trefferzeile weg. Das Literal der Beschreibung steht bei
  `:724`, die Assertion bei `:1261`.
