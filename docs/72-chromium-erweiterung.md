---
description: Eine eigenständige Chromium-Erweiterung für Edge und Chrome, die dieselben vierzehn Werkzeuge über dieselbe Bridge und dasselbe Protokoll anbietet — eigener Code, eigenes Manifest, eigene Tests, kein Umbau am Server.
status: proposed
---

# Die Chromium-Erweiterung

Roadmap-Zeile 33. Der Betreiber will in Chromium-Browsern steuern. Entscheidung vom
2026-11-23: **komplett eigenständig** — eigener Code, eigenes Manifest, eigene Tests.
Gemeinsam bleiben nur die Bridge und das Protokoll (`bridge-rs/src/protocol.rs`,
`VERSION 1`) sowie die Werkzeugnamen und ihre Antworten.

**Der Server wird dafür nicht geändert.** Das ist die Bedingung, an der sich zeigen
wird, ob die Naht zwischen Browser-Seite und MCP-Seite sauber ist.

## Anlass

Heute läuft nur Firefox. `README.md` und `INSTALL.md` beschreiben Firefox, der Code
ruft durchgehend `browser.*`, und das Manifest trägt Firefox-Felder
(`browser_specific_settings.gecko`, `data_collection_permissions`, `background.scripts`).
Wer Edge oder Chrome steuern will, hat nichts.

Die Chromium-Wege unterscheiden sich an fünf Stellen, und keine davon liegt im
Protokoll:

| Stelle | Firefox heute | Chromium |
|---|---|---|
| API-Objekt | `browser.*` mit Promises | `chrome.*`; Promises erst ab neueren Versionen, sonst Callbacks |
| Hintergrund | `background.scripts` | `background.service_worker`, wird nach 30 s Leerlauf entladen |
| Injektion | `browser.scripting.executeScript` mit `world: "MAIN"` | `chrome.scripting` mit derselben `world`-Angabe, aber anderem Registrierungsweg |
| Screenshot | `browser.tabs.captureTab` | `chrome.tabs.captureVisibleTab` — **nur der sichtbare Bereich** |
| Signierung | AMO, `unlisted`, kostenlos | Edge Add-ons (kostenlos) oder Chrome Web Store (einmalig 5 US-Dollar) |

Der Screenshot ist der einzige Punkt, an dem „gleiche Funktionalität" nicht durch
Portieren zu erreichen ist: `captureVisibleTab` liefert den sichtbaren Ausschnitt,
nicht den ganzen Tab. Was daraus folgt, steht in `## Open questions`.

## Ziel

1. **Dieselben vierzehn Werkzeuge.** `browser_status`, `browser_navigate`,
   `browser_read`, `browser_click`, `browser_type`, `browser_focus`,
   `browser_inspect`, `browser_open_tab`, `browser_close_tab`, `browser_eval`,
   `browser_screenshot`, `browser_frames`, `browser_transcript`, `browser_help` —
   gleiche Namen, gleiche Argumente, gleiche Antwortfelder.
2. **Dasselbe Protokoll.** `hello`/`welcome` mit `protocol: 1`, `request`/`response`,
   `goodbye`. Die Bridge erkennt keinen Unterschied.
3. **Eigener Code.** Kein gemeinsames Modul mit der Firefox-Fassung. Was doppelt
   aussieht, bleibt doppelt: zwei Clients, ein Protokoll.
4. **Eigene Tests.** Die Fälle der Chromium-Fassung prüfen die Chromium-Fassung, mit
   derselben Sorgfalt wie `test/extension.test.js` und `test/bridge.test.js`.
5. **Der Server bleibt unberührt.** Keine Zeile in `bridge-rs/**`, kein neues Feld im
   Protokoll.
6. **Ein Betriebsmodell, das ohne Store funktioniert.** Die Erweiterung lädt in Edge
   und Chrome als entpackte Erweiterung; ein Store-Eintrag ist eine eigene Entscheidung.
7. **Der Screenshot-Unterschied ist dokumentiert, nicht ausgeglichen.** In Chromium
   liefert `browser_screenshot` den sichtbaren Ausschnitt. Das steht in `README.md` und
   in der Beschreibung des Werkzeugs; den ganzen Tab setzt niemand zusammen
   (Entscheidung vom 2026-11-26).

## Der Vertrag

