---
description: Der Chromium-E2E-Job ist seit dem 29.11. rot, weil ein Artefakt-Download das Ausführungsrecht verliert. Das Skript setzt es zurück, und ein Kriterium beobachtet den Job statt nur seine YAML.
status: active
---

# Der Chromium-Lauf startet seinen eigenen Rechner

## Anlass

Der Job `e2e-chromium` scheitert in der CI, seit mindestens dem 29.11., und niemand hat es
gesehen. Belege aus den Läufen des Repos:

| Lauf | ID | `e2e-chromium` |
|---|---|---|
| `0.9.1` (2026-12-08) | `48119718471` | failure |
| `0.9.0` (2026-12-06) | `47652818985` | failure |
| `docs/77 gebaut` (2026-11-29) | `46249302737` | failure |

Nachzusehen mit `gh run view <ID> --repo adrianhoehne/browser-control-mv3 --log-failed`.
Der Job selbst ist seit `1a82423` (2026-11-27, `docs/75` gebaut) unverändert. **Ob er je grün
war, ist nicht geprüft** — steht in den Bekannten Lücken.

Die Log-Zeile des Jobs:

```
Error: spawn …/bridge-rs/target/x86_64-unknown-linux-musl/release/browser-control-bridge EACCES
```

**Der Grund.** Der Job holt das Binary als Artefakt
(`actions/download-artifact@v4`, `name: bridge-linux`). Der **Artefakt-Dienst** gibt die Dateien
mit Modus `0644` zurück; das Zip-Format selbst kann Rechte tragen (`bundle.sh:156–160` sagt das
auch, und die portablen Zips beweisen es). Nach dem Download steht die Datei mit `rw-r--r--`
da, und `spawn` verweigert den Start. `bundle.sh` fängt genau das für die portablen Zips ab
(`:161`, `:163`); der E2E-Job hat keine solche Stelle.

**Warum `e2e` daneben grün ist.** Der Firefox-Job läuft auf `windows-latest`. Windows kennt
den Ausführungsbit nicht; die `.exe` startet ohne Frage. Nur der Linux-Job hat das Problem.

**Warum die Spec es nicht fing.** `docs/75` prüft den Lauf auf dem Rechner des Betreibers
(Kriterium 5) und den **Text** des Jobs (Kriterium 3). Ein Job, der den Text erfüllt und beim
Start stirbt, ist damit grün. Kein Kriterium beobachtete den Job selbst.

## Ziel

1. **Das Skript macht das Binary ausführbar**, bevor es startet. Ein Artefakt-Download darf den
   Lauf nicht mehr verhindern.
2. **Das ist geprüft, nicht behauptet:** ein Fall zeigt, dass die Datei ohne Bit nicht startet
   und mit Bit startet.
3. **Der Job wird als Ganzes beobachtet.** Ein Kriterium, das nur YAML liest, reicht nicht.
4. **Der lokale Lauf bleibt unberührt.** Wo das Binary schon ausführbar ist, ändert sich
   nichts: die Funktion **fügt** die Ausführungsbits hinzu und lässt alle anderen Rechte stehen.

## Der Vertrag

**Ein neuer Baustein** `scripts/e2e/binary-permissions.mjs` mit einer exportierten Funktion:

```
ensureExecutable(file) → file
```

Sie setzt **das Ausführungsrecht des Eigentümers**, ohne ein anderes Recht anzufassen:

```
chmodSync(file, statSync(file).mode | 0o100)
```

Gemessen (Node 22): `0644 → 0744`, `0700 → 0700`, `0600 → 0700`, `0750 → 0750`, `0775 → 0775`.
Gruppe und Welt bekommen **kein** Ausführungsrecht dazu — `| 0o111` täte das (`0700 → 0711`),
und niemand braucht es hier.

**Zu einem Link.** `chmod` folgt auf Linux dem Link; wer `lstatSync` liest, schreibt den Modus
des **Links** (`0777`) auf das **Ziel** — gemessen, und das wäre ein Rechte-Loch. `statSync` ist
deshalb richtig: sie liest den Modus der Datei, die gestartet wird.

