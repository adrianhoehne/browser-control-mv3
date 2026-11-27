---
description: Das Chromium-Paket und die Dokumentation — ein eigenes Zip aus chromium/ neben den portablen Zips, der Screenshot-Hinweis in README und ein Abschnitt Chromium in INSTALL.
status: proposed
---

# Paket und Doku für Chromium

Fünfter und letzter Teil von `docs/72-chromium-erweiterung.md`. Nach `docs/72` (Gerüst) und
`docs/73` (Werkzeuge) fehlt der Weg zum Betreiber: ein Zip, das sich auspacken und
laden lässt, und zwei Sätze Doku.

## Anlass

`scripts/bundle.sh` baut heute zwei portable Zips aus `extension/` plus den beiden
Bridge-Binaries. Für Chromium gibt es nichts — wer die Erweiterung ausprobieren will,
muss das Verzeichnis von Hand zusammenstellen. `README.md` und `INSTALL.md` beschreiben
nur Firefox.

## Ziel

1. **Ein eigenes Zip** `dist/browser-control-<version>-chromium.zip` aus `chromium/`.
   Die portablen Zips bleiben bei ihren sieben Einträgen.
2. **Ein Testfall** in `test/bundle/bundle.test.js`, der das neue Zip prüft.
3. **Ein Satz in `README.md`**: in Chromium deckt `browser_screenshot` den sichtbaren
   Bereich ab (englische Fassung, wie das Repo sie verlangt).
4. **Ein Abschnitt in `INSTALL.md`**: „Chromium (Chrome, Edge)" — entpackt laden,
   Entwicklermodus, Endpunkt und Token eintragen.
5. **Die Zahlen bleiben stimmig:** `npm run test:bundle` zählt 10 statt 9 Fälle;
   `CONTRIBUTING.md`, Zeile 92, wird mitgezogen.

## Der Vertrag

| Feld | Regel |
|---|---|
| Ort | `scripts/bundle.sh`, `test/bundle/bundle.test.js`, `README.md`, `INSTALL.md`, `CONTRIBUTING.md` (eine Zahl) |
| Zip-Inhalt | `chromium/` vollständig, ohne die vier SVG der Firefox-Fassung (die Chromium-Fassung bringt PNG) |
| Zip-Name | `browser-control-<version>-chromium.zip`, Version aus `chromium/manifest.json` (gleich der Firefox-Version) |
| Doku | englisch in `README.md`, deutsch in `INSTALL.md` wie die Dateien heute |

## Non-goals

- **Kein Store-Eintrag.** Edge Add-ons und Chrome Web Store sind eigene Vorgänge und
  brauchen eigene Texte (`docs/52` ist der Vorrat dafür).
- **Keine Signierung.** Entpackt laden braucht keine.
- **Keine Änderung an `chromium/**`.** Was das Zip braucht, baut `docs/72`/`docs/73`.

## Touch boundary

| Erlaubt | Nicht erlaubt |
|---|---|
| `scripts/bundle.sh`, `test/bundle/bundle.test.js`, `README.md`, `INSTALL.md`, `CONTRIBUTING.md` (Zeile 92) | `chromium/**`, `extension/**`, `bridge-rs/**` |
| `docs/74-chromium-paket.md` (Status, Review, Log) | `scripts/e2e/**`, `.github/workflows/**` (gehören zu `docs/75`) |

## Testing

| Datei | Fall | Was er beweist |
|---|---|---|
| `test/bundle/bundle.test.js` | `bundle_shouldShipAChromiumZipWithTheExtensionFiles` | das Zip existiert, enthält `manifest.json`, `background.js`, `bridge.html`, `page-agent.js`, `options.html` und die PNG-Symbole |

## Acceptance criteria

1. **Das Zip entsteht:**
   `bash scripts/bundle.sh; echo $?` ⇒ `0`, und
   `unzip -Z1 dist/browser-control-*-chromium.zip | grep -c .` ⇒ die Anzahl der Dateien
   in `chromium/`.
2. **Die portablen Zips bleiben unverändert:** `unzip -Z1 dist/*-linux-x86_64.zip | grep -c .`
   ⇒ `7`.
3. **Der Bundle-Test läuft:** `npm run test:bundle; echo $?` ⇒ `0`, mit **10** Fällen
   (vorher 9), und `grep -n 'test:bundle' CONTRIBUTING.md` zeigt die Zeile mit der Zahl 10 (der Begriff
   kommt dreimal vor; gezählt wird die Zeile mit der Fallzahl).
4. **Die Doku nennt Chromium:**
   `grep -cF 'In Chromium the screenshot covers the visible area of the tab only' README.md`
   ⇒ `1`, und `grep -c 'Chromium (Chrome, Edge)' INSTALL.md` ⇒ `1`.
5. **Nichts anderes bewegt:** `npm test` ⇒ `# fail 0`.

## Dev plan

14. **Paket und Doku.** `scripts/bundle.sh` baut zusätzlich
    `dist/browser-control-<version>-chromium.zip` aus `chromium/` (die portablen Zip
    bleiben bei ihren 7 Einträgen), ein Fall in `test/bundle/bundle.test.js`, der englische Satz
    über den sichtbaren Ausschnitt in `README.md`, ein Abschnitt „Chromium (Chrome, Edge)"
    in `INSTALL.md`.
    Proof: `bash scripts/bundle.sh; echo $?` ⇒ 0; `unzip -Z1 dist/*-chromium.zip | grep -c .`
    ⇒ Anzahl der Dateien in `chromium/`; `npm run test:bundle; echo $?` ⇒ 0, mit 10
    Fällen (vorher 9); `CONTRIBUTING.md`, Zeile 92, wird dabei von 9 auf 10 gezogen. Status,
    `docs/ROADMAP.md` und `docs/PROJECT-STATE.md` zieht der Orchestrator nach
    (`CONTRIBUTING.md`, Schritt 7).

### Ordering and dependencies

Diese Stufe läuft zuletzt: sie braucht `chromium/` aus `docs/72` und `docs/73`. Der
Doku-Satz, den Kriterium 4 pinnt, entsteht hier und nicht früher.

## Bekannte Lücken

- **Entpackt laden verlangt den Entwicklermodus.** In Chrome und Edge bleibt die
  Erweiterung nach einem Neustart, verlangt aber je nach Einstellung eine Bestätigung.
- **Das Zip ist ungetestet in einem echten Chromium**, bis `docs/75` läuft.

## Open questions

**Keine.**

## Review

| Runde | Datum | Urteil | Kernpunkte |
|---|---|---|---|
| — | 2026-11-26 | noch nicht geprüft | entstanden aus der Teilung von `docs/72` |

## Log

- **2026-11-26, angelegt.** Laden und Verteilung aus `docs/72` herausgetrennt
  (`CONTRIBUTING.md`, Schritt 4; `docs/ROADMAP.md`, Zeile 33).
