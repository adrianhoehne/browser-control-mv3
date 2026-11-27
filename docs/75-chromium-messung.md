---
description: Der End-to-End-Ablauf gegen ein echtes Chromium — Beacon-Seite mit Knopf, MCP-Aufrufe über die Bridge, belegter Klick, Screenshot und ein eigener CI-Job.
status: proposed
---

# Messung in echtem Chromium

Vierter Teil von `docs/72-chromium-erweiterung.md`. `docs/72` baut das Gerüst, `docs/73`
die Werkzeuge — diese Spec misst, ob beides zusammen in einem echten Browser trägt.

## Anlass

Alle Tests bis hierher arbeiten mit Stubs. `docs/40` hat für Firefox einen E2E gebaut,
der einen Agenten gegen eine Beacon-Seite laufen lässt und den Klick **von der Seite**
belegen lässt (`hits: 2`). Für Chromium gibt es das nicht; `scripts/e2e/run.mjs` kennt
weder `read` noch `click`.

Dazu kommt die einzige Messung, die eine Annahme ersetzt: `captureVisibleTab` nimmt nur
den sichtbaren Ausschnitt auf. Ob das unter `--headless=new` überhaupt ein Bild ergibt,
weiß niemand — der E2E beantwortet es.

## Ziel

1. **Ein zweiter Lauf**, der dieselbe Beacon-Seite bedient: `browser_open_tab`,
   `browser_read`, `browser_click` auf `#again`, danach meldet `/state` `hits: 2`.
2. **Ein Screenshot im Lauf:** die Antwort trägt `bytes` > 0 — der zugestandene
   Unterschied bekommt einen Live-Beleg.
3. **Ein eigener CI-Job** `e2e-chromium` mit Runner, `needs: unit`, Artefakt-Hop und
   `E2E_BINARY`, gepinnt durch einen Fall in `test/ci/workflow.test.js`.
4. **Kein Browser im Unit-Lauf:** `test/chromium-e2e.test.js` prüft nur die Naht-Dateien.
5. **Die bestehenden Läufe bleiben unberührt:** `run.mjs` und
   `build-test-extension.mjs` ändern sich nicht.

## Der Vertrag

| Feld | Regel |
|---|---|
| Ort | `scripts/e2e/chromium-run.mjs`, `scripts/e2e/chromium-extension.mjs`, `scripts/e2e/beacon.mjs` (additiver Knopf `#again`), `test/chromium-e2e.test.js`, `test/ci/workflow.test.js`, `.github/workflows/test.yml` |
| Ports | 18810/18811 für die Bridge, 18990 für den Beacon — **nie gleichzeitig** mit `run.mjs` |
| Arbeitsverzeichnis | unter `$HOME`, nicht `/tmp` (snap-Chromium sieht `/tmp` nicht, gemessen); `E2E_CHROMIUM_WORK` überschreibt |
| Browser | `E2E_CHROMIUM`, sonst `chromium`, `chromium-browser`, `google-chrome`, `microsoft-edge` |
| Flags | `--disable-features=DisableLoadExtensionCommandLineSwitch --load-extension=<dir> --user-data-dir=<work> --no-first-run --headless=new` |
| Aufräumen | nach PID, nie nach Muster |

## Non-goals

- **Kein Edge-Lauf.** Edge ist nicht installiert; der Lauf probiert es, wenn vorhanden.
- **Kein Windows-Job.** Der Firefox-E2E läuft auf `windows-latest`; Chromium bleibt Linux.
- **Keine Änderung an `run.mjs`.**

## Touch boundary

| Erlaubt | Nicht erlaubt |
|---|---|
| `scripts/e2e/chromium-run.mjs`, `scripts/e2e/chromium-extension.mjs` (neu), `scripts/e2e/beacon.mjs` (additiv) | `scripts/e2e/run.mjs`, `scripts/e2e/build-test-extension.mjs` |
| `test/chromium-e2e.test.js` (neu), `test/ci/workflow.test.js`, `.github/workflows/test.yml` | `chromium/**`, `bridge-rs/**`, `extension/**` |

## Testing

| Datei | Fall | Was er beweist |
|---|---|---|
| `test/chromium-e2e.test.js` | `chromiumE2E_shouldRunBrowserFree` | der Test startet keinen Browser; er prüft die Naht-Dateien (Anker, Pfade) |
| `test/ci/workflow.test.js` | `workflow_chromiumE2eJob_shouldRunOnLinuxWithTheLinuxBinary` | der Job hat Runner, `needs: unit`, Artefakt-Hop, `E2E_BINARY` |
| `scripts/e2e/chromium-run.mjs` | voller Lauf | `extension connected`, `browser_read` liefert `beacon`, `browser_click` ⇒ `clicked: true`, `/state` ⇒ `hits: 2`, Screenshot ⇒ `bytes` > 0 |

## Acceptance criteria

