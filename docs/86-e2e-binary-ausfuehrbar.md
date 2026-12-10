---
description: Der Chromium-E2E-Job ist seit dem 29.11. rot, weil ein Artefakt-Download das Ausführungsrecht verliert. Das Skript setzt es zurück, und ein Kriterium beobachtet den Job statt nur seine YAML.
status: proposed
---

# Der Chromium-Lauf startet seinen eigenen Rechner

## Anlass

Der Job `e2e-chromium` scheitert in der CI, seit mindestens dem 29.11., und niemand hat es
gesehen. Belege aus den Läufen des Repos:

| Lauf | `e2e-chromium` |
|---|---|
| `0.9.1` (2026-12-08) | failure |
| `0.9.0` (2026-12-06) | failure |
| `docs/77 gebaut` (2026-11-29) | failure |

Die Log-Zeile des Jobs:

```
Error: spawn …/bridge-rs/target/x86_64-unknown-linux-musl/release/browser-control-bridge EACCES
```

**Der Grund.** Der Job holt das Binary als Artefakt
(`actions/download-artifact@v4`, `name: bridge-linux`). Ein Artefakt bei GitHub Actions läuft
über ein Zip, und ein Zip trägt den Unix-Ausführungsbit nicht. Nach dem Download steht die
Datei mit `rw-r--r--` da, und `spawn` verweigert den Start.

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
   nichts.

## Der Vertrag

**Ein neuer Baustein** `scripts/e2e/binary-permissions.mjs` mit einer exportierten Funktion:

```
ensureExecutable(file) → file
```

Sie setzt `0o755` auf `file`. Auf Systemen ohne Ausführungsbit (Windows) ist der Aufruf
wirkungslos, nicht schädlich.

**`scripts/e2e/chromium-run.mjs`** ruft sie direkt nach `resolveBinary()` (`:124–140`) auf,
bevor irgendetwas das Binary startet (`:197`).

**Warum ein eigener Baustein.** Die Funktion muss prüfbar sein, ohne einen Browser zu starten.
Ein `chmodSync` mitten im CLI-Skript wäre nur über einen Quelltext-Grep zu belegen — die Form,
die `docs/82` verworfen hat.

**Was sich nicht ändert.** Der Workflow bleibt, wie er ist. Ein `chmod`-Schritt dort wäre eine
zweite Stelle, die dasselbe tut; das Skript ist die Stelle, die auch lokal greift.

## Non-goals

- **Kein neuer Job, kein neuer Runner.** Der Fehler sitzt im Start, nicht im Aufbau.
- **Keine Änderung an `scripts/e2e/run.mjs`.** Der Windows-Lauf hat das Problem nicht.
- **Keine Änderung an `docs/75`s Kriterien.** Sie bleiben gültig; diese Spec ergänzt sie
  (Amendments).

## Touch boundary

| Datei | Änderung |
|---|---|
| `scripts/e2e/binary-permissions.mjs` | neu, die Funktion |
| `scripts/e2e/chromium-run.mjs` | ein Aufruf nach `resolveBinary()` |
| `test/chromium-e2e.test.js` | ein Fall |
| `docs/75-chromium-messung.md` | Amendments-Zeile und datierter Log-Eintrag |
| `docs/76-chromium-socket.md` | Kriterium 6 (`:134`) auf `# pass 668` |
| `CHANGELOG.md` | eine Zeile in der obersten Sektion |

Nicht angefasst: `extension/**`, `chromium/**`, `bridge-rs/**`, `.github/workflows/**`.

## Testing

1. **Die Datei ohne Bit startet nicht, mit Bit schon:** eine temporäre Kopie mit Modus `0o644`
   ⇒ `spawn` scheitert mit `EACCES`; nach `ensureExecutable` ⇒ `spawn` liefert `0`. Name:
   `chromiumE2E_shouldMakeTheBinaryExecutableBeforeSpawning`.