**Fehlt die Datei,** wirft die Funktion `ENOENT`. Am Aufrufort ist das gedeckt:
`resolveBinary()` prüft mit `existsSync` und bricht mit einer Meldung ab, bevor die Funktion
läuft. Auf Systemen ohne Ausführungsbit (Windows) ist der Aufruf wirkungslos, nicht schädlich.

**`scripts/e2e/chromium-run.mjs`** ruft sie direkt nach `resolveBinary()` (`:124`, Aufrufstelle
`:480`) auf, bevor irgendetwas das Binary startet (`:195`, `spawn` in `:197`).

**Warum ein eigener Baustein.** Die Funktion muss prüfbar sein, ohne einen Browser zu starten,
und sie soll auch ein `E2E_BINARY` abdecken, das aus einer Zip kommt. Ein eigener Baustein macht
sie an der Stelle prüfbar, an der sie wirkt.

**Was sich nicht ändert.** Der Workflow bleibt, wie er ist. Ein `chmod`-Schritt dort wäre eine
zweite Stelle, die dasselbe tut; das Skript ist die Stelle, die auch lokal greift.

## Non-goals

- **Kein neuer Job, kein neuer Runner.** Der Fehler sitzt im Start, nicht im Aufbau.
- **Keine Änderung an `scripts/e2e/run.mjs`.** Gemessen rot ist der Chromium-Job; der
  Firefox-Lauf ist nicht Teil dieses Inkrements.
- **Keine Änderung an der Aussage von `docs/75`s Kriterien.** Sie bleiben gültig und bekommen
  einen Satz dazu (Amendments).

## Touch boundary

