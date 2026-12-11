---
description: Der End-to-End-Ablauf gegen ein echtes Chromium — vier Seam-Anker in der Testkopie, Beacon-Seite mit Knopf, MCP-Aufrufe über die Bridge, belegter Klick, Screenshot und ein eigener CI-Job.
status: active
---

# Messung in echtem Chromium

Vierter Teil von `docs/72-chromium-erweiterung.md`. `docs/72` baut das Gerüst, `docs/76`
den Socket, `docs/73` die dreizehn Werkzeuge — diese Spec misst, ob das zusammen in
einem echten Browser trägt.

## Anlass

`docs/40` hat für Firefox einen E2E gebaut, der einen Agenten gegen eine Beacon-Seite
laufen lässt; belegt ist dort **ein** Treffer, der beim Laden von `/page` entsteht.
Einen zweiten gibt es nirgends: `scripts/e2e/run.mjs` kennt weder `read` noch `click`,
und `scripts/e2e/beacon.mjs` hat keinen Knopf, der noch einmal anklopft. Für Chromium
gibt es überhaupt keinen Lauf.

Dazu kommt die einzige Messung, die eine Annahme ersetzt: `captureVisibleTab` nimmt nur
den sichtbaren Ausschnitt auf. Ob das unter `--headless=new` überhaupt ein Bild ergibt,
weiß niemand — der E2E beantwortet es.

**Der vierte Seam: der Screenshot-Schalter.** `browser_screenshot` verweigert mit
`screenshot_not_allowed`, solange `allowScreenshot` nicht `true` ist
(`chromium/bridge.js`, `screenshotAllowed`), und das setzt allein die Optionsseite
(`chromium/options.js`) — ein headless-Lauf kann sie nicht bedienen, ein frisches Profil
hat leeren `storage.local`. Ohne einen vierten Seam in der **Testkopie** antwortet der
Lauf also `screenshot_not_allowed`, und Ziel 2 wäre unerreichbar. Das ausgelieferte
`chromium/**` bleibt zu; offen ist nur die Kopie.

## Ziel

1. **Ein Lauf**, der dieselbe Beacon-Seite bedient: `browser_open_tab`, `browser_read`,
   `browser_click` auf `#again`, danach meldet `/state` `hits: 2` — Treffer 1 aus dem
   Laden, Treffer 2 aus dem Klick.
2. **Ein Screenshot im Lauf:** die Antwort trägt `bytes` > 0 — der zugestandene
   Unterschied bekommt einen Live-Beleg.
3. **Eine Testkopie mit vier Seams**, die der Lauf herstellt, ohne die Seams in
   `chromium/**` zu ändern oder `scripts/e2e/build-test-extension.mjs` anzufassen.
4. **Ein eigener CI-Job** `e2e-chromium` mit Runner, `needs: unit`, Artefakt-Hop und
   `E2E_BINARY`, gepinnt durch einen Fall in `test/ci/workflow.test.js`.
5. **Kein Browser im Unit-Lauf:** `test/chromium-e2e.test.js` prüft nur die Naht-Dateien.
6. **Die bestehenden Läufe bleiben unberührt:** `run.mjs` und
   `build-test-extension.mjs` ändern sich nicht.

## Der Vertrag

