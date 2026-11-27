/**
 * The seam files of the Chromium E2E, without a browser (`docs/75`, `## Testing`).
 *
 * What cannot be a unit case is the run itself: it starts Chromium and stands as the
 * operator criteria 4–6 of `docs/75`. What can be pinned is everything the run would
 * otherwise find out the hard way: that the four seam anchors are where the builder
 * says they are, that the flags really carry `--load-extension` and `--headless=new`,
 * that `--self-check` answers before a binary or a browser is resolved — and that the
 * beacon page keeps the load-time request the Firefox E2E turns on while gaining the
 * button the click needs.
 *
 * No process is started here except the self-check, and that one is documented as
 * "no port, no browser". A case that needed a browser belongs in the run, not here.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createBeacon } from "../scripts/e2e/beacon.mjs";
// The counter is shared with the Firefox builder on purpose: two readings of
// "one occurrence" would drift apart.
import { countAnchor } from "../scripts/e2e/build-test-extension.mjs";
import { CHROMIUM_SEAMS } from "../scripts/e2e/chromium-extension.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const RUN = path.join(REPO_ROOT, "scripts", "e2e", "chromium-run.mjs");
const BUILDER = path.join(REPO_ROOT, "scripts", "e2e", "chromium-extension.mjs");
const CHROMIUM = path.join(REPO_ROOT, "chromium");

/** The flags the run cannot do without — each one was learned the hard way. */
const REQUIRED_FLAGS = [
  // Without it a Chromium 137+ ignores `--load-extension` and the worker never boots.
  "--disable-features=DisableLoadExtensionCommandLineSwitch",
  "--disable-extensions-except=",
  "--load-extension=",
  "--user-data-dir=",
  "--headless=new",
  // Measured 2026-11-27: without it the capture answers `image readback failed`.
  "--disable-gpu",
];

test("chromiumE2E_shouldRunBrowserFree", () => {
  // GIVEN the run script and a source directory,
  const source = readFileSync(RUN, "utf8");

  // WHEN `--self-check` is asked for the four seams,
  const checked = spawnSync(process.execPath, [RUN, "--self-check", "--source", CHROMIUM], {
    encoding: "utf8",
  });

  // THEN it answers the counts and nothing else: no port, no binary, no browser — the
  // self-check branch returns before `resolveBinary` and `resolveChromium` are reached,
  // which the missing progress lines prove.
  assert.equal(checked.status, 0, checked.stderr);
  assert.match(checked.stdout, /^seams ok: endpoint=1 token=1 state=1 screenshot=1 in /m);
  assert.doesNotMatch(checked.stdout, /^e2e: binary/m);
  assert.doesNotMatch(checked.stdout, /^e2e: chromium/m);

  // AND every anchor the builder patches is in the builder exactly once: a second copy
  // of an anchor would make `replaceAll` a two-site edit.
  for (const seam of CHROMIUM_SEAMS) {
    assert.equal(countAnchor(BUILDER, seam.before), 1, `anchor ${seam.name} in the builder`);
  }

  // AND the flags the run needs are the flags the run passes.
  for (const flag of REQUIRED_FLAGS) {
    assert.ok(source.includes(flag), `chromium-run.mjs is missing ${flag}`);
  }

  // AND it talks to the ports `docs/75` reserves for this run — the same pair the
  // Firefox run owns, never a silent second set.
  for (const port of ["18810", "18811", "18990"]) {
    assert.ok(source.includes(port), `chromium-run.mjs does not mention port ${port}`);
  }
});

test("chromiumE2E_beaconPage_shouldKeepTheLoadTimeFetchAndArmTheAgainButton", async (t) => {
  // GIVEN a beacon on a free port, so the suite owns nothing of the E2E's 18990,
  const beacon = createBeacon();
  const port = await beacon.listen(0);
  t.after(() => beacon.close());

  // WHEN the page is read and then phones home twice — once for the load, once for the
  // click, which is the only difference between this E2E and the Firefox one,
  const page = await (await fetch(`http://127.0.0.1:${port}/page`)).text();
  await fetch(`http://127.0.0.1:${port}/ping`);
  await fetch(`http://127.0.0.1:${port}/ping`);
  const state = await (await fetch(`http://127.0.0.1:${port}/state`)).json();

  // THEN the load-time `fetch("/ping")` is still there — the Firefox `--only-bridge`
  // path greps for it, and it is that run's whole proof — the button `#again` exists,
  // and it fires the same request on click:
  assert.match(page, /fetch\("\/ping"\)/);
  assert.match(page, /<button id="again"/);
  assert.match(page, /getElementById\("again"\)\.addEventListener\("click"/);

  // AND two requests are two hits: the number the Chromium run waits for, and the only
  // thing that makes a click provable from the page's side.
  assert.equal(state.hits, 2);
});