| Datei | Änderung |
|---|---|
| `scripts/e2e/binary-permissions.mjs` | neu, die Funktion |
| `scripts/e2e/chromium-run.mjs` | ein Aufruf nach `resolveBinary()` |
| `test/chromium-e2e.test.js` | zwei Fälle; der Testkopf-Satz (`:12–13`, „no process is started here") bekommt die Ausnahme für Fall 1 |
| `docs/75-chromium-messung.md` | Amendments-Zeile und datierter Log-Eintrag |
| `docs/76-chromium-socket.md` | Kriterium 6 (`:134`) auf `# pass 669` |
| `docs/README.md` | Registry-Zeile |
| `docs/PROJECT-STATE.md` | `npm test` 667 → 669 (Paar mit `docs/README.md`) |
| `docs/86-e2e-binary-ausfuehrbar.md` | Status, Review, Log (Orchestrator) |
| `CHANGELOG.md` | eine Zeile in der obersten Sektion |

Nicht angefasst: `extension/**`, `chromium/**`, `bridge-rs/**`, `.github/workflows/**`.

## Testing

Datei für beide Fälle: `test/chromium-e2e.test.js`.

1. **Die Datei ohne Bit startet nicht, mit Bit schon.** Fixture ist ein Zwei-Zeiler
   `#!/bin/sh\nexit 0` in einem temporären Verzeichnis, **nicht** das Bridge-Binary: das würde
   nach dem `chmod` seinen Listener auf `127.0.0.1:8110` starten, und dort hält der Dienst des
   Betreibers den Port (`EADDRINUSE`). Kopie mit Modus `0o644` ⇒ `spawn` scheitert mit `EACCES`;
   nach `ensureExecutable` ⇒ Exit `0`. Das Fixture wird **neu geschrieben** (kein `cp`), in
   einem Verzeichnis unter `os.tmpdir()`; ist `TMPDIR` mit `noexec` eingehängt, nimmt der Fall
   ein Verzeichnis unter `$HOME`. Der
   Testkopf von `test/chromium-e2e.test.js` (`:12–13`) sagt, hier starte kein Prozess — für
   diesen Fall gilt die Ausnahme, weil er den Modus prüft und keinen Browser braucht. Auf
   Windows kennt `spawn` den Bit nicht: der Fall läuft dort mit `# SKIP`, und Kriterium 1 erlaubt
   das. Name:
   `chromiumE2E_shouldMakeTheBinaryExecutableBeforeSpawning`.
2. **Die Funktion lässt andere Rechte in Ruhe:** Eingabe `0o700` bleibt `0o700`, `0o750` bleibt
   `0o750`, und `0o644` wird `0o744` (nur das Eigentümerrecht kommt dazu). Auf Windows trägt der
   Fall `# SKIP` — `chmodSync` ändert dort nur das Schreibrecht, und `statSync().mode` führt
   keinen Ausführungsbit. Name:
   `chromiumE2E_ensureExecutable_shouldKeepAnExecutableFile`.
3. **Die Verdrahtung.** Fall 1 prüft die Funktion an einer Kopie, nicht das Skript — die
   Verdrahtung belegt Kriterium 5 (der CI-Job). Die Spec behauptet hier keinen zweiten Beweis.

## Acceptance criteria

1. **Zwei Fälle, grün** (auf Windows tragen **beide** `# SKIP`; der Zähler bleibt dann bei `2`,
   davon zwei Zeilen mit `# SKIP`. Die `# pass`-Zahl nennt Kriterium 2):
   `npm test 2>&1 | grep -cE '^ok [0-9]+ - chromiumE2E_(shouldMakeTheBinaryExecutableBeforeSpawning|ensureExecutable_shouldKeepAnExecutableFile)( # SKIP.*)?$'`
   ⇒ `2` (Linux).
2. **Die Zahl steht:** zwei neue Fälle heben `npm test` von `667` auf **`669`**:
   `npm test 2>&1 | grep -c '^# pass 669'` ⇒ `1`, `grep -c '^# fail 0'` ⇒ `1`,
   `grep -c '^# cancelled 0'` ⇒ `1`; `npm run check` ⇒ Exit 0. Auf Windows tragen beide neuen
   Fälle `# SKIP` (Modus-Bits gibt es dort nicht): `# pass 667` und `# skipped 2`, und der Log
   nennt die Zahl.
3. **Nichts anderes bewegt sich:**
   `git status --porcelain --untracked-files=all -- .github/workflows extension chromium bridge-rs scripts/parity/expected scripts/e2e/run.mjs scripts/e2e/build-test-extension.mjs | wc -l`
   ⇒ `0`; `bash scripts/parity.sh --impl rust --check` ⇒ `7/7 wie erwartet`.
4. **Der lokale Lauf bleibt grün** (Wächter, heute schon): `node scripts/e2e/chromium-run.mjs`
   ⇒ Exit 0 mit `e2e: ok` auf stdout. Er beweist die Verdrahtung **nicht** — das tut Kriterium 5.
5. **Der CI-Job ist grün (Betreiber, nach dem Push).** Der Workflow kennt nur `push` auf
   `main`/`master`/Tags und `pull_request`; im Repo gibt es nur `main`, und ein Push auf einen
   Neben-Zweig erzeugt **keinen** Lauf. Beobachtet wird deshalb der Lauf, der **diesen Commit auf
   `main`** trägt:
   `gh run list --repo adrianhoehne/browser-control-mv3 --commit "$(git rev-parse HEAD)" --branch main
   --json status,conclusion,headSha --jq '.[0]'` ⇒ `completed`/`success`, und
   `gh run view <ID> --json jobs --jq '.jobs[] | select(.name=="e2e-chromium") | .conclusion'`
   ⇒ `success`. `--commit` und nicht `--branch`: `--branch` nimmt den neuesten Lauf auf `main`,
   und ein späterer grüner Lauf würde einen roten Job dieses Commits verdecken. Das ist der eigentliche Beleg — und der erste Lauf, in dem hinter dem Start
   überhaupt etwas läuft (Bekannte Lücken). Bleibt der Job aus einem **anderen** Grund rot, ist
   das eine eigene Spec; diese Stufe wird nicht erweitert. Ohne diesen Haken ist die Spec nicht
   abgenommen.

## Dev plan

1. **Die Attrappe, dann der Rot-Beweis.** Zuerst `scripts/e2e/binary-permissions.mjs` als
   Attrappe (`export function ensureExecutable(file) { return file; }`) anlegen — ohne sie
   scheitert der statische Import der Testdatei, und es gibt keine Fallzeile zum Zählen. Dann
   Fall 1 schreiben und **rot** sehen (die Kopie bleibt `0644`, `spawn` wirft `EACCES`). Proof:
   `grep -cE '^not ok [0-9]+ - chromiumE2E_shouldMakeTheBinaryExecutableBeforeSpawning'` ⇒ `1`
   vorher, `^ok …` ⇒ `1` nach dem `chmod` in der Funktion. Danach Fall 2 gegen denselben Aufruf
   (er ist ohne ihn nicht grün).
2. **Der Aufruf.** `chromium-run.mjs` ruft die Funktion direkt nach `resolveBinary()` (`:480`).
   Proof: `grep -c 'ensureExecutable' scripts/e2e/chromium-run.mjs` ⇒ `2` (Import und Aufruf)
   **und** `grep -c 'ensureExecutable(resolveBinary())' scripts/e2e/chromium-run.mjs` ⇒ `1`.
   Beides ist sofort entscheidbar; die CI zeigt die Wirkung erst in Kriterium 5.
3. **Doku.** `docs/75` (Amendments und Log), `docs/76` (**669**), `docs/PROJECT-STATE.md`,
   `CHANGELOG`, `docs/README.md`.
4. **Abschluss.** Kriterien 1–4; dann der Push auf `main` und der Lauf aus Kriterium 5. Ergebnis
   in den Log. Erst danach `status: active`.

## Bekannte Lücken (2026-12-08)

- **Der Job war nie grün.** Vier Läufe enthalten ihn, alle vier sind an ihm gescheitert
  (`46249302737`, `47652818985`, `47696157032`, `48119718471`); zwischen dem Lauf ohne Job
  (`45896051757`, 26.11.) und dem ersten mit Job (`46249302737`, 29.11.) gibt es keinen. Nach dem
  `chmod` läuft in der CI zum ersten Mal etwas hinter dem Start — ein zweiter Fehler dort wäre
  eine eigene Spec.
- **Der lokale Lauf braucht einen Browser.** Ohne Chrome oder Chromium bleibt Kriterium 4 beim
  Betreiber.
- **Der Ausführungsbit ist ein Unix-Begriff.** Auf Windows sagt die Funktion nichts; geprüft
  wird sie deshalb auf Linux.
- **Ein zweiter Artefakt-Hop hätte dasselbe Problem.** `bundle.sh` setzt die Rechte selbst
  (`:161`, `:163`); das ist der Grund, warum nur der E2E-Job rot war.
- **Der Job kann weiter aus anderen Gründen rot werden.** Dieses Inkrement behebt den
  gemessenen Fehler, nicht jede denkbare Ursache.

## Open questions

Keine.

## Amendments to previous spec docs

| Spec | Stelle | Steht dort | Wird zu |
|---|---|---|---|
| `docs/75-chromium-messung.md` | Kriterium 3 (`:154–156`) | der Job ist über seinen **Text** gepinnt | derselbe Pin, plus der Satz: der Text beweist nicht, dass der Job startet — das Ausführungsrecht kommt aus `docs/86` |
| `docs/75-chromium-messung.md` | Dev plan, Stufe 13 (Job-Block) | der Job holt das Artefakt und startet das Skript | derselbe Block, mit dem Hinweis, dass das Skript das Ausführungsrecht setzt |
| `docs/75-chromium-messung.md` | `## Bekannte Lücken` (`:282–285`) | „Der CI-Job `e2e-chromium` ist **ungelaufen**" | er lief viermal und kam nie über den Start hinaus (vier Run-IDs in `docs/86`); offen bleibt nur die Frage, ob das Läufer-Image Chromium so mitbringt, wie die Software-Liste sagt |
| `docs/76-chromium-socket.md` | Kriterium 6 (`:134`) | `# pass` endet bei `667` (nach `docs/85`) | `669` nach `docs/86` |


## Review

| Runde | Datum | Urteil | Grund |
|---|---|---|---|
| 1 | 2026-12-08 | `nicht bestanden` | die Fallzahl war um eins zu klein (zwei Fälle ergeben 669, nicht 668); der Rot-Beweis in Stufe 1 war nicht produzierbar (ohne Modul scheitert der Import der ganzen Testdatei); Kriterium 5 war zirkulär (der Lauf zum Commit existiert erst nach der Abnahme); Fall 1 hätte das Bridge-Binary gestartet und den Port des Dienstes belegt; `0o755` widersprach Ziel 4 (das lokale Binary ist `0775`); Windows war ungeregelt; der Mechanismus war falsch beschrieben (Artefakt-Dienst, nicht Zip-Format) |
| 2 | 2026-12-08 | `nicht bestanden` | `mode | 0o111` macht aus `0700` ein `0711` — Kriterium 1 war mit dem eigenen Fall 2 unvereinbar; Kriterium 5 verlangte einen Branch-Lauf, den es ohne PR nicht gibt (das Repo hat nur `main`); Dev-Stufe 2 bewies mit Kriterium 4 etwas, das heute schon grün ist; die Aussage „der Job war nie grün" war messbar, stand aber als Lücke; zwei `## Amendments`-Überschriften; zwei Anker um eins daneben |
| 3 | 2026-12-08 | `nicht bestanden` | der Vertrag sagte `statSync` und begründete `lstat` — gemessen folgt `chmod` dem Link, und `lstatSync` hätte den Modus des Links (`0777`) aufs Ziel geschrieben; Dev-Stufe 2 verlangte `grep -c 'ensureExecutable('` ⇒ `2`, der Import trägt aber keine Klammer (Ist: `1`); Kriterium 5 filterte mit `--branch`, nicht mit `--commit` — ein späterer grüner Lauf hätte einen roten verdeckt; eine Run-ID war um eine Ziffer verrutscht; die Non-Goal-Begründung für `run.mjs` war falsch |
| 4 | 2026-12-08 | `nicht bestanden` | Kriterium 1 nannte für den `# SKIP`-Fall `1`, der eigene Regex zählt die Zeile aber mit (gemessen `2`); Kriterium 2 verlangte für Windows `668`/`# skipped 1`, während Fall 2 dort ebenfalls skippen muss (`667`/`# skipped 2`); Dev-Stufe 3 schrieb wieder `668` nach `docs/76`; `docs/75:282–285` behauptete weiter, der Job sei ungelaufen — er lief viermal und scheiterte viermal |
| 5 | 2026-12-08 | im Review | Runde-4-Befunde eingearbeitet |
| 6 | 2026-12-11 | **`bestanden`** (Kriterium 5 erfüllt) | der Lauf `48741652787` auf `main` hat `e2e-chromium: success`; damit sind alle fünf Kriterien erfüllt |
| 7 | 2026-12-11 | Nachtrag | zwei Änderungen ohne Spec, auf Betreiberanweisung: `headAndTail` und `--no-sandbox` (siehe `## Nachtrag 2026-12-11`) | Kriterien 1–4 grün; Mutantenproben: kein `chmod` ⇒ beide Fälle rot, `| 0o111` ⇒ nur Fall 2 rot; ein `0644`-Binary wird zu `0744` und läuft. **Abweichung:** vierter Block, nicht geteilt — die vier Befunde waren Zeilen, kein Zuschnitt (Betreiberentscheidung). Kriterium 5 (CI-Lauf) offen bis zum Push |

## Log

- **2026-12-08, angelegt.** Drei rote Läufe (`0.9.1`, `0.9.0`, `docs/77`) mit derselben
  `EACCES`-Zeile; der Firefox-Job daneben grün, weil Windows den Bit nicht kennt.

- **2026-12-08, Runde 1 eingearbeitet.** Zahl auf **669**; `docs/76` bekommt zusätzlich den
  `docs/85`-Schritt. Stufe 1 legt erst eine Attrappe des Moduls an, damit der Rot-Beweis eine
  Fallzeile hat. Kriterium 5 beobachtet den Lauf **zum Branch** (`pull_request` ist im Workflow
  eingetragen), nicht den Commit. Fall 1 nutzt ein Zwei-Zeiler-Fixture statt des Bridge-Binarys
  (sonst `EADDRINUSE` am Dienst des Betreibers) und trägt auf Windows `# SKIP`. Die Funktion
  **fügt** Ausführungsbits hinzu (`mode | 0o111`) statt `0o755` zu setzen. Der Mechanismus heißt
  jetzt „der Artefakt-Dienst gibt 0644 zurück", nicht „Zip verliert den Bit" — `bundle.sh:156–160`
  sagt das Gegenteil, und die portablen Zips beweisen es. Der Anlass nennt Run-IDs und das
  `gh`-Kommando; „ob der Job je grün war" steht in den Bekannten Lücken. Testing 3 behauptet
  keinen zweiten Beweis mehr; Anker `:154–157`, `docs/README.md` und `docs/76` in der Boundary.

- **2026-12-08, Runde 2 eingearbeitet.** Die Funktion setzt jetzt `mode | 0o100` — nur das
  Eigentümerrecht; `| 0o111` hätte aus `0700` ein `0711` gemacht und damit Fall 2 widerlegt.
  Kriterium 5 beobachtet den Lauf **auf `main` nach dem Push**, weil das Repo nur `main` kennt
  und ein Neben-Zweig keinen Lauf erzeugt; der Fallback steht dabei: bleibt der Job aus einem
  anderen Grund rot, ist das eine eigene Spec. Dev-Stufe 2 beweist mit `grep -c 'ensureExecutable('`
  ⇒ `2` und Kriterium 5; Kriterium 4 ist Wächter. „Der Job war nie grün" ist gemessen (vier
  Läufe, alle rot) und steht jetzt bei den Bekannten Lücken statt als offene Frage. Beide
  Amendments-Tabellen unter einer Überschrift. Anker `:154–156` und `:480`. Kriterium 2 nennt
  den Windows-Zweig (`668` und `# skipped 1`). `## Testing` nennt die Datei, Fall 1 erlaubt die
  Ausnahme vom Testkopf-Satz (`:12–14`) und schreibt sein Fixture neu, statt zu kopieren.