| Feld | Regel |
|---|---|
| Ort | `chromium/` neben `extension/` — eigenes Verzeichnis, eigenes Manifest, eigener Code |
| Manifest | `manifest_version: 3`, `background.service_worker`, `permissions: [tabs, storage, webRequest, scripting]`, `host_permissions: ["<all_urls>"]` |
| API | `chrome.*`; ein eigener Promise-Wrapper im Projekt, **keine** neue Abhängigkeit |
| Protokoll | unverändert: `ws://127.0.0.1:8110`, `protocol: 1`, Token wie bei Firefox |
| Werkzeuge | dieselben vierzehn Namen und Antwortfelder; `test/` prüft die Feldlisten gegen `bridge-rs/src/mcp/tools.rs` |
| Optionen | dieselben vier Schalter, alle aus: Toolbar, Passwortfelder, Code-Auswertung, Screenshots |
| Tunnel | derselbe gepinnte Tab (`bridge.html`) hält den Socket offen, weil der Service Worker nach 30 s entladen wird |
| Verteilung | entpackt laden; kein Store-Eintrag in diesem Increment |
| Sprache | Code und Meldungen englisch, wie das Repo es verlangt |

## Non-goals

- **Kein Store-Eintrag.** Edge Add-ons und Chrome Web Store sind eigene Vorgänge mit
  eigenen Prüfungen; sie brauchen eine eigene Spec und eigene Texte.
- **Keine gemeinsame Codebasis.** Kein Umbau der Firefox-Erweiterung zu einer
  Bibliothek, kein Bündeln, kein Transpiler.
- **Keine Änderung an `bridge-rs/**`.** Auch nicht am Protokoll.
- **Keine zweite Bridge.** Eine Bridge, zwei Clients.
- **Kein Safari, kein Firefox-Android.**
- **Keine Versprechen zur Gleichheit der Pixel.** Der Screenshot ist der eine Punkt,
  an dem Chromium weniger liefert; siehe `## Open questions`.

## Touch boundary

| Erlaubt | Nicht erlaubt |
|---|---|
| `chromium/**` (neu) | `extension/**`, `bridge-rs/**` |
| `test/chromium-*.test.js` (neu), `test/bundle.test.js` (zweites Paket) | `test/extension.test.js`, `test/bridge.test.js` |
| `package.json` (`test`-Sammelmuster, `bundle`), `scripts/bundle.sh` | neue Abhängigkeiten |
| `README.md`, `INSTALL.md`, `docs/README.md`, `docs/ROADMAP.md` | `scripts/parity/**`, `scripts/sign.sh` |

## Testing

| Datei | Fall | Was er beweist |
|---|---|---|
| `test/chromium-manifest.test.js` | `chromiumManifest_shouldDeclareTheSamePermissionsAsFirefox` | dieselben vier Berechtigungen, `<all_urls>` als Host-Berechtigung, `service_worker` statt `scripts` |
| `test/chromium-manifest.test.js` | `chromiumManifest_shouldCarryNoFirefoxOnlyKeys` | kein `browser_specific_settings`, kein `data_collection_permissions` |
| `test/chromium-tools.test.js` | `chromiumToolList_shouldNameTheFourteenToolsOfTheBridge` | die Werkzeugliste ist zeichengleich mit `bridge-rs/src/mcp/tools.rs` |
| `test/chromium-tools.test.js` | `chromiumAnswerFields_shouldMatchTheRustAnswers` | je Werkzeug dieselben Antwortfelder (gelesen aus `TOTAL`-nahen Konstanten, wie `help_contract.rs` es tut) |
| `test/chromium-socket.test.js` | `chromiumSocket_shouldSendHelloWithProtocolOne` | `hello` trägt `protocol: 1` und das Token |
| `scripts/parity.sh` | Vergleich gegen denselben Bridge-Lauf | die Bridge antwortet dem Chromium-Client wie dem Firefox-Client; kein neues Artefakt, dieselben sieben |
| `test/e2e` | derselbe Ablauf im echten Chromium | der Agent öffnet eine Seite, liest sie, klickt und prüft die Antwort — im echten Chromium, nicht nur „lädt und verbindet" (Entscheidung vom 2026-11-26) |

## Acceptance criteria

1. **Die Werkzeugliste ist gleich:**
   `grep -c '"browser_[a-z_]*"' chromium/tools.js` ⇒ `14`, und
   `diff <(grep -o '"browser_[a-z_]*"' chromium/tools.js | sort) <(grep -o '"browser_[a-z_]*"' extension/bridge.js | sort)`
   ⇒ keine Ausgabe.
