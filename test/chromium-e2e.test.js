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
 * No process is started here except the self-check and one two-line shell script, and
 * both stay away from ports and browsers: the self-check answers before a binary is
 * resolved, and the script exists only to show that a file without the owner's execute
 * bit is refused and with it runs (`docs/86`). A case that needed a browser belongs in
 * the run, not here.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createBeacon } from "../scripts/e2e/beacon.mjs";
import { ensureExecutable } from "../scripts/e2e/binary-permissions.mjs";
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

// Windows has no execute bit — `spawn` starts a file whatever its mode says — so the
// two cases around `ensureExecutable` cannot be observed there (`docs/86`).
const SKIP_WITHOUT_EXEC_BIT = process.platform === "win32" ? "Windows has no execute bit" : false;

/**
 * A plain scratch directory, `os.tmpdir()` unless a base is named.
 */
function makeTempDir(t, base = os.tmpdir()) {
  const dir = mkdtempSync(path.join(base, "browser-control-e2e-mode-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/**
 * A scratch directory whose files can be started. `noexec` on the `TMPDIR` mount would
 * answer `EACCES` for the execute bit too and make the case prove nothing, so `$HOME` is
 * the fallback.
 */
function makeExecutableDir(t) {
  for (const base of [os.tmpdir(), os.homedir()]) {
    const dir = makeTempDir(t, base);
    if (canBeStarted(dir)) return dir;
  }
  assert.fail("neither TMPDIR nor HOME allows executing a file");
}

/** Writes a throwaway script with mode 0700 and asks the kernel whether it runs. */
function canBeStarted(dir) {
  const probe = path.join(dir, "probe.sh");
  writeFileSync(probe, "#!/bin/sh\nexit 0\n", { mode: 0o700 });
  chmodSync(probe, 0o700);
  return spawnSync(probe, [], { encoding: "utf8" }).status === 0;
}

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

test("chromiumE2E_shouldMakeTheBinaryExecutableBeforeSpawning", { skip: SKIP_WITHOUT_EXEC_BIT }, (t) => {
  // GIVEN a two-line script in a directory that allows execution — written here, not
  // copied: a copy of the bridge binary would open its listener on `127.0.0.1:8110`, and
  // there the operator's service owns the port. The umask is taken out of the way, so
  // the mode is the one the artifact service hands back (`docs/86`, `## Anlass`).
  const dir = makeExecutableDir(t);
  const script = path.join(dir, "fixture.sh");
  writeFileSync(script, "#!/bin/sh\nexit 0\n", { mode: 0o644 });
  chmodSync(script, 0o644);

  // WHEN it is started as it arrives,
  const refused = spawnSync(script, [], { encoding: "utf8" });

  // THEN the kernel refuses — the `EACCES` the `e2e-chromium` job printed for a
  // downloaded binary that came back as `rw-r--r--`,
  assert.equal(refused.error?.code, "EACCES");

  // WHEN the owner's execute bit is set,
  assert.equal(ensureExecutable(script), script);
  const started = spawnSync(script, [], { encoding: "utf8" });

  // THEN it runs: the exit code is the script's, not the loader's.
  assert.equal(started.error, undefined);
  assert.equal(started.status, 0);
});

test("chromiumE2E_ensureExecutable_shouldKeepAnExecutableFile", { skip: SKIP_WITHOUT_EXEC_BIT }, (t) => {
  // GIVEN files in the modes that occur here — `0700` for a hand-made script, `0750` for
  // a release binary, `0644` for the artifact download that started `docs/86` —
  const dir = makeTempDir(t);

  // WHEN each is handed to the function,
  for (const [before, after] of [
    [0o700, 0o700],
    [0o750, 0o750],
    [0o644, 0o744],
  ]) {
    const file = path.join(dir, `mode-${before.toString(8)}.sh`);
    writeFileSync(file, "#!/bin/sh\nexit 0\n", { mode: before });
    chmodSync(file, before);
    ensureExecutable(file);

    // THEN only the owner's bit was added: `0700` did not become `0711`, and `0644` did
    // not become `0755` — group and world keep the right they had.
    assert.equal(statSync(file).mode & 0o777, after, `mode 0${before.toString(8)}`);
  }
});