- **2026-12-08, Runde 3 eingearbeitet.** Der `lstat`-Satz ist weg: `chmod` folgt auf Linux dem
  Link, und `lstatSync` hätte den Modus des **Links** (`0777`) aufs **Ziel** geschrieben —
  gemessen. `statSync` bleibt, mit dem Satz, was bei fehlender Datei gilt (`ENOENT`; am
  Aufrufort von `resolveBinary()` gedeckt). Stufe 2 zählt `grep -c 'ensureExecutable'` ⇒ `2`
  **und** `grep -c 'ensureExecutable(resolveBinary())'` ⇒ `1`; der Import trägt keine Klammer,
  die alte Zahl war unerreichbar. Kriterium 5 filtert mit `--commit "$(git rev-parse HEAD)"`
  statt `--branch` — sonst verdeckt ein späterer grüner Lauf einen roten. Run-ID
  `47696157032` berichtigt. Die Non-Goal für `run.mjs` nennt jetzt den gemessenen Grund. Boundary:
  „(Orchestrator)" für dieses Dokument, der Testkopf-Satz wird mitgezogen, `TMPDIR`-`noexec`
  ist erwähnt. **Und:** `docs/76:134` trägt jetzt den `docs/85`-Schritt (`667`), der dort
  fehlte — ohne ihn wäre `669` eine Zahl ohne Vorgänger.