2. **Das Manifest ist Chromium-konform:**
   `node -p "JSON.parse(require('fs').readFileSync('chromium/manifest.json')).background"` ⇒
   `{ service_worker: 'background.js' }`, und
   `grep -c 'browser_specific_settings' chromium/manifest.json` ⇒ `0`.
3. **Die Berechtigungen sind dieselben:**
   `diff <(node -p "JSON.parse(require('fs').readFileSync('chromium/manifest.json')).permissions.sort().join(' ')") <(node -p "JSON.parse(require('fs').readFileSync('extension/manifest.json')).permissions.sort().join(' ')")`
   ⇒ keine Ausgabe.
4. **Das Protokoll ist unverändert:** `git diff --stat -- bridge-rs/` ⇒ keine Ausgabe,
   `bash scripts/parity.sh --impl rust --check` ⇒ `7/7 wie erwartet`.
5. **Die Chromium-Tests laufen mit:** `npm test` ⇒ `# pass` steigt um die neuen Fälle,
   `# fail 0`.
6. **Die Erweiterung lädt in Chromium:** entpackt geladen, `chrome://extensions` zeigt
   keinen Fehler, der Socket verbindet, und `browser_status` antwortet über die Bridge.
   Beleg: Logzeile der Bridge (`extension connected`) und ein `status`-Aufruf.
7. **Ein E2E-Ablauf läuft in Chromium:** derselbe Ablauf wie unter Firefox
   (`test/e2e`) ⇒ Exit 0.
8. **Der Screenshot-Unterschied ist dokumentiert:**
   `grep -cF 'sichtbaren Ausschnitt' README.md` ⇒ mindestens `1`.

## Dev plan

**Wird von einem zweiten Autor geschrieben** (`CONTRIBUTING.md`, Schritt 3) und nach der
Absprache der Ziele hier eingesetzt. Die drei Entscheidungen sind gefallen. Beobachtungen, die der
Plan braucht: der Promise-Wrapper um `chrome.*` (keine neue Abhängigkeit), der Service
Worker, der nach 30 s entladen wird — dieselbe Ursache, aus der die Firefox-Fassung den
Socket in einen gepinnten Tab gelegt hat (`docs/42`) — und der Screenshot, der den
sichtbaren Ausschnitt liefert und **nicht** ausgeglichen wird.

## Bekannte Lücken

- **Kein Store, also keine Signatur.** Entpackt laden heißt: der Betreiber bestätigt
  den Entwicklermodus. In Edge und Chrome verschwindet die Erweiterung nicht, sie
  verlangt nur bei jedem Start eine Bestätigung, je nach Einstellung.
- **Der Screenshot ist kleiner.** `captureVisibleTab` liefert den sichtbaren Ausschnitt;
  Chromium und Firefox antworten damit unterschiedlich groß (Entscheidung vom
  2026-11-26: dokumentieren, nicht ausgleichen).
- **Keine Übersetzung.** Die Chromium-Fassung spricht Englisch wie die Firefox-Fassung.
- **Der Betreiber hat die Chromium-Seite nicht gemessen.** Alles hier ist aus dem
  Firefox-Code und der Chromium-Dokumentation abgeleitet, nicht an einem laufenden
  Edge oder Chrome geprüft.

## Open questions

**Keine.** Betreiberentscheidungen vom 2026-11-26: der Screenshot wird nur
dokumentiert (kein Zusammensetzen, kein eigenes Antwortfeld); die zweite Verbindung
ersetzt die erste, wie heute (`4409`, `REPLACED`), also muss Roadmap-Zeile 34 nicht
vorher gebaut werden; die Prüfung umfasst einen E2E-Ablauf gegen Chromium.

## Review

| Runde | Datum | Urteil | Kernpunkte |
|---|---|---|---|
| — | 2026-11-26 | noch nicht geprüft | Gate steht aus; Dev plan fehlt noch (zweiter Autor) |

## Log

- **2026-11-26, angelegt.** Roadmap-Zeile 33, Betreiberentscheid vom 2026-11-23
  (eigenständig) und vom 2026-11-26 („gleiche Funktionalität wie Firefox"). Die fünf
  Unterschiede zwischen den Browser-Familien sind oben aufgeführt; vier davon sind
  Portierarbeit, einer — der Screenshot — ist eine Entscheidung.
