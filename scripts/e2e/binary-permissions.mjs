/**
 * The owner's execute bit on a file that is about to be started (`docs/86`).
 *
 * The artifact service hands a downloaded bridge binary back with mode `0644`, and
 * `spawn` then answers `EACCES` — the `e2e-chromium` job died on exactly that line from
 * 2026-11-29 to the `0.9.1` run. `bundle.sh` sets the bits for the portable zips; this
 * is the same step for the binary the E2E run starts.
 *
 * A file that is not there throws `ENOENT`. The caller is covered: `resolveBinary()`
 * checks with `existsSync` and fails with a message before this runs.
 */
import { chmodSync, statSync } from "node:fs";

/**
 * Adds **the owner's** execute bit and leaves every other right alone: `0644` becomes
 * `0744`, `0700` stays `0700`. `| 0o111` would hand group and world a right nobody needs
 * here and turn `0700` into `0711`.
 *
 * `statSync`, not `lstatSync`: `chmod` follows a symlink on Linux, so the link's mode
 * (`0777`) must not be what lands on the file that is started.
 */
export function ensureExecutable(file) {
  chmodSync(file, statSync(file).mode | 0o100);
  return file;
}