- **2026-12-08, Runde 4 eingearbeitet.** Kriterium 1 sagt jetzt, dass der Zähler auch mit `# SKIP`
  bei `2` bleibt; Kriterium 2 nennt für Windows `667` und `# skipped 2`, und Fall 2 trägt dort
  selbst `# SKIP` (Windows führt keinen Ausführungsbit). Dev-Stufe 3 schreibt **`669`** nach
  `docs/76`. Dritte Amendments-Zeile für `docs/75:282–285` („der Job ist ungelaufen" → er lief
  viermal, viermal am Start gescheitert). Dazu: Kriterium 3 prüft auch `scripts/e2e/run.mjs` und
  `build-test-extension.mjs` (die Non-Goals), Stufe 1 nennt Fall 2, Kriterium 5 pinnt mit
  `--commit` **und** `--branch main` (ein Tag-Push erzeugt sonst einen zweiten Lauf zur selben
  SHA), `docs/PROJECT-STATE.md` steht in der Boundary, Anker `:12–13`, Amendments-Spalte auf
  `667`.

- **2026-12-11, gebaut und abgenommen.** `scripts/e2e/binary-permissions.mjs` (25 Zeilen),
  Import und Aufruf in `chromium-run.mjs` (`:39`, `:484`), zwei Fälle in
  `test/chromium-e2e.test.js` (`:143`, `:169`), Testkopf-Satz nachgezogen. `npm test` 667 →
  **669**, `# fail 0`, `# skipped 0`; `npm run check` 46 Dateien; `parity --check` `7/7`; die
  Non-Goal-Dateien unberührt (`0`). **Mutantenproben:** ohne `chmod` werden beide Fälle rot,
  mit `| 0o111` nur Fall 2 (gemeldet `mode 0700` — `0700 → 0711`). Ein `0644`-Binary wird zu
  `0744` und läuft — der gemessene Fehler ist geheilt. **Abweichung von der Spec:** Anker sind
  durch den Import um vier Zeilen verrutscht (`resolveBinary()` `:127`, Aufruf `:484`);
  „ohne `chmod` wird nur Fall 1 rot" stimmt nicht — Fall 2 geht mit, isolierend ist die
  `0o111`-Mutante. **Offen: Kriterium 5**, der Lauf auf `main` nach dem Push.
  **Nicht geteilt**, obwohl vierter Block: die vier Befunde waren Zeilen, kein Zuschnitt
  (Betreiberentscheidung vom 2026-12-11).

