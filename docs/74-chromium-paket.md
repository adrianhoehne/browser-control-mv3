---
description: Das Chromium-Paket und die Dokumentation — ein eigenes Zip aus chromium/ neben den portablen Zips, der Screenshot-Hinweis in README und ein Abschnitt Chromium in INSTALL.
status: active
---

# Paket und Doku für Chromium

Fünfter und letzter Teil von `docs/72-chromium-erweiterung.md`. Nach `docs/72` (Gerüst),
`docs/76` (Socket) und `docs/73` (Werkzeuge), gemessen in `docs/75`, fehlt der Weg zum
Betreiber: ein Zip, das sich auspacken und laden lässt, und zwei Sätze Doku.

## Anlass

`scripts/bundle.sh` baut heute **zwei** portable Zips aus `extension/` plus den beiden
Bridge-Binaries, und `dist/` trägt keine Spur der Chromium-Fassung: `chromium/`
liegt im Repo, aber wer die Erweiterung ausprobieren will, muss den Ordner von Hand
zusammenstellen und wissen, dass es ihn gibt. `README.md` und `INSTALL.md` beschreiben nur
Firefox.

## Ziel

1. **Ein eigenes Zip** `dist/browser-control-<version>-chromium.zip`: **ein** Wrapper-Ordner
   `browser-control-<version>-chromium/` mit `chromium/` vollständig darin. Die portablen
   Zips bleiben bei ihren sieben Einträgen.
2. **Ein Testfall** in `test/bundle/bundle.test.js`, der das neue Zip gegen die Dateiliste
   unter `chromium/` prüft.
3. **Zwei Sätze in `README.md`**, direkt unter der Werkzeugtabelle: ein Kontextsatz über
   beide Fassungen und der gepinnte Satz, dass in Chromium der Screenshot nur den sichtbaren
   Bereich des Tabs zeigt.
4. **Ein Abschnitt `## Chromium (Chrome, Edge)` in `INSTALL.md`**: Zip entpacken, im
   Entwicklermodus „Load unpacked", Endpunkt und Token eintragen.
5. **Die Zahlen bleiben stimmig:** `npm run test:bundle` meldet 10 statt 9 Fälle;
   `CONTRIBUTING.md`, Zeile 92, wird mitgezogen.

## Der Vertrag

| Feld | Regel |
|---|---|
| Ort | `scripts/bundle.sh`, `test/bundle/bundle.test.js`, `README.md`, `INSTALL.md`, `CONTRIBUTING.md` (Zeile 92) |
| Zip-Name | `browser-control-<version>-chromium.zip`. `<version>` ist **dieselbe Variable** wie bei den portablen Zips (`extension/manifest.json`) — ein Lauf kann so keine zwei Versionen schreiben. `bundle.sh` bricht ab, wenn `chromium/manifest.json` eine andere Version trägt, weil der Vertrag „gleich der Firefox-Version" sonst nur behauptet wäre. |
| Zip-Aufbau | ein Wrapper-Ordner `browser-control-<version>-chromium/`, darunter `chromium/` **vollständig**. „Extract here" hinterlässt genau einen Ordner, und der ist das, was Chrome und Edge unter „Load unpacked" erwarten (ein Verzeichnis, nicht eine Datei). |
| Zip-Inhalt | `chromium/` vollständig, nichts aus `extension/`. 13 Dateien in 13 Datei-Einträgen; dazu kommen die zwei Ordner-Einträge des Wrappers (`…-chromium/` und `…-chromium/icons/`), die `zip -r` selbst schreibt. |
| Prüfung im Skript | die Datei-Einträge (ohne die `/`-Einträge) sind **die Dateiliste unter `chromium/`, auf der Platte gelesen**, sortiert verglichen; zusätzlich kein Eintrag außerhalb des Wrapper-Ordners. Keine Zahl im Skript, die neben `chromium/` veralten kann. |
| Doku-Sprache | englisch in `README.md` und `INSTALL.md` (`CONTRIBUTING.md`, `## Language`) |
| README-Satz | zeichengleich in **einer** Zeile: `In Chromium the screenshot covers the visible area of the tab only` |
| INSTALL-Überschrift | zeichengleich in einer Zeile: `## Chromium (Chrome, Edge)` — Level 2, nach dem XPI-Abschnitt und vor `## 5. Check it end to end`. Keine Neunummerierung: `INSTALL.md` verweist zwölfmal auf Abschnittsnummern. |
| Testfall | `bundle_chromiumZip_shouldContainExactlyTheExtensionFiles` — die Familie der Datei nennt ihr Subjekt zuerst (`bundle_linuxZip_…`, `bundle_windowsZip_…`) |
| Nebenwirkung im Test | der Chromium-Pfad kommt **nicht** in das Objekt, das `bundle_shouldNotCarryAToken` durchläuft: jener Fall zählt vier handgeschriebene Textdateien je Artefakt, und das Chromium-Zip hat andere. Ein dritter Eintrag dort macht ihn aus dem falschen Grund rot. |

