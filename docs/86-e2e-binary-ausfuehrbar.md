---
description: Der Chromium-E2E-Job ist seit dem 29.11. rot, weil ein Artefakt-Download das Ausführungsrecht verliert. Das Skript setzt es zurück, und ein Kriterium beobachtet den Job statt nur seine YAML.
status: proposed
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

Sie setzt die Ausführungsbits, ohne andere Rechte anzufassen:

```
chmodSync(file, statSync(file).mode | 0o111)
```

Aus `0775` wird `0775`, aus `0700` wird `0700`, aus `0644` wird `0755`. Auf Systemen ohne
Ausführungsbit (Windows) ist der Aufruf wirkungslos, nicht schädlich.

**`scripts/e2e/chromium-run.mjs`** ruft sie direkt nach `resolveBinary()` (`:124–140`) auf,
bevor irgendetwas das Binary startet (`:197`).

**Warum ein eigener Baustein.** Die Funktion muss prüfbar sein, ohne einen Browser zu starten,
und sie soll auch ein `E2E_BINARY` abdecken, das aus einer Zip kommt. Ein eigener Baustein macht
sie an der Stelle prüfbar, an der sie wirkt.

**Was sich nicht ändert.** Der Workflow bleibt, wie er ist. Ein `chmod`-Schritt dort wäre eine
zweite Stelle, die dasselbe tut; das Skript ist die Stelle, die auch lokal greift.

## Non-goals

- **Kein neuer Job, kein neuer Runner.** Der Fehler sitzt im Start, nicht im Aufbau.
- **Keine Änderung an `scripts/e2e/run.mjs`.** Der Windows-Lauf hat das Problem nicht.
- **Keine Änderung an der Aussage von `docs/75`s Kriterien.** Sie bleiben gültig und bekommen
  einen Satz dazu (Amendments).

## Touch boundary

| Datei | Änderung |
|---|---|
| `scripts/e2e/binary-permissions.mjs` | neu, die Funktion |
| `scripts/e2e/chromium-run.mjs` | ein Aufruf nach `resolveBinary()` |
| `test/chromium-e2e.test.js` | zwei Fälle |
| `docs/75-chromium-messung.md` | Amendments-Zeile und datierter Log-Eintrag |
| `docs/76-chromium-socket.md` | Kriterium 6 (`:134`) auf `# pass 669` |
| `docs/README.md` | Registry-Zeile |
| `docs/86-e2e-binary-ausfuehrbar.md` | dieses Dokument (Status, Review, Log) |
| `CHANGELOG.md` | eine Zeile in der obersten Sektion |

Nicht angefasst: `extension/**`, `chromium/**`, `bridge-rs/**`, `.github/workflows/**`.

## Testing

1. **Die Datei ohne Bit startet nicht, mit Bit schon.** Fixture ist ein Zwei-Zeiler
   `#!/bin/sh\nexit 0` in einem temporären Verzeichnis, **nicht** das Bridge-Binary: das würde
   nach dem `chmod` seinen Listener auf `127.0.0.1:8110` starten, und dort hält der Dienst des
   Betreibers den Port (`EADDRINUSE`). Kopie mit Modus `0o644` ⇒ `spawn` scheitert mit `EACCES`;
   nach `ensureExecutable` ⇒ Exit `0`. Auf Windows kennt `spawn` den Bit nicht: der Fall läuft
   dort mit `# SKIP`, und Kriterium 1 erlaubt das. Name:
   `chromiumE2E_shouldMakeTheBinaryExecutableBeforeSpawning`.
2. **Die Funktion lässt andere Rechte in Ruhe:** Eingabe `0o700` bleibt `0o700` (kein
   Welt-Leserecht dazu), Eingabe `0o644` wird `0o755`. Name:
   `chromiumE2E_ensureExecutable_shouldKeepAnExecutableFile`.
3. **Die Verdrahtung.** Fall 1 prüft die Funktion an einer Kopie, nicht das Skript — die
   Verdrahtung belegt Kriterium 5 (der CI-Job). Die Spec behauptet hier keinen zweiten Beweis.

## Acceptance criteria

1. **Zwei Fälle, grün** (auf Windows darf der erste `# SKIP` tragen, dann steht dort `1` und ein
   `# SKIP`-Eintrag; die Zahl wird im Log genannt):
   `npm test 2>&1 | grep -cE '^ok [0-9]+ - chromiumE2E_(shouldMakeTheBinaryExecutableBeforeSpawning|ensureExecutable_shouldKeepAnExecutableFile)( # SKIP.*)?$'`
   ⇒ `2` (Linux).