| Feld | Regel |
|---|---|
| Ort | `scripts/e2e/chromium-run.mjs`, `scripts/e2e/chromium-extension.mjs` (neu), `scripts/e2e/beacon.mjs` (additiv), `test/chromium-e2e.test.js` (neu), `test/ci/workflow.test.js`, `.github/workflows/test.yml`, `chromium/bridge.js` (die eine Stelle aus `## Der Befund aus dem Lauf`) |
| Ports | 18810/18811 für die Bridge, 18990 für den Beacon — dieselben wie `run.mjs`; ein belegter Port ist ein sofortiger Abbruch, kein Warten (siehe `## What could go wrong`) |
| Arbeitsverzeichnis | unter `$HOME`, nicht `/tmp` (snap-Chromium sieht `/tmp` nicht, gemessen); `E2E_CHROMIUM_WORK` überschreibt. Darin: `ext/` (die Testkopie), `profile/` (`--user-data-dir`), `token`, `bridge.log`, `beacon.log`, `chromium.log` |
| Browser | `E2E_CHROMIUM`, sonst der erste Treffer aus `chromium`, `chromium-browser`, `google-chrome`, `microsoft-edge` |
| Flags | `--disable-features=DisableLoadExtensionCommandLineSwitch --disable-extensions-except=<dir> --load-extension=<dir> --user-data-dir=<work>/profile --disable-gpu --no-first-run --no-default-browser-check --headless=new` — `--disable-gpu` steht seit der ersten Messung dabei (siehe `## Der Befund aus dem Lauf`) |
| Naht | vier Seams in der Kopie, je Anker `grep -Fc` ⇒ 1 in **seiner** Datei — die Paare stehen in `## Die vier Seams` |
| Beacon-Seite | das Laden von `/page` feuert `fetch("/ping")` (bleibt), der Knopf `#again` feuert es erneut; `/state` zählt beide |
| Aufräumen | nach PID **als Prozessgruppe** (`detached: true`, `kill -PID`), nie nach Muster; die Prozesse enden im `finally`, das Arbeitsverzeichnis fällt mit weg — außer bei `--keep` (nichts endet) oder `E2E_CHROMIUM_WORK` (Prozesse enden, die Dateien bleiben) |
| Fristen | Bridge 20 s, `extension connected` 90 s, `/state` 30 s, ein MCP-Aufruf 30 s — dieselben Größen wie `run.mjs`, das den 4-s-Messwert aus `docs/40` nimmt |
| Umgebung | `E2E_BINARY` (Binary, sonst der musl-Release-Pfad), `E2E_TOKEN_FILE` (Token, sonst `<work>/token`), `E2E_CHROMIUM`, `E2E_CHROMIUM_WORK`, `E2E_BEACON_MODE` |

### Die vier Seams

| Seam | Datei | Anker (vorher) | nachher |
|---|---|---|---|
| `endpoint` | `chromium/bridge.js` | `const DEFAULT_ENDPOINT = "ws://127.0.0.1:8110";` | `… = "ws://127.0.0.1:18810";` |
| `token` | `chromium/bridge.js` | `      token: asText(stored[TOKEN_KEY]),` | `… \|\| "<token>",` |
| `state` | `chromium/bridge.js` **und** `chromium/background.js` | `const DEFAULT_BRIDGE_ENABLED = false;` | `… = true;` |
| `screenshot` | `chromium/bridge.js` | `      return stored?.[ALLOW_SCREENSHOT] === true;` | `      return true;` |

`chromium/options.js` trägt denselben Endpunkt-Anker ein zweites Mal — deshalb zählt
jede Prüfung **je Datei**, nie über den Ordner (`docs/40`, Schritt 3; `docs/76`,
Seam-Anker). `state` hat zwei Seiten, weil `docs/44` den Schalter in beiden Dateien
festlegt: eine Kopie, in der nur eine Zeile gepatcht ist, lädt fehlerfrei und bleibt aus.

## Der Befund aus dem Lauf

Der erste echte Lauf hat zwei Dinge gefunden, die aus Stubs nicht sichtbar waren.
Beides ist eingebaut; es steht hier, weil es die Spec nachträglich bindet.

### Die Antwort-Port-Falle (`docs/73`)

Chromium lehnt `tabs.sendMessage` mit `The message port closed before a response was
received` ab, sobald der empfangende Frame über `runtime.sendMessage` antwortet statt
über `sendResponse` — und genau das ist dieses Protokoll. Der Port aus `docs/73` las
diese Ablehnung als „kein Frame hat geantwortet" (`collection.markSilent()`), also war
ein `read` in Chromium immer `not_readable`: die Antwort war unterwegs, der Sammler
hatte schon geschlossen. Firefox kennt diese Ablehnung nicht, deshalb fiel es in
`docs/73` nicht auf.

Die Korrektur steht in `chromium/bridge.js`, `askPageAgent`, an **einer** Stelle: nach
einer Injektion, die Frames gezählt hat, ist eine abgelehnte Zustellung kein Schweigen
mehr, sondern ein Artefakt des Antwortkanals — die Frist des Sammlers entscheidet dann.
Keine Zeichenkette wird gelesen, die Zählung der Injektion entscheidet. Ohne diese
Zeilen bleibt Kriterium 5 rot, und zwar mit einer Antwort, die über die Seite nichts
sagt.