2. **Die Funktion lässt eine ausführbare Datei in Ruhe:** Modus `0o755` bleibt `0o755`. Name:
   `chromiumE2E_ensureExecutable_shouldKeepAnExecutableFile`.
3. **Der Aufruf sitzt an der richtigen Stelle:** der Lauf ruft `ensureExecutable` vor dem ersten
   `spawn`. Geprüft über Fall 1 plus die Tatsache, dass `chromium-run.mjs` ohne den Aufruf im
   Fall 1 nicht grün werden kann (der Fall benutzt dieselbe Funktion, nicht das Skript).

## Acceptance criteria

1. **Zwei Fälle, grün:**
   `npm test 2>&1 | grep -cE '^ok [0-9]+ - chromiumE2E_(shouldMakeTheBinaryExecutableBeforeSpawning|ensureExecutable_shouldKeepAnExecutableFile)$'`
   ⇒ `2`.
2. **Die Zahl steht:** `npm test 2>&1 | grep -c '^# pass 668'` ⇒ `1`; dazu `# fail 0` und
   `# cancelled 0`; `npm run check` ⇒ Exit 0.
3. **Nichts anderes bewegt sich:**
   `git status --porcelain --untracked-files=all -- .github/workflows extension chromium bridge-rs scripts/parity/expected | wc -l`
   ⇒ `0`; `bash scripts/parity.sh --impl rust --check` ⇒ `7/7 wie erwartet`.
4. **Der lokale Lauf trägt weiter:** `node scripts/e2e/chromium-run.mjs` ⇒ Exit 0 mit
   `e2e: ok` auf stdout (braucht Chrome oder Chromium auf dem Rechner; ohne Browser bleibt der
   Fall beim Betreiber).
5. **Der CI-Job ist grün (Betreiber/CI):** im Lauf, der diesen Commit trägt, ist `e2e-chromium`
   `success`. Das ist der eigentliche Beleg — die vier Läufe davor waren rot, und kein Kriterium
   hat es bemerkt. Ohne diesen Haken ist die Spec nicht abgenommen.

## Dev plan

1. **Die Funktion.** `scripts/e2e/binary-permissions.mjs` mit `ensureExecutable`; Fall 2 zuerst
   schreiben (grün, weil trivial) und Fall 1 schreiben und **rot** sehen, solange die Funktion
   fehlt. Proof: `grep -cE '^not ok [0-9]+ - chromiumE2E_shouldMakeTheBinaryExecutableBeforeSpawning'`
   ⇒ `1` vorher, `^ok …` ⇒ `1` danach.
2. **Der Aufruf.** `chromium-run.mjs` ruft die Funktion nach `resolveBinary()`.
   Proof: Kriterium 4.
3. **Doku.** `docs/75` (Amendments und Log), `docs/76` (668), `CHANGELOG`, `docs/README.md`.
4. **Abschluss.** Kriterien 1–5; der CI-Job wird nach dem Push beobachtet, Ergebnis in den Log.

## Bekannte Lücken (2026-12-08)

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
| `docs/75-chromium-messung.md` | Kriterium 3 (`:156–160`) | der Job ist über seinen **Text** gepinnt | derselbe Pin, plus der Satz: der Text beweist nicht, dass der Job startet — das Ausführungsrecht kommt aus `docs/86` |
| `docs/75-chromium-messung.md` | Dev plan, Stufe 13 (Job-Block) | der Job holt das Artefakt und startet das Skript | derselbe Block, mit dem Hinweis, dass das Skript das Ausführungsrecht setzt |

## Review

| Runde | Datum | Urteil | Grund |
|---|---|---|---|
| 1 | 2026-12-08 | im Review | Erste Fassung, aus dem gemessenen CI-Fehler |

## Log

- **2026-12-08, angelegt.** Drei rote Läufe (`0.9.1`, `0.9.0`, `docs/77`) mit derselben
  `EACCES`-Zeile; der Firefox-Job daneben grün, weil Windows den Bit nicht kennt.