2. **Die Zahl steht:** zwei neue Fälle heben `npm test` von `667` auf **`669`**:
   `npm test 2>&1 | grep -c '^# pass 669'` ⇒ `1`, `grep -c '^# fail 0'` ⇒ `1`,
   `grep -c '^# cancelled 0'` ⇒ `1`; `npm run check` ⇒ Exit 0.
3. **Nichts anderes bewegt sich:**
   `git status --porcelain --untracked-files=all -- .github/workflows extension chromium bridge-rs scripts/parity/expected | wc -l`
   ⇒ `0`; `bash scripts/parity.sh --impl rust --check` ⇒ `7/7 wie erwartet`.
4. **Der lokale Lauf trägt weiter:** `node scripts/e2e/chromium-run.mjs` ⇒ Exit 0 mit
   `e2e: ok` auf stdout (braucht Chrome oder Chromium auf dem Rechner; ohne Browser bleibt der
   Fall beim Betreiber).
5. **Der CI-Job ist grün (Betreiber/CI).** Der Workflow läuft auch auf `pull_request`; beobachtet
   wird deshalb der Lauf **zu diesem Branch**, bevor committet wird:
   `gh run list --repo adrianhoehne/browser-control-mv3 --branch <branch> --limit 1` ⇒
   `completed success`, und `gh run view <ID> --json jobs --jq '.jobs[] | select(.name=="e2e-chromium") | .conclusion'`
   ⇒ `success`. Das ist der eigentliche Beleg — die drei Läufe davor waren rot, und kein Kriterium
   hat es bemerkt. Ohne diesen Haken ist die Spec nicht abgenommen.

## Dev plan

1. **Die Attrappe, dann der Rot-Beweis.** Zuerst `scripts/e2e/binary-permissions.mjs` als
   Attrappe (`export function ensureExecutable(file) { return file; }`) anlegen — ohne sie
   scheitert der statische Import der Testdatei, und es gibt keine Fallzeile zum Zählen. Dann
   Fall 1 schreiben und **rot** sehen (die Kopie bleibt `0644`, `spawn` wirft `EACCES`). Proof:
   `grep -cE '^not ok [0-9]+ - chromiumE2E_shouldMakeTheBinaryExecutableBeforeSpawning'` ⇒ `1`
   vorher, `^ok …` ⇒ `1` nach dem `chmod` in der Funktion.
2. **Der Aufruf.** `chromium-run.mjs` ruft die Funktion nach `resolveBinary()`.
   Proof: Kriterium 4.
3. **Doku.** `docs/75` (Amendments und Log), `docs/76` (668), `CHANGELOG`, `docs/README.md`.
4. **Abschluss.** Kriterien 1–5; der CI-Job wird nach dem Push beobachtet, Ergebnis in den Log.

## Bekannte Lücken (2026-12-08)

- **Ob der Job je grün war, ist nicht geprüft.** Die Job-YAML ist seit `1a82423` (2026-11-27)
  unverändert; ob `EACCES` die einzige Ursache des Dauer-Rot ist, entscheidet erst der Lauf aus
  Kriterium 5.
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
| `docs/75-chromium-messung.md` | Kriterium 3 (`:154–157`) | der Job ist über seinen **Text** gepinnt | derselbe Pin, plus der Satz: der Text beweist nicht, dass der Job startet — das Ausführungsrecht kommt aus `docs/86` |
| `docs/75-chromium-messung.md` | Dev plan, Stufe 13 (Job-Block) | der Job holt das Artefakt und startet das Skript | derselbe Block, mit dem Hinweis, dass das Skript das Ausführungsrecht setzt |

## Amendments to previous spec docs

| Spec | Stelle | Steht dort | Wird zu |
|---|---|---|---|
| `docs/76-chromium-socket.md` | Kriterium 6 (`:134`) | `# pass` endet bei `663` (nach `docs/81`) | `667` nach `docs/85`, `669` nach `docs/86` |

## Review

| Runde | Datum | Urteil | Grund |
|---|---|---|---|
| 1 | 2026-12-08 | `nicht bestanden` | die Fallzahl war um eins zu klein (zwei Fälle ergeben 669, nicht 668); der Rot-Beweis in Stufe 1 war nicht produzierbar (ohne Modul scheitert der Import der ganzen Testdatei); Kriterium 5 war zirkulär (der Lauf zum Commit existiert erst nach der Abnahme); Fall 1 hätte das Bridge-Binary gestartet und den Port des Dienstes belegt; `0o755` widersprach Ziel 4 (das lokale Binary ist `0775`); Windows war ungeregelt; der Mechanismus war falsch beschrieben (Artefakt-Dienst, nicht Zip-Format) |
| 2 | 2026-12-08 | im Review | Runde-1-Befunde eingearbeitet |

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