## Non-goals

- **Kein Store-Eintrag.** Edge Add-ons und Chrome Web Store sind eigene Vorgänge und
  brauchen eigene Texte (`docs/52` ist der Vorrat dafür).
- **Keine Signierung.** Entpackt laden braucht keine.
- **Keine Änderung an `chromium/**`.** Was das Zip braucht, bauen `docs/72`/`docs/73`.
- **Die README-Einleitung bleibt bei „A Firefox extension".** Die neuen Sätze stehen unter
  der Werkzeugtabelle; die Einleitung umzuschreiben ist eine `docs/72`-Entscheidung, nicht
  diese.

## Touch boundary

| Erlaubt | Nicht erlaubt |
|---|---|
| `scripts/bundle.sh`, `test/bundle/bundle.test.js`, `README.md`, `INSTALL.md`, `CONTRIBUTING.md` (Zeile 92) | `chromium/**`, `extension/**`, `bridge-rs/**` |
| `docs/74-chromium-paket.md` (Status, Review, Log) | `scripts/e2e/**`, `.github/workflows/**` (gehören zu `docs/75`), `docs/39`, `docs/40`, `CHANGELOG.md` |

## Testing

| Datei | Fall | Was er beweist |
|---|---|---|
| `test/bundle/bundle.test.js` | `bundle_chromiumZip_shouldContainExactlyTheExtensionFiles` | das Zip hat genau einen Wrapper-Ordner, und seine Datei-Einträge sind die Dateiliste unter `chromium/`, auf der Platte gelesen: `manifest.json` (MV3, Version = `VERSION`), `background.js`, `bridge.html`, `page-agent.js`, `options.html`, die vier PNG-Symbole und der Rest — kein `extension/`-Inhalt, keine `.svg`, kein `data/` |

## Acceptance criteria

1. **Das Zip entsteht und ist vollständig:** `bash scripts/bundle.sh; echo $?` ⇒ `0`, und

   ```bash
   unzip -Z1 "dist/browser-control-$(node -p "require('./extension/manifest.json').version")-chromium.zip" \
     | grep -cvE '/$'                       # ⇒ 13 = find chromium -type f | wc -l
   ```

   dazu die Mengenprobe, die keine Zahl und keine Version nachführt (kein Unterschied,
   Exit `0`):

   ```bash
   zip_file="dist/browser-control-$(node -p "require('./extension/manifest.json').version")-chromium.zip"
   root="$(basename "$zip_file" .zip)"
   diff <(unzip -Z1 "$zip_file" | grep -vE '/$' | sed "s|^$root/||" | sort) \
        <(cd chromium && find . -type f | sed 's|^\./||' | sort)
   ```

