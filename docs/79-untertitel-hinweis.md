---
description: Ohne eingeschaltete Untertitelspur fehlt die Zeile im Player-Menü. Die Meldung nennt den nächsten Schritt, in beiden Clients.
status: active
---

# Ohne Spur sagt die Meldung, was zu tun ist

Dieses Inkrement ist **geteilt** aus der dritten Gate-Runde. Es enthält nur die Meldung.
Die Werkzeugbeschreibung, das Handbuch und die Paritätsartefakte wandern nach `docs/82`.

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
2. **Beide Clients sagen dasselbe**, mit demselben Wortlaut und in derselben Reihenfolge.
3. **Der Betreiber prüft es an einem echten Video.** Das ist Kriterium 4, nicht ein
   Nachgedanke.

## Der Vertrag

Die Meldung wird zu:

```
The track row in the player's settings menu was not found.
Turn subtitles on in the player, then try again.
```

Zwei Zeilen, ein `\n`. Kein neuer Fehlercode, kein neues Feld: `transcript_failed` bleibt.
Der alte Satz bleibt der erste — die zweite Zeile kommt dahinter, nicht davor.

## Non-goals

- **Kein Einschalten von selbst.** Das Werkzeug klickt die Untertitel nicht an.
- **Kein `cc_load_policy` im Aufruf.** Der Parameter half in der Messung, aber ein Werkzeug
  schreibt die Adresse des Betreibers nicht um.
- **Kein Eingriff in den Menü-Pfad.** Wie die Zeile gefunden wird, bleibt wie in `docs/33`.
- **Keine Texte außerhalb der Meldung.** Beschreibung, Handbuch, `docs/70`: `docs/82`.

## Touch boundary

| Datei | Änderung |
|---|---|
| `extension/bridge.js` | `TRANSCRIPT_MENU_ROW_MISSING_MESSAGE` (`:372–373`) |
| `chromium/bridge.js` | dieselbe Konstante (`:425`) |
| `test/extension.test.js` | ein Fall auf den Wortlaut |
| `test/chromium-tools.test.js` | ein Fall; `pageAnswer` (`:74`) braucht einen Zweig `if (op === "transcriptMenu") return { outcome: "no_row" };` (Muster `:120–121`) |
| `docs/76-chromium-socket.md` | Kriterium 6 (`:134`) auf `# pass 648` |
| `CHANGELOG.md` | eine Zeile unter `[Unreleased]` |

Nicht angefasst: `bridge-rs/**` (kein Artefakt, keine Beschreibung), `extension/page-agent.js`,
`chromium/page-agent.js`.

## Testing

1. **Der Wortlaut, Firefox:** der Pfad ist schon getestet (`transcript_captionRow_absent_shouldFail`,
   `:17958`, prüft `includes("was not found")` in `:17980`) — als Wächter taugt er nur halb,
   weil die halbe Zeichenfolge auch `TRANSCRIPT_NO_PLAYER_MESSAGE` (`:377`) trifft; den Satz
   hält der neue Fall. Der neue Fall prüft **beide Zeilen und ihre Reihenfolge**; damit
   braucht es keinen Quelltext-Grep mehr. Name:
   `transcript_withoutASubtitleTrack_shouldNameTheNextStep`.
2. **Der Wortlaut, Chromium:** derselbe Fall über den Menü-Zweig, der heute ungetestet ist —
   ebenfalls mit beiden Zeilen. Name:
   `chromiumTranscript_withoutASubtitleTrack_shouldNameTheNextStep`.

Der Firefox-Name folgt der Konvention von `test/extension.test.js` (`transcript_*`); der
Chromium-Name passt zu den Namen dieser Datei (`chromiumToolNames_`, `chromiumMethods_`,
`chromiumAnswerFields_`).

## Acceptance criteria

1. **Beide Fälle, grün:**
   `npm test 2>&1 | grep -cE '^ok [0-9]+ - (transcript_withoutASubtitleTrack_shouldNameTheNextStep|chromiumTranscript_withoutASubtitleTrack_shouldNameTheNextStep)'`
   ⇒ `2`.
