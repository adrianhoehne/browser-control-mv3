/**
 * The Chromium manifest is a second manifest in the same repository, and the point of
 * these three cases is the handful of fields where Chromium does not behave like
 * Firefox — not a line-by-line re-read of every key.
 *
 * The history matters for reading them. Spec 72 decided that the Chromium extension is
 * standalone: own manifest, own code, own tests. What stays shared is the promise, not
 * the file — the same four permissions, the same reach (`<all_urls>`), the same
 * version and the same CSP as `extension/manifest.json`, because the bridge on the
 * other side has no idea which client it is talking to.
 *
 * Nothing here starts a browser: whether Chromium *loads* this package is measured in
 * `docs/75-chromium-messung.md`.
 *
 * One field has no case of its own and is worth a word: the `icons` block. Chromium
 * does not draw the SVGs of the Firefox side (measured on 2026-11-26), so the four
 * shipped files are PNG and the block names all four: 16 the connected mark, 32 the
 * off mark that `action.default_icon` also points at, 48 the "on, no connection" mark,
 * 128 the favicon's full-colour mark. Criterion 1 of spec 72 pins the keys and the
 * four values, so a rename has to touch that criterion, this comment and the files
 * together.
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const CHROMIUM_MANIFEST = JSON.parse(
  await readFile(new URL("../chromium/manifest.json", import.meta.url), "utf8"),
);
const FIREFOX_MANIFEST = JSON.parse(
  await readFile(new URL("../extension/manifest.json", import.meta.url), "utf8"),
);

test("chromiumManifest_shouldDeclareTheSamePermissionsAsFirefox", () => {
  // GIVEN the two manifests side by side — one client for Firefox, one for Chromium,
  // WHEN we read what each of them asks the browser for,
  // THEN the permission lists are the same four entries. Sorted, because the order of
  // the array is not part of the contract; the set is. `scripting` is the one that
  // makes the injection possible at all (both move `page-agent.js` into the page):
  const permissionsOf = (manifest) => [...manifest.permissions].sort();
  assert.deepStrictEqual(
    permissionsOf(CHROMIUM_MANIFEST),
    permissionsOf(FIREFOX_MANIFEST),
    "the Chromium client has to ask for exactly what the Firefox client asks for",
  );

  // ... `<all_urls>` sits on its own key, where MV3 keeps host permissions, in exactly
  // the same form,
  assert.deepStrictEqual(CHROMIUM_MANIFEST.host_permissions, FIREFOX_MANIFEST.host_permissions);
  assert.deepStrictEqual(CHROMIUM_MANIFEST.host_permissions, ["<all_urls>"]);

  // ... and the background is a service worker, not a script list. This is the line
  // that separates the two families: Chromium ignores `background.scripts` in MV3 and
  // unloads the worker after 30 seconds of idling, which is why the socket lives in a
  // tab (`docs/76`) and not here:
  assert.deepStrictEqual(CHROMIUM_MANIFEST.background, { service_worker: "background.js" });

  // ... and the button and the options page exist under the names Chromium expects, so
  // the two files `docs/76` builds are reachable at all:
  assert.equal(CHROMIUM_MANIFEST.action.default_icon, "icons/bridge-off.png");
  assert.equal(CHROMIUM_MANIFEST.options_ui.page, "options.html");
});

test("chromiumManifest_shouldCarryNoFirefoxOnlyKeys", () => {
  // GIVEN the Firefox manifest as the source of the shared fields,
  // WHEN we look for the blocks that belong to Firefox alone,
  // THEN `browser_specific_settings` is not there: it carries the AMO extension id and
  // the data-collection declaration, and Chromium refuses a manifest it does not
  // understand a field of — an AMO id in a Chromium package is not a harmless extra:
  assert.equal(Object.hasOwn(CHROMIUM_MANIFEST, "browser_specific_settings"), false);
  assert.equal(Object.hasOwn(CHROMIUM_MANIFEST, "data_collection_permissions"), false);

  // ... and the same holds anywhere else in the tree, not just at the top level: a
  // nested `gecko` block would be just as wrong and just as invisible to a key check
  // on the root object:
  const asText = JSON.stringify(CHROMIUM_MANIFEST);
  assert.equal(asText.includes("browser_specific_settings"), false);
  assert.equal(asText.includes("data_collection_permissions"), false);
  assert.equal(asText.includes("\"gecko\""), false);

  // ... while the fields both families read are still there — this case is an
  // allow-list, not a licence to drop the common half:
  assert.equal(CHROMIUM_MANIFEST.manifest_version, 3);
  assert.equal(CHROMIUM_MANIFEST.version, FIREFOX_MANIFEST.version);
  assert.deepStrictEqual(
    CHROMIUM_MANIFEST.content_security_policy,
    FIREFOX_MANIFEST.content_security_policy,
    "the socket policy of the Firefox side is the one the Chromium side dials with too",
  );
});

test("chromiumManifest_shouldUseTheObjectFormOfWebAccessibleResources", () => {
  // GIVEN the file the injection loads by name,
  // WHEN we read how the manifest exposes it,
  // THEN `web_accessible_resources` is a list of resource/match pairs. The MV2 short
  // form (`["page-agent.js"]`) is what Chromium refuses outright — measured on 157 —
  // so the object form is not a style question but the difference between a package
  // that loads and one that does not:
  const exposed = CHROMIUM_MANIFEST.web_accessible_resources;
  assert.ok(Array.isArray(exposed), "web_accessible_resources has to be a list");
  assert.equal(typeof exposed[0], "object", "the MV3 form is an object per entry");
  assert.equal(Array.isArray(exposed[0]), false, "the MV2 short form is refused by Chromium");

  // ... the entry names the page agent and nothing else: `bridge.html`/`bridge.js`
  // carry the operator's token and must stay unreachable for a web page,
  assert.deepStrictEqual(exposed[0].resources, ["page-agent.js"]);

  // ... and it is matched against every origin, because the agent runs in whatever tab
  // the operator has open,
  assert.deepStrictEqual(exposed[0].matches, ["<all_urls>"]);

  // ... while the two files that must not be loadable are really not in the list.
  const asText = JSON.stringify(exposed);
  assert.equal(asText.includes("bridge.js"), false, "bridge.js must never be web-accessible");
  assert.equal(asText.includes("bridge.html"), false, "bridge.html must never be web-accessible");
});