2. **Die portablen Zips bleiben bei ihren sieben Einträgen** — je ein Archiv, mit der
   Version aus derselben Quelle gepinnt; ein Glob matcht hier nicht, `unzip` nimmt den
   ersten Treffer als Archiv und jeden weiteren als Mitgliedsmuster:

   ```bash
   unzip -Z1 "dist/browser-control-$(node -p "require('./extension/manifest.json').version")-linux-x86_64.zip"   | grep -c .   # ⇒ 7
   unzip -Z1 "dist/browser-control-$(node -p "require('./extension/manifest.json').version")-windows-x86_64.zip" | grep -c .   # ⇒ 7
   ```

3. **Der Bundle-Test läuft mit 10 Fällen und nennt den neuen:**

   ```bash
   npm run test:bundle > /tmp/bundle.log 2>&1; echo $?                                        # ⇒ 0
   grep -cE '^# tests 10$' /tmp/bundle.log                                                    # ⇒ 1
   grep -cE '^ok [0-9]+ - bundle_chromiumZip_shouldContainExactlyTheExtensionFiles' /tmp/bundle.log   # ⇒ 1
   grep -cE 'test:bundle; echo \$\? +# 0, 10 cases' CONTRIBUTING.md                            # ⇒ 1
   ```

4. **Die Doku nennt Chromium:**

   ```bash
   grep -cF 'In Chromium the screenshot covers the visible area of the tab only' README.md   # ⇒ 1
   grep -cE '^## Chromium \(Chrome, Edge\)$' INSTALL.md                                      # ⇒ 1
   grep -cF 'chrome://extensions' INSTALL.md                                                 # ⇒ 1
   grep -cF 'Load unpacked' INSTALL.md                                                       # ⇒ 1
   ```

5. **Nichts anderes bewegt:**

   ```bash
   git status --porcelain -- chromium/ extension/ bridge-rs/                                  # keine Ausgabe
   npm test > /tmp/test.log 2>&1; echo $?                                                     # ⇒ 0
   grep -cE '^# (fail 0|cancelled 0)$' /tmp/test.log                                          # ⇒ 2
   npm run check; echo $?                                                                     # ⇒ 0
   ```

## Dev plan

14. **Paket und Doku.** `scripts/bundle.sh` baut zusätzlich
    `dist/browser-control-<version>-chromium.zip`: Wrapper-Ordner, `chromium/` hineinkopieren,
    zippen, danach die Datei-Einträge gegen `find chromium -type f` prüfen und den
    Version-Gleichstand der beiden Manifeste vorher abweisen. Der Chromium-Pfad kommt
    **nicht** in das Objekt, das `bundle_shouldNotCarryAToken` durchläuft. Dazu ein Fall in
    `test/bundle/bundle.test.js` (`bundle_chromiumZip_shouldContainExactlyTheExtensionFiles`),
    die zwei README-Sätze, der Abschnitt `## Chromium (Chrome, Edge)` in `INSTALL.md` und
    `CONTRIBUTING.md`, Zeile 92, von 9 auf 10.
    Proof: die Kriterien 1 bis 5, wörtlich; zusätzlich `bash scripts/bundle.sh` mit
    gebauten Binaries (das Skript löst beide Binärpfade vor dem ersten Artefakt auf) und
    `bash`, `zip`, `unzip` für `npm run test:bundle`.

### Ordering and dependencies

Diese Stufe läuft zuletzt: sie braucht `chromium/` aus `docs/72` und `docs/73`. Der
Doku-Satz, den Kriterium 4 pinnt, entsteht hier und nicht früher. Die portablen Zips
brauchen beide Bridge-Binaries (`cargo build --release --target x86_64-unknown-linux-musl`
und `…--target x86_64-pc-windows-gnu`); das Chromium-Zip braucht keines, hängt aber am
selben Lauf.

Status, `docs/ROADMAP.md` und `docs/PROJECT-STATE.md` zieht der Orchestrator nach
(`CONTRIBUTING.md`, Schritt 7).

## Bekannte Lücken

- **Entpackt laden verlangt den Entwicklermodus.** In Chrome und Edge bleibt die
  Erweiterung nach einem Neustart, verlangt aber je nach Einstellung eine Bestätigung.