1. **Der Naht-Test läuft browserfrei:** `npm test 2>&1 | grep -cE '^ok [0-9]+ - chromiumE2E_shouldRunBrowserFree'` ⇒ `1`.
2. **Der CI-Job ist gepinnt:** `npm run test:ci 2>&1 | grep -cE '^ok [0-9]+ - workflow_chromiumE2eJob_shouldRunOnLinuxWithTheLinuxBinary'` ⇒ `1`.
3. **Der Lauf trägt:** `node scripts/e2e/chromium-run.mjs` ⇒ `e2e: ok`, `e2e: hits=2`.
4. **Der Screenshot kommt zurück:** der Lauf meldet `bytes` > 0 für `browser_screenshot`.
5. **Die alten Läufe bleiben** (gegen Arbeitsbaum und Basis, wie `docs/72`, Kriterium 4):
   `git status --porcelain -- scripts/e2e/run.mjs scripts/e2e/build-test-extension.mjs`
   ⇒ keine Ausgabe, und
   `git log --oneline 2f53ba7..HEAD -- scripts/e2e/run.mjs scripts/e2e/build-test-extension.mjs`
   ⇒ keine Ausgabe.

## Dev plan

13. **Der E2E gegen Chromium und sein CI-Job.** Neu `scripts/e2e/chromium-run.mjs` und
    `scripts/e2e/chromium-extension.mjs` (dieselben drei Anker wie
    `build-test-extension.mjs`, `grep -Fc` ⇒ 1 je Datei), additiv ein Knopf `#again` in
    `scripts/e2e/beacon.mjs`, `test/chromium-e2e.test.js`, ein Job `e2e-chromium` in
    `.github/workflows/test.yml`; `run.mjs` und `build-test-extension.mjs` bleiben
    unverändert. Ablauf wie `docs/40`: Binary, Token, Testkopie, Bridge auf 18810/18811,
    Beacon 18990, Browser starten, auf `extension connected` warten, über MCP
    `browser_open_tab` auf `/page` (Treffer 1), `browser_read` (`text` enthält `beacon`),
    `browser_click` auf `#again` (`clicked: true`), warten bis `/state` `hits: 2` meldet,
   dazu `browser_screenshot` (Bild kommt zurück) —
    der Klick ist von der Seite belegt, nicht nur von der Antwort. Browser:
    `E2E_CHROMIUM`, sonst `chromium`, `chromium-browser`, `google-chrome`,
    `microsoft-edge`. **Arbeitsverzeichnis unter `$HOME`, nicht unter `/tmp`:** ein
    snap-Chromium sieht `/tmp` nicht und meldet „Manifest-Datei fehlt" (am 2026-11-26
    gemessen); `E2E_CHROMIUM_WORK` darf es überschreiben. Flags
    `--user-data-dir=<work> --no-first-run
    --disable-features=DisableLoadExtensionCommandLineSwitch
    --disable-extensions-except=<dir> --load-extension=<dir> --headless=new`; Aufräumen
    nach PID, nie nach Muster.
    Proof: `node scripts/e2e/chromium-run.mjs --self-check` ⇒ `seams ok: endpoint=1
    token=1 state=1` (kein Port, kein Browser); voller Lauf ⇒ `e2e: ok`, `e2e: hits=2`.

### What could go wrong

- **`--load-extension` bekommt den Schalter.** Am 2026-11-26 an Chromium 157 geprüft: mit
  `--disable-features=DisableLoadExtensionCommandLineSwitch` bootet der Worker; ein
  headless-Lauf ohne ihn trug an diesem Tag ebenso. Der Schalter bleibt trotzdem in den
  Flags. Fällt er künftig, bleibt `Extensions.loadUnpacked` über das DevTools-Protokoll.
- **snap-Chromium und `/tmp`:** aus `/tmp` geladen meldet es „Manifest-Datei fehlt"
  (gemessen); `$HOME` funktioniert. Deshalb das Arbeitsverzeichnis-Regel oben.
- **`captureVisibleTab` unter `--headless=new`** ist die eine ungemessene Zahl; wenn sie
  kippt, wird der Screenshot aus dem Lauf genommen und als Betreiber-Messung geführt.
- **Zwei E2E-Läufe teilen sich Ports:** nie gleichzeitig starten.

### Ordering and dependencies

Setzt `docs/72` (Gerüst, Seam-Anker) und `docs/73` (alle dreizehn Methoden) voraus. Der
Job kommt zuletzt, weil er einen grünen Lauf braucht.

## Bekannte Lücken

- **Edge ist ungemessen.** Der Lauf versucht es, wenn ein Edge-Binary da ist; auf dieser
  Maschine gibt es keins.
- **Ein Windows-Lauf fehlt.** Der Firefox-E2E deckt Windows ab, Chromium nicht.

## Open questions

**Keine.**

## Review

| Runde | Datum | Urteil | Kernpunkte |
|---|---|---|---|
| — | 2026-11-26 | noch nicht geprüft | entstanden aus der Teilung von `docs/72` |

## Log

- **2026-11-26, angelegt.** Die Messung aus `docs/72` herausgetrennt (`CONTRIBUTING.md`,
  Schritt 4; `docs/ROADMAP.md`, Zeile 33).