## Nachtrag 2026-12-11: was nach der Abnahme nötig war

Kriterium 5 hat sich nicht mit dem `chmod` erfüllt. Der Lauf `48733378702` war weiterhin rot, an
einer **zweiten** Stelle — genau der Fall, den `## Bekannte Lücken` angekündigt hatte. Zwei
Änderungen folgten, **ohne eigene Spec, auf Anweisung des Betreibers** (eine Spec kam erst
danach in Frage, wenn die Ursache feststeht):

**1. `headAndTail` (`bff9a93`).** Die Abbruchmeldung zeigte die letzten zehn Zeilen. Dort steht
das Breakpad-Registerdump; der Satz mit der Ursache steht **oben** und war weg. `headAndTail(text,
20, 5)` druckt Kopf, „… n lines omitted …", Ende — an allen vier Abbruchstellen. Ein gesunder
Lauf schreibt sechs Zeilen, der Kopf ist also billig. Beweis: der nächste rote Lauf nannte die
Ursache im Klartext.

**2. `--no-sandbox` unter Linux (`35d1da5`).** Der Kopf des Logs zeigte:

```
FATAL:content/browser/zygote_host/zygote_host_impl_linux.cc:144] No usable sandbox!
If you are running on Ubuntu 23.10+ … that has disabled unprivileged user namespaces
with AppArmor … you can try using --no-sandbox.
```

Der Läufer ist `ubuntu-24.04` und sperrt unprivilegierte User-Namespaces per AppArmor; das
apt-Chromium hat dort kein Profil. Lokal fiel das nicht auf, weil das Snap-Chromium seine eigene
Umgebung mitbringt. Der Schalter kommt **nur unter Linux** dazu: das Wegwerf-Profil lädt eine
Erweiterung und sonst nichts.

**Ergebnis:** Lauf `48741652787` auf `main`: `e2e-chromium: success`, alle sieben Jobs grün,
`release: skipped` (kein Tag). `npm test` bleibt bei `669`.

**Was fehlt.** Beide Änderungen haben keine eigene Spec. Wer sie später ändert, findet die
Begründung im Code-Kommentar (`chromium-run.mjs`, `headAndTail`) und hier — nicht in einer Spec.
Das ist die dokumentierte Abweichung von `CONTRIBUTING.md`, Schritt 1, und der Betreiber hat sie
so entschieden.