- **Das Zip wird nirgends geladen.** Der E2E baut seine Testkopie aus `chromium/`
  (`scripts/e2e/chromium-extension.mjs`, `DEFAULT_SOURCE`), kein Lauf entpackt das Zip.
  Belegt sind Manifest und Eintragsliste; das Laden aus dem entpackten Ordner bleibt ein
  Betreiber-Schritt. (`docs/75` hat daran nichts geändert — der Satz „bis `docs/75` läuft"
  aus der ersten Fassung war falsch.)
- **Ein verschobener Ordner verliert Endpunkt und Token.** `chromium/manifest.json` trägt
  kein `key`-Feld, die ID einer entpackten Erweiterung hängt also am Pfad; ein umbenannter
  oder neu entpackter Ordner ist eine andere Erweiterung mit leerem `storage.local`.
  Erwartet, nicht gemessen.
- **`docs/39` und `docs/40` sagen weiter „zwei Zips".** Ab hier hängt
  `.github/workflows/test.yml` über `dist/*.zip` **drei** an das Release. Beide Dateien
  liegen außerhalb der Randtabelle; der Orchestrator zieht sie nach.
- **`CONTRIBUTING.md` Zeile 92 ist eine Zeilennummer.** Der Grep in Kriterium 3 hängt am
  Text, nicht an der Nummer; ein Umformulieren der Zeile bricht die Spec, nicht das Skript.

## Open questions

**Keine.**

## Review

| Runde | Datum | Urteil | Kernpunkte |
|---|---|---|---|
| 1 | 2026-11-27 | 🔧 `Fix these and I'll sign off` (blockierend) | sieben Majors: Kriterium 1 zählt Ordner-Einträge mit und der Zip-Aufbau war offen (M1), Kriterium 2 ist mit dem Glob nicht nur veraltet, sondern kaputt (M2), der Vertrag sagt „deutsch in `INSTALL.md`" gegen `CONTRIBUTING.md` (M3), die Lücke „ungetestet bis `docs/75`" ist falsch (M4), `docs/39`/`docs/40` zählen weiter zwei Zips (M5), Kriterium 5 kann nicht rot werden (M6), Kriterium 3 ohne Kommando und ohne Fallnamen (M7); dazu acht kleinere |

## Log

- **2026-11-26, angelegt.** Laden und Verteilung aus `docs/72` herausgetrennt
  (`CONTRIBUTING.md`, Schritt 4; `docs/ROADMAP.md`, Zeile 33).
- **2026-11-27, Gate-Runde 1 (blockierend), alle fünfzehn Befunde übernommen.**