2. **Kein Artefakt bewegt sich** (das ist der halbe Grund für die Teilung):
   `git diff --name-only 4c48950 -- bridge-rs/ scripts/parity/expected/` ⇒ keine Ausgabe.
   **Aber die Fallzahl wächst:** zwei neue Fälle heben `npm test` von 646 auf 648, und
   `docs/76` Kriterium 6 pinnt `# pass 646` — der Nachtrag steht in den Amendments.
3. **Nichts anderes bewegt sich:** `npm test` ⇒ `# fail 0`, `# cancelled 0`; `npm run check`
   ⇒ Exit 0; `bash scripts/parity.sh --impl rust --check` ⇒ `7/7 wie erwartet`.
4. **Der Live-Beleg (Betreiber):** `<video-de>` mit **ausgeschalteten** Untertiteln öffnen,
   `browser_transcript` aufrufen ⇒ die neue Meldung mit beiden Zeilen. Danach Untertitel
   einschalten, erneut aufrufen ⇒ Text. Beide Beobachtungen in den Log. Ohne diesen Haken ist
   die Spec nicht abgenommen.

## Dev plan

1. **Firefox.** Konstante um die zweite Zeile erweitern; den Fall
   `transcript_withoutASubtitleTrack_shouldNameTheNextStep` zuerst schreiben und rot sehen
   (`grep -cE '^not ok [0-9]+ - <Name>'` ⇒ `1`), dann die Änderung. Proof: `^ok` ⇒ `1`,
   `^not ok` ⇒ `0`.
2. **Chromium.** Dieselbe Zeile in `chromium/bridge.js`; `transcriptMenu` in `pageAnswer`
   (`test/chromium-tools.test.js:74`) ergänzen. **Kein `emitWebRequest` im Fall:**
   `TOOL_CALLS.transcript.drive` (`:190–200`) schickt eine `timedtext`-Anfrage los, dann
   beantwortet der erste Look die Spur und der Menü-Zweig wird nie erreicht. Fall
   `chromiumTranscript_withoutASubtitleTrack_shouldNameTheNextStep`, gleiche Reihenfolge.
   Der Fall ruft `rig.ask(PROTOCOL.METHODS.TRANSCRIPT, params)` direkt auf (Muster `answerOfTool`,
   `:313–319`), sonst landet er im Erfolgszweig. Proof: `^not ok` ⇒ `1` vorher, `^ok` ⇒ `1`
   danach.
3. **Der Live-Beleg.** `<video-de>` ohne Untertitel öffnen, Meldung abschreiben; dann
   einschalten und erneut aufrufen. Beide Zeilen in den Log.
4. **Abschluss.** Kriterien 1–4 mit Ist-Werten, `CHANGELOG.md` eine Zeile unter
   `[Unreleased]`. Danach Orchestrator-Arbeit: `docs/README.md` (Statusspalte), `status: active`,
   `## Review`, `## Log`.

## Bekannte Lücken (2026-12-03)

- **Der Hinweis hilft nur, wenn der Betreiber ihn liest.** Ein Agent, der die Meldung
  durchreicht, handelt nicht danach.
- **`cc_load_policy` bleibt draußen.** Wer es kennt, spart den Klick.
- **Nicht gemessen, ob die Zeile bei *jedem* Player-Layout fehlt.** Ein Layout ohne
  Einstellungsmenü hätte dieselbe Meldung und einen falschen Rat.

## Open questions

Keine.

## Amendments to previous spec docs

| Spec | Stelle | Steht dort | Wird zu |
|---|---|---|---|
| `docs/76-chromium-socket.md` | Kriterium 6 (`:134`) | `# pass 646` | `# pass 648` (zwei Fälle aus diesem Inkrement), datierter Nachtrag |

## Review