**Der Preis**, und er ist bewusst: eine Seite, die zwischen Injektion und Zustellung
navigiert, bekommt ihre Antwort jetzt nach der Frist des Sammlers (`5 000 ms`) statt
sofort — dafür ist kein Lesen eines Ablehnungstextes nötig, und die Regel des Ports
(„never the rejection text", `docs/73`) bleibt heil.

### `--disable-gpu` für den Screenshot

Mit den Flags aus `docs/72` antwortete `captureVisibleTab` unter `--headless=new` auf
dieser Maschine mit `screenshot_failed: image readback failed` (snap-Chromium 157,
gemessen 2026-11-27). Mit `--disable-gpu` kommt ein PNG zurück: **780 × 493, 3 899
Bytes**. Der Schalter gehört deshalb in die Flags des Laufs, nicht in die Doku als
Fußnote — ohne ihn ist Kriterium 6 nicht messbar.

## Non-goals

- **Kein Edge-Beleg.** Edge steht in der Kandidatenliste, weil der Lauf ihn nimmt, wenn
  ein Binary da ist; gemessen wird er hier nicht (auf dieser Maschine gibt es keins).
- **Kein Windows-Job.** Der Firefox-E2E läuft auf `windows-latest`; Chromium bleibt Linux.
- **Keine Änderung an `run.mjs` oder `build-test-extension.mjs`.** Beide werden gelesen,
  nicht angefasst.
- **Kein Fensterwechsel, kein `windows.update`** — der Screenshot nimmt, was sichtbar ist.

## Touch boundary

| Erlaubt | Nicht erlaubt |
|---|---|
| `scripts/e2e/chromium-run.mjs`, `scripts/e2e/chromium-extension.mjs` (neu), `scripts/e2e/beacon.mjs` (additiv: der Knopf `#again`) | `scripts/e2e/run.mjs`, `scripts/e2e/build-test-extension.mjs` |
| `test/chromium-e2e.test.js` (neu), `test/ci/workflow.test.js` (additiv), `.github/workflows/test.yml` (ein Job) | `bridge-rs/**`, `extension/**`, `test/ci/e2e.test.js`, `test/extension.test.js` |
| `docs/40-ci-ablauf.md` — die siebte Job-Zeile und „sechs Jobs“ → „sieben Jobs“ (`## Amendments to previous spec docs`) | jede andere Aussage in `docs/40` |
| `chromium/bridge.js` — **nur** die eine Stelle in `askPageAgent`, die eine abgelehnte Zustellung als Schweigen liest (`## Der Befund aus dem Lauf`) | alles andere in `chromium/**`: Manifest, `api.js`, `protocol.js`, `background.js`, `options.*`, `bridge.html`, `page-agent.js` |

`scripts/e2e/chromium-extension.mjs` darf `build-test-extension.mjs` **lesen und
importieren**, aber nicht ändern. Es führt einen vierten Seam, den die Firefox-Fassung
nicht kennt, und es hält seine Anker selbst: eine zweite Ankerliste ist genau dann
gerechtfertigt, wenn sie etwas kann, was die erste nicht kann — hier der vierte Seam.

## Testing

| Datei | Fall | Was er beweist |
|---|---|---|
| `test/chromium-e2e.test.js` | `chromiumE2E_shouldRunBrowserFree` | der Fall startet **keinen** Browser: `node scripts/e2e/chromium-run.mjs --self-check --source chromium` endet 0 mit `seams ok: endpoint=1 token=1 state=1 screenshot=1`, und zwar bevor Binary oder Browser aufgelöst werden (keine `e2e: binary`/`e2e: chromium`-Zeile); die vier Anker stehen je einmal in `chromium-extension.mjs`; die Flags des Laufs enthalten `--load-extension`, `--disable-extensions-except`, `--user-data-dir`, `--headless=new` und `--disable-gpu` |
| `test/chromium-e2e.test.js` | `chromiumE2E_beaconPage_shouldKeepTheLoadTimeFetchAndArmTheAgainButton` | die Beacon-Seite trägt weiter `fetch("/ping")` beim Laden und zusätzlich einen Knopf `#again`, dessen Handler `/ping` erneut feuert; zwei Anfragen an `createBeacon` ergeben `hits: 2` |
| `test/ci/workflow.test.js` | `workflow_chromiumE2eJob_shouldRunOnLinuxWithTheLinuxBinary` | der Job hat Runner `ubuntu-latest`, `needs: unit`, den Artefakt-Hop `bridge-linux` in `bridge-rs/target/x86_64-unknown-linux-musl/release/`, die Zeile `- run: node scripts/e2e/chromium-run.mjs` und `E2E_BINARY` auf genau diesem Pfad |
| `scripts/e2e/chromium-run.mjs` | voller Lauf | `extension connected`; `browser_read` liefert `beacon`; `browser_click` nennt das Ziel (`clicked: "button#again"` — das Feld ist die Beschreibung, kein Wahrheitswert, `docs/56`); `/state` ⇒ `hits: 2`; `browser_screenshot` ⇒ `bytes` > 0 |

Der Naht-Fall ist **kein** Ruf an die schon grüne Firefox-Prüfung: `--self-check`
zählt hier die vier Anker im Chromium-Ordner, und ein Fall ohne `chromium-run.mjs`
wäre nicht schreibbar.

## Acceptance criteria

1. **Der Naht-Test läuft browserfrei:**
   `npm test > /tmp/bc-test.log 2>&1; echo $?` ⇒ `0`; danach
   `grep -cE '^ok [0-9]+ - chromiumE2E_shouldRunBrowserFree' /tmp/bc-test.log` ⇒ `1`.
2. **Der Beacon-Fall ist grün:**
   `grep -cE '^ok [0-9]+ - chromiumE2E_beaconPage_shouldKeepTheLoadTimeFetchAndArmTheAgainButton' /tmp/bc-test.log` ⇒ `1`.
3. **Der CI-Job ist gepinnt:**
   `npm run test:ci > /tmp/bc-ci.log 2>&1; echo $?` ⇒ `0`; danach
   `grep -cE '^ok [0-9]+ - workflow_chromiumE2eJob_shouldRunOnLinuxWithTheLinuxBinary' /tmp/bc-ci.log` ⇒ `1`.
4. **Die Naht zählt je Datei:**
   `node scripts/e2e/chromium-run.mjs --self-check --source chromium` ⇒
   `seams ok: endpoint=1 token=1 state=1 screenshot=1`, und je Anker
   `grep -Fc '<anker>' scripts/e2e/chromium-extension.mjs` ⇒ `1` (vier Anker).
5. **Der Lauf trägt:** `node scripts/e2e/chromium-run.mjs` ⇒ Exit 0 und die Zeilen
   `e2e: ok`, `e2e: hits=2` und `e2e: browser_click clicked=button#again` auf stdout.
6. **Der Screenshot kommt zurück:** derselbe Lauf meldet `e2e: screenshot bytes=<n>` mit
   `n` > 0.
7. **Die alten Läufe bleiben** (gegen Arbeitsbaum und Basis, wie `docs/72`,
   Kriterium 4):
   `git status --porcelain -- scripts/e2e/run.mjs scripts/e2e/build-test-extension.mjs`
   ⇒ keine Ausgabe, und
   `git log --oneline 2f53ba7..HEAD -- scripts/e2e/run.mjs scripts/e2e/build-test-extension.mjs`
   ⇒ keine Ausgabe.
8. **`docs/40` bleibt grün** (Kriterien 4 und 6 der Spec, maschinell geprüft):
   `grep -c 'scripts/e2e/run.mjs' .github/workflows/test.yml` ⇒ `1`,
   `grep -c 'runs-on: windows-latest' .github/workflows/test.yml` ⇒ `1`, und
   `npm run test:ci` ⇒ `# fail 0` mit `workflow_e2eJob_shouldRunOnWindowsAndUseTheScript`
   unter den grünen Fällen.
9. **Die Zählungen stehen:** `npm test` ⇒ `# fail 0`, `# cancelled 0`, `# pass 636`;
   `npm run test:ci` ⇒ `# fail 0`, `# pass 14`.

## Dev plan

13. **Der E2E gegen Chromium und sein CI-Job.** Neu `scripts/e2e/chromium-extension.mjs`
    (die vier Seams aus `## Die vier Seams`, `checkChromiumSeams`, `buildChromiumExtension`,
    `--self-check` ohne Browser und ohne Port) und `scripts/e2e/chromium-run.mjs`
    (Binary, Token, Testkopie, Bridge auf 18810/18811, Beacon 18990, Browser, MCP).
    Additiv in `scripts/e2e/beacon.mjs`: der Knopf `#again` neben dem bestehenden
    `fetch("/ping")` beim Laden. Neu `test/chromium-e2e.test.js` mit den zwei Fällen aus
    `## Testing`. In `.github/workflows/test.yml` ein Job `e2e-chromium`:
    `ubuntu-latest`, `needs: unit`, `actions/checkout@v4`, `actions/setup-node@v4` mit
    `node-version: 22`, `actions/download-artifact@v4` mit `name: bridge-linux` und
    `path: bridge-rs/target/x86_64-unknown-linux-musl/release/`, dazu
    `- run: node scripts/e2e/chromium-run.mjs` mit
    `E2E_BINARY: bridge-rs/target/x86_64-unknown-linux-musl/release/browser-control-bridge`,
    und `timeout-minutes: 20`. Chromium kommt vom Läufer: das Image `ubuntu-24.04` führt
    Google Chrome und Chromium in seiner Software-Liste
    (`actions/runner-images`, `Ubuntu2404-Readme.md`: „Google Chrome 158.0.8127.36“,
    „Chromium 158.0.8127.0“), und die Kandidatenliste findet sie; `E2E_CHROMIUM` bleibt
    als Pin frei. In `test/ci/workflow.test.js` der Fall
    `workflow_chromiumE2eJob_shouldRunOnLinuxWithTheLinuxBinary`. Dazu in `docs/40` die
    siebte Zeile der Job-Tabelle und „sechs Jobs" → „sieben Jobs"
    (`## Amendments to previous spec docs`).

    Ablauf im Lauf, in dieser Reihenfolge: Binary und Token, Testkopie mit vier Seams,
    Bridge starten und auf `127.0.0.1:18810` und `for POST /mcp` warten, Beacon starten
    und `/state` abfragen, Browser starten und auf `extension connected` warten, dann
    über MCP: `browser_open_tab` auf `http://127.0.0.1:18990/page` (Treffer 1),
    `browser_read` (`text` enthält `beacon`), `browser_click` mit
    `selector: "#again"` (`clicked` nennt das Ziel: `button#again`), warten bis `/state`
    `hits: 2` meldet, `browser_screenshot` (`bytes` > 0 — gemessen: 3 899 Bytes,
    780 × 493, `format: "png"`). **Der Klick ist von der Seite belegt, nicht nur von
    der Antwort.**

    Beweis: `node scripts/e2e/chromium-run.mjs --self-check --source chromium` ⇒
    `seams ok: endpoint=1 token=1 state=1 screenshot=1` (kein Port, kein Browser);
    voller Lauf ⇒ Exit 0, `e2e: ok`, `e2e: hits=2`, `e2e: screenshot bytes=<n>`;
    `npm test` ⇒ `# fail 0`, `# pass 636` mit `chromiumE2E_shouldRunBrowserFree` und
    `chromiumE2E_beaconPage_shouldKeepTheLoadTimeFetchAndArmTheAgainButton`;
    `npm run test:ci` ⇒ `# fail 0`, `# pass 14` mit
    `workflow_chromiumE2eJob_shouldRunOnLinuxWithTheLinuxBinary`.

### What could go wrong

- **Der vierte Seam ist Pflicht, nicht Kür.** Ohne ihn verweigert `browser_screenshot`
  mit `screenshot_not_allowed` (oben, `## Anlass`), und Kriterium 6 bleibt rot. Die
  Optionsseite ist kein Ersatz: sie ist eine Seite, kein Kommandozeilen-Schalter.
- **`--load-extension` braucht den Schalter.** Am 2026-11-26 an Chromium 157 geprüft: mit
  `--disable-features=DisableLoadExtensionCommandLineSwitch` bootet der Worker; ein
  headless-Lauf ohne ihn lief an diesem Tag ebenso. Der Schalter bleibt trotzdem in den
  Flags. Fällt er künftig, bleibt `Extensions.loadUnpacked` über das DevTools-Protokoll.
- **snap-Chromium und `/tmp`:** aus `/tmp` geladen meldet es „Manifest-Datei fehlt"
  (gemessen); `$HOME` funktioniert. Deshalb liegt auch die **Testkopie** unter dem
  Arbeitsverzeichnis in `$HOME` — der snap-Fehler hängt an `--load-extension`, nicht am
  Profil.
- **`captureVisibleTab` unter `--headless=new`** war die eine ungemessene Zahl — sie ist
  gemessen: ohne `--disable-gpu` antwortet die Aufnahme `image readback failed`, mit ihm
  kommt ein PNG zurück (siehe `## Der Befund aus dem Lauf`). Kippt es auf einem anderen
  Rechner, bleibt Kriterium 6 **rot** und die Frage geht an den Betreiber
  (`CONTRIBUTING.md`, Schritt 2); der Lauf nimmt den Screenshot nicht selbst heraus —
  ein Kriterium, das der Umsetzer bei Rot streicht, ist keins.
- **Der Antwortkanal von `tabs.sendMessage`** ist Chromium-eigen: der Befund oben ist
  eingebaut, aber er steht in `chromium/bridge.js` und damit in `docs/73`s Revier. Wer
  dort die Zustellung anfasst, muss wissen, warum die Bedingung an der Zählung der
  Injektion hängt und nicht an der Ablehnung.
- **Zwei E2E-Läufe teilen sich Ports.** In einem Workflow-Lauf ist das folgenlos, weil
  `e2e` auf `windows-latest` und `e2e-chromium` auf `ubuntu-latest` liegen — verschiedene
  Maschinen. Lokal gilt: nicht gleichzeitig starten. Der Lauf **bricht sofort ab**, wenn
  ein Port schon belegt ist, statt die Frist zu verbrauchen.
- **Ein hängender Kopf.** `timeout-minutes: 20` im Job: ein wedged headless browser ist
  sonst 6 h GitHub-Zeit.

### Ordering and dependencies

Setzt `docs/72` (Gerüst, Manifest), `docs/76` (Service Worker, gepinnter Brücken-Tab,
Seam-Anker) und `docs/73` (alle dreizehn Methoden) voraus. Ohne `docs/76` gäbe es weder
den Tab, der den Socket trägt, noch die drei Anker, die der vierte Seam ergänzt. Der Job
kommt zuletzt, weil er einen grünen Lauf braucht.

## Amendments to previous spec docs

`docs/40` (`active`) führte in `## Die Jobs` eine Tabelle mit sechs Zeilen und den Satz
„Deshalb: eine Datei, sechs Jobs“. Dieser Lauf macht daraus sieben. **Beides ist in
Stufe 13 in `docs/40` selbst nachgezogen** (siebte Zeile `e2e-chromium`, „sechs“ →
„sieben“, mit `seit docs/75` markiert); der Abschnitt hier bleibt als Nachweis der
Änderung stehen, weil `docs/40` sie sonst unbemerkt trüge. Die Kriterien 4 und 6 von
`docs/40` bleiben grün (Kriterium 8 oben): der neue Job enthält die Zeichenfolge
`scripts/e2e/run.mjs` nicht und liegt nicht auf `windows-latest`.

## Additional dependencies

Kein Paket, keine neue Version in `package.json` oder `bridge-rs/Cargo.toml`. Neu ist ein
**Browser-Binary** auf dem Testpfad — wie `web-ext` in `docs/40`, nur ohne npm:

| Was | Woher | Gilt für |
|---|---|---|
| Chromium 157 (snap) | diese Maschine, gemessen 2026-11-26 | der lokale Lauf |
| Google Chrome 158.0.8127.36, Chromium 158.0.8127.0 | Läufer-Image `ubuntu-24.04` (`actions/runner-images`) | der CI-Job |

## Bekannte Lücken

- **Edge ist ungemessen.** Der Lauf nimmt ein Edge-Binary, wenn eins da ist; auf dieser
  Maschine gibt es keins.
- **Ein Windows-Lauf fehlt.** Der Firefox-E2E deckt Windows ab, Chromium nicht.
- **Der CI-Job `e2e-chromium` ist ungelaufen.** Der lokale Lauf ist grün (Chromium 157,
  snap, 2026-11-27); der erste `ubuntu-latest`-Lauf ist die Messung, die noch fehlt —
  inklusive der Frage, ob `ubuntu-24.04` Chromium so mitbringt, wie die Software-Liste
  sagt.
- **Der Befund am Antwortkanal liegt außerhalb dieser Spec.** Er ist eingebaut (siehe
  `## Der Befund aus dem Lauf`), gehört aber fachlich zu `docs/73`; die Grenze oben
  erlaubt genau diese eine Stelle.
- **Kein Unit-Fall pinnt die Korrektur.** `test/chromium-harness.js` und
  `test/chromium-page-agent.test.js` gehören zu `docs/73`; dort einen ablehnenden
  `tabs.sendMessage` zu bauen, wäre ein Umbau am gemeinsamen Rig. Gepinnt ist die Regel
  durch den Lauf selbst: ohne sie ist `browser_read` `not_readable`, und der Job
  `e2e-chromium` fährt ihn in der CI.

## Open questions

**Keine.** Zwei Fragen sind vor dem Gate beantwortet:

- *Gehört der Screenshot-Schalter in die Testkopie, oder fällt der Screenshot aus dem
  Lauf?* — In die Kopie, als vierter Seam. Ohne ihn verliert die Spec ihren einzigen
  Grund, ein eigenes Inkrement zu sein.
- *Wer entscheidet, wenn `captureVisibleTab` unter `--headless=new` nichts liefert?* —
  Der Betreiber, vor dem Commit. Die Messung vom 2026-11-27 liefert ein Bild (mit
  `--disable-gpu`, siehe `## Der Befund aus dem Lauf`); kippt sie auf einem anderen
  Rechner, bleibt Kriterium 6 rot, bis er entschieden hat.

## Review

| Runde | Datum | Urteil | Kernpunkte |
|---|---|---|---|
| 1 | 2026-11-27 | 🔧 Fix these and I'll sign off | sechs Majors: der Screenshot-Schalter fehlt als Seam (M1), Kriterium 1 wäre ohne Code grün (M2), der CI-Job ist nur benannt (M3), `docs/40` zählt sechs Jobs (M4), der Anlass erfindet `hits: 2` (M5), der Screenshot-Rückfall streicht ein Kriterium (M6); dazu fünfzehn kleinere |

## Log

Alle Befunde der Runde 1 sind übernommen.

| Befund | Was geändert wurde |
|---|---|
| M1 Screenshot-Schalter | vierter Seam `screenshot`, neues `## Die vier Seams`, Ziel 3, Kriterium 4, `## Anlass` und `## What could go wrong` nennen den Grund |
| M2 Kriterium 1 vakuumgrün | der Fall ruft `--self-check` **der neuen Datei** und pinnt `seams ok: endpoint=1 token=1 state=1 screenshot=1`, die vier Anker-Zählungen und die Flags; Kriterium 4 zählt die Anker je Datei |
| M3 CI-Job ohne Vertrag | Stufe 13 schreibt den Job Zeile für Zeile (Runner, `needs`, Artefakt, Pfad, `E2E_BINARY`, Node 22, `timeout-minutes: 20`, Herkunft des Browsers) und die vier Prüfungen des Falls |
| M4 sechs Jobs | siebte Zeile und „sechs“ → „sieben“ **in `docs/40`** nachgezogen, hier als `## Amendments to previous spec docs` festgehalten; Kriterium 8 hält `docs/40` grün |
| M5 erfundene Quelle | `## Anlass` sagt jetzt: ein Treffer beim Laden, den zweiten liefert erst dieser Lauf; „Alle Tests arbeiten mit Stubs" ist raus |
| M6 Screenshot-Rückfall | der Rückfall ist gestrichen: Kriterium 6 bleibt rot, die Frage steht beantwortet in `## Open questions` |
| m1 zwei Flag-Listen | eine Liste im Vertrag, `--disable-extensions-except` ist drin, `--no-default-browser-check` dazu |
| m2 Ports nur versprochen | Vertrag: belegter Port bricht sofort ab; `## What could go wrong` sagt, warum der Workflow-Lauf nicht kollidiert (verschiedene Läufer). Die Ports bleiben: 18810/18811/18990 sind die Ports dieses E2E-Bereichs, ein zweiter Satz wäre eine zweite Wahrheit |
| m3 doppelte Ankerliste | `## Touch boundary` sagt, was die Kopie kann, was `build-test-extension.mjs` nicht kann (der vierte Seam), und dass Importieren erlaubt ist |
| m4 Datei-Zuordnung | `## Die vier Seams` nennt die vier Paare, `chromium/options.js` als Grund für „je Datei" |
| m5 Beacon ohne Test | der zweite Fall in `test/chromium-e2e.test.js` deckt die Seite (Lade-Fetch bleibt, `#again` feuert, zwei Anfragen ⇒ `hits: 2`) — `test/ci/e2e.test.js` bleibt außerhalb der Grenze |
| m6 Knopf ohne Vertrag | Vertragszeile „Beacon-Seite": der Lade-Fetch bleibt, `#again` feuert erneut |
| m7 keine Fristen | Vertragszeile „Fristen" mit vier Größen und ihrer Herkunft, `timeout-minutes: 20` im Job |
| m8 Umgebung unklar | Vertragszeile „Umgebung" mit `E2E_BINARY`, `E2E_TOKEN_FILE`, `E2E_CHROMIUM`, `E2E_CHROMIUM_WORK`, `E2E_BEACON_MODE` |
| m9 Arbeitsverzeichnis | Vertrag nennt den Inhalt (`ext/`, `profile/`, `token`, Logs), das `rmSync` im `finally` und die zwei Ausnahmen: `--keep` lässt alles stehen, `E2E_CHROMIUM_WORK` lässt die Dateien stehen und beendet die Prozesse |
| m10 Aufräumen ohne Mechanismus | Vertrag: Prozessgruppe, `detached: true`, `kill -PID` |
| m11 keine `# pass`-Zahl | Kriterium 9: `npm test` ⇒ `# pass 636`, `npm run test:ci` ⇒ `# pass 14` |
| m12 `docs/76` fehlt | `## Ordering and dependencies` nennt `docs/72`, `docs/76`, `docs/73` mit je einem Satz |
| m13 Fallnamen fehlen | `## Testing` und der Beweis in Stufe 13 nennen jeden Fall beim Namen |
| m14 Edge-Widerspruch | `## Non-goals`: „kein Edge-**Beleg**", die Kandidatenliste bleibt |
| m15 keine Abhängigkeiten | neuer Abschnitt `## Additional dependencies` mit dem Browser-Binary und seiner Quelle |
| Sprache | „bekommt den Schalter" → „braucht den Schalter", „trug ebenso" → „lief ebenso", „das Arbeitsverzeichnis-Regel" → „die Arbeitsverzeichnis-Regel", Einrückung im Ablauf geradegezogen |

- **2026-11-26, angelegt.** Die Messung aus `docs/72` herausgetrennt (`CONTRIBUTING.md`,
  Schritt 4; `docs/ROADMAP.md`, Zeile 33).
- **2026-11-27, Runde 1 eingearbeitet.** Sechs Majors und fünfzehn kleinere Befunde; der
  vierte Seam und der CI-Job-Vertrag sind neu, alle Kriterien sind nachgezählt.
- **2026-11-27, gebaut und gemessen.** `npm test` ⇒ `# pass 636`, `# fail 0`,
  `# cancelled 0`; `npm run test:ci` ⇒ 14/14; `--self-check --source chromium` ⇒
  `seams ok: endpoint=1 token=1 state=1 screenshot=1`; voller Lauf ⇒ Exit 0,
  `e2e: ok`, `e2e: hits=2`, `e2e: screenshot bytes=3899 format=png 780x493`.
- **2026-11-27, zwei Befunde aus dem ersten echten Lauf:** der Antwortkanal von
  `tabs.sendMessage` (Korrektur in `chromium/bridge.js`, `askPageAgent`, eine Stelle —
  `docs/73`s Port las eine Chromium-eigene Ablehnung als Schweigen und antwortete
  deshalb immer `not_readable`) und `--disable-gpu` für `captureVisibleTab`. Beides
  steht in `## Der Befund aus dem Lauf`; die Touch boundary nennt die eine erlaubte
  Stelle. `clicked` ist dabei als Beschreibung des Ziels geradegezogen (`button#again`),
  nicht als Wahrheitswert.
- **2026-11-27, `docs/40` nachgezogen:** siebte Job-Zeile `e2e-chromium` und „sechs" →
  „sieben" in `## Die Jobs`; damit beschreibt die aktive Spec den Workflow, der jetzt da
  ist. Die Kriterien 4 und 6 von `docs/40` bleiben grün (nachgeprüft, Kriterium 8).

- **2026-11-27, gebaut und abgenommen.** Review-Runde 1 (21 Befunde) eingearbeitet; die
  wichtigen: ein **vierter Seam** für `allowScreenshot` (ohne ihn verweigert
  `browser_screenshot` und Kriterium 6 wäre unerreichbar), der CI-Job Zeile für Zeile
  ausgeschrieben, `docs/40` von „sechs" auf „sieben" Jobs gezogen, der Anlass richtiggestellt
  (einen Treffer liefert das Laden, den zweiten erst dieser Lauf).
  Gebaut: `scripts/e2e/chromium-extension.mjs` (vier Seams, `--self-check`),
  `scripts/e2e/chromium-run.mjs` (594 Zeilen), der Knopf `#again` in `beacon.mjs`,
  `test/chromium-e2e.test.js`, der Job `e2e-chromium` und sein Fall.
  Gemessen: `node scripts/e2e/chromium-run.mjs` ⇒ `extension connected`, `browser_read
  chars=13`, `browser_click clicked=button#again`, `hits=2`, `screenshot bytes=3899
  format=png 780x493`, `e2e: ok`, Exit 0 (dreimal stabil); `--self-check` ⇒ `seams ok:
  endpoint=1 token=1 state=1 screenshot=1`; `npm test` ⇒ **636 pass**, `# fail 0`;
  `test:ci` ⇒ 14 Fälle; `npm run check` 45 Dateien, Exit 0.
  **Zwei Befunde aus dem ersten echten Lauf:** `askPageAgent` verwechselte eine
  Chromium-Ablehnung mit Schweigen (Fix in `chromium/bridge.js`, nachgetragen in
  `docs/73`), und `--disable-gpu` ist nötig, sonst antwortet `captureVisibleTab` unter
  `--headless=new` mit `image readback failed`.

- **2026-12-11, Nachtrag zu „Der CI-Job ist ungelaufen".** Er lief viermal (`46249302737`,
  `47652818985`, `47696157032`, `48119718471`) und kam viermal nicht über den Start hinaus:
  ein Artefakt-Download legt das Binary mit `0644` ab, `spawn` antwortet `EACCES`. `docs/86` hat
  das behoben. Offen bleibt allein die Frage, ob das Läufer-Image Chromium so mitbringt, wie die
  Software-Liste sagt — die beantwortet erst ein grüner Lauf.