| Befund | Was geändert wurde |
|---|---|
| M1 Zip-Aufbau und Zählweise | Wrapper-Ordner `browser-control-<version>-chromium/`; Kriterium 1 zählt **Datei-Einträge** (`grep -cvE '/$'` ⇒ 13) und vergleicht zusätzlich die sortierte Dateiliste gegen `find chromium -type f` |
| M2 Kriterium 2 kaputt | ein Archiv statt Glob, Version aus `extension/manifest.json` gepinnt, je Platform eine Zeile ⇒ 7; „unverändert" → „bei ihren sieben Einträgen" (neue mtimes sind kein Verhalten) |
| M3 Dokusprache | Vertragszeile „englisch in `README.md` und `INSTALL.md`" (`CONTRIBUTING.md`, `## Language`); die deutsche Anführungsform im Ziel ist weg |
| M4 falsche Lücke | „Das Zip wird nirgends geladen" mit Beleg (`DEFAULT_SOURCE` in `scripts/e2e/chromium-extension.mjs`) und dem Hinweis, dass der alte Satz falsch war |
| M5 Drift in `docs/39`/`docs/40` | eigener Lückenpunkt; `.github/workflows` hängt `dist/*.zip`, also drei, und beide Specs liegen außerhalb der Randtabelle |
| M6 Kriterium 5 kann nicht rot werden | nicht-Änderung als `git status --porcelain -- chromium/ extension/ bridge-rs/` ⇒ leer, plus `npm test` mit **beiden** Zeilen (`# fail 0` und `# cancelled 0`) und `npm run check` |
| M7 Kriterium 3 ohne Kommando | `# tests 10` und der Fallname als eigene Greps; der `CONTRIBUTING.md`-Grep bleibt |
| m1 Fallname und Beweisumfang | `bundle_chromiumZip_shouldContainExactlyTheExtensionFiles`; Beweis ist die Mengengleichheit gegen die Platte, nicht sechs Namen — die alte Fassung hätte ein Zip ohne `api.js`, `protocol.js`, `bridge.js`, `options.js` und ein PNG durchgelassen |
| m2 Versionquelle | eine Quelle, `extension/manifest.json`, in Vertrag und allen Kommandos; `bundle.sh` bricht bei abweichender `chromium/manifest.json` ab, damit „gleich der Firefox-Version" prüfbar ist |
| m3 SVG-Klausel | „`chromium/` vollständig, nichts aus `extension/`" — die alte Klausel beschrieb eine Zusammenführung, die es nicht gibt (`chromium/` hat kein SVG) |
| m4 Kriterium 4 und Abschnittsnummern | `## Chromium (Chrome, Edge)` als Level-2-Geschwister vor `## 5.`; kein Neunummerieren, zwölf Querverweise bleiben; Kriterium 4 pinnt zusätzlich `chrome://extensions` und `Load unpacked` |
| m5 README-Satz ohne Ort | Ort im Ziel („direkt unter der Werkzeugtabelle"), ein Kontextsatz über beide Fassungen, die Einleitung bleibt als Non-goal ausdrücklich stehen |
| m6 ID hängt am Pfad | Lücke und INSTALL-Absatz: einmal in einen festen Ordner entpacken; erwartet, nicht gemessen |
| m7 Kollision mit `bundle_shouldNotCarryAToken` | Vertragszeile: der Chromium-Pfad kommt nicht in das Objekt, das jener Fall durchläuft |
| m8 Registry falsch | nicht hier zu ändern: `docs/README.md` sagt „zuletzt von den dreien", der Schnitt hat fünf Teile — Orchestrator |

- **2026-11-27, gebaut und abgenommen.** `scripts/bundle.sh` baut das dritte Artefakt;
  gemessen: `bash scripts/bundle.sh` ⇒ Exit 0, drei `built`-Zeilen, das Chromium-Zip mit
  **13 Datei-Einträgen** (`grep -cvE '/$'`) und zwei Ordner-Einträgen, die Mengenprobe
  gegen `find chromium -type f` ohne Unterschied; die beiden portablen Zips weiter mit
  **7** Einträgen. `npm run test:bundle` ⇒ Exit 0, `# tests 10`, `# pass 10`, darunter
  `ok 3 - bundle_chromiumZip_shouldContainExactlyTheExtensionFiles`;
  `grep -cE 'test:bundle; echo \$\? +# 0, 10 cases' CONTRIBUTING.md` ⇒ 1.
  `npm test` ⇒ **636 pass**, `# fail 0`, `# cancelled 0`; `npm run test:ci` ⇒ 14/14;
  `npm run check` ⇒ 0 (45 Dateien); `git status --porcelain -- chromium/ extension/
  bridge-rs/` ⇒ leer.
  Zwei Einzelheiten, die der Plan nicht nannte:
  (a) Der Chromium-Zip-Name liest **dieselbe** `$version` wie die portablen Zips, und
  `bundle.sh` vergleicht vorher `chromium/manifest.json` dagegen — die Vertragszeile
  „gleich der Firefox-Version" ist damit eine Prüfung, keine Behauptung.
  (b) Die Prüfung im Skript und der Testfall lesen beide die **Platte** (`find chromium
  -type f` bzw. ein Lauf über `chromium/`), damit die Zahl 13 nirgends doppelt steht.
  Nicht gebaut: das Laden des Zips in einem echten Chrome oder Edge — der E2E lädt
  `chromium/`, siehe `## Bekannte Lücken`.