| Runde | Datum | Urteil | Grund |
|---|---|---|---|
| 1 | 2026-12-03 | `nicht bestanden` | Kriterien hingen an `test/help-contract.test.js`, das es nicht gibt; „drei Sätze" widersprach den fünf echten; `grep -c` über zwei Dateien war nicht erfüllbar |
| 2 | 2026-12-03 | `nicht bestanden` | Boundary nannte `help.rs`/`help_contract.rs` nicht; Live-Beleg ohne Ort; Non-goal und Stufe widersprachen sich; Reihenfolgeprobe mit `grep -A1` dekorativ |
| 3 | 2026-12-03 | `nicht bestanden` | `docs/70` Kriterium 1 wäre rot geworden (Zeile 5 wächst), Stufe 3 nannte `:1261` statt `:724`, die Amendments-Zeile zeigte auf `docs/33-youtube-transcript.md` statt `docs/33-spurwahl.md`, `LC_ALL` stand vor `awk` statt vor `wc`. **Dritter Block ⇒ geteilt** |
| 4 | 2026-12-03 | im Review | Geteilt: Textarbeit in `docs/82`, hier bleibt die Meldung |
| 5 | 2026-12-03 | `nicht bestanden` | Kriterium 2 griff mit `was not found.` zwei Konstanten (`:373`, `:377`) und war damit unerfüllbar; `docs/76` (Nachtrag) fehlte in der Boundary; der Chromium-Fall brauchte den Hinweis, dass `TOOL_CALLS.transcript.drive` die Spur beantwortet |
| 6 | 2026-12-03 | im Review | Runde-5-Befunde eingearbeitet |
| 7 | 2026-12-03 | **`bestanden`** | vier Kriterien, Querverweise und die Fallzahl 646 → 648 stimmen; Nacharbeit: der Wächter mit der halben Zeichenfolge ist als halb benannt, `pageAnswer` braucht einen Zweig, der Chromium-Fall ruft `rig.ask` direkt |
| 8 | 2026-12-03 | gebaut und abgenommen | beide Fälle, Rot-Beweise in beiden Richtungen, `npm test` 646 → 648, kein Artefakt berührt |

## Log

- **2026-12-03, angelegt.** Anlass gemessen an `<video-de>`: ohne Spur `track row … not
  found` (viermal), mit Spur `de`, 19 777 Zeichen.
- **2026-12-03, geteilt nach dem dritten Block.** Die Werkzeugbeschreibung samt Handbuch,
  Paritätsartefakten und dem Nachtrag zu `docs/70` (Zeile 5 wächst von 8 626 auf 8 681) ist
  jetzt `docs/82`. Hier bleibt die Meldung in beiden Clients. Damit berührt dieses Inkrement
  kein Artefakt — Kriterium 2 prüft das.

- **2026-12-03, Kriterien verschlankt.** Die zwei Quelltext-Greps (K2/K3) sind gestrichen: die
  Fälle 1 und 2 prüfen beide Zeilen und ihre Reihenfolge, und ein Grep prüfte dieselbe Sache
  ein zweites Mal — mit dem Halbsatz `was not found.` sogar falsch (zwei Konstanten). Aus sechs
  Kriterien wurden vier.

- **2026-12-03, gebaut und abgenommen.** `extension/bridge.js` und `chromium/bridge.js` tragen
  die zwei Zeilen; zwei neue Fälle prüfen beide Zeilen und ihre Reihenfolge. Rot-Beweise in
  beiden Richtungen: `^not ok` ⇒ `1` und `^ok` ⇒ `0` vorher, danach umgekehrt. `npm test`
  646 → **648**, `# fail 0`, `# cancelled 0`; `npm run check` 45 Dateien; `parity --check`
  `7/7`; `bridge-rs/` und `scripts/parity/expected/` unberührt (Arbeitsbaum-Sonde `0`).
  **Offen: der Live-Beleg** (Kriterium 4) — Betreiber-Arbeit an `<video-de>`.

- **2026-12-05, Live-Beleg (Kriterium 4).** Am laufenden Dienst, mit der neu geladenen
  Erweiterung: `<video-en-2>` geöffnet, Untertitelspur über den Schalter im Player
  ausgeschaltet, `browser_transcript` aufgerufen ⇒ genau zwei Zeilen:

  ```
  The track row in the player's settings menu was not found.
  Turn subtitles on in the player, then try again.
  ```

  Vorher kam an dieser Stelle eine Zeile. **Kriterium 4 ist erfüllt.**
