#!/usr/bin/env node
/**
 * Builds the Chromium test copy for the E2E: `chromium/` with four lines replaced.
 *
 * The Chromium extension reads endpoint, token and the three switches from
 * `storage.local` and nowhere else, and a headless browser cannot be driven through
 * its options page. So the E2E patches a **copy** — the shipped `chromium/` keeps its
 * closed defaults (`docs/75`, `## Die vier Seams`).
 *
 * **Four seams, not three.** The Firefox copy (`build-test-extension.mjs`) opens the
 * endpoint, the token and the bridge switch. Chromium has one more door in front of a
 * tool the run has to prove: `browser_screenshot` refuses with
 * `screenshot_not_allowed` unless `allowScreenshot` is the boolean `true`, and only the
 * options page ever writes it. Without the fourth seam the run would connect, read and
 * click — and then answer a refusal where the measurement is supposed to be.
 *
 * Every anchor is counted with `grep -Fc` before the first write and again after the
 * patch: exactly 1 per file, and 0 afterwards. A moved seam is a hard failure, not a
 * silent no-op. The count is per file and never per folder: `options.js` carries the
 * endpoint anchor a second time.
 *
 * Usage:
 *   scripts/e2e/chromium-extension.mjs --out <dir> --token <hex> [--source <dir>]
 *   scripts/e2e/chromium-extension.mjs --self-check [--source <dir>]
 */
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
// The counter is shared, not copied: two readings of "one occurrence" would otherwise
// drift apart, and this file only adds the fourth seam the Firefox builder has no use
// for. Importing is not changing.
import { countAnchor } from "./build-test-extension.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const DEFAULT_SOURCE = path.join(REPO_ROOT, "chromium");
const MANIFEST = "manifest.json";

/** The port the Chromium run owns; the same 18810/18811 pair as the Firefox run. */
export const CHROMIUM_ENDPOINT = "ws://127.0.0.1:18810";

/**
 * The four seams, each a **replacement of a whole line**, so `grep -Fc` can count it
 * before and after.
 *
 * `files` is a list because two seams have a second side: the switch has to be on in the
 * page that dials and in the coordinator that builds the tab (`docs/76`, `docs/44`).
 */
export const CHROMIUM_SEAMS = [
  {
    name: "endpoint",
    files: ["bridge.js"],
    before: 'const DEFAULT_ENDPOINT = "ws://127.0.0.1:8110";',
    after: `const DEFAULT_ENDPOINT = "${CHROMIUM_ENDPOINT}";`,
  },
  {
    name: "token",
    files: ["bridge.js"],
    before: "      token: asText(stored[TOKEN_KEY]),",
    // The fallback keeps a stored token winning; it only fills the empty case the
    // options page would otherwise be needed for.
    after: (token) => `      token: asText(stored[TOKEN_KEY]) || "${token}",`,
  },
  {
    name: "state",
    files: ["bridge.js", "background.js"],
    before: "const DEFAULT_BRIDGE_ENABLED = false;",
    after: "const DEFAULT_BRIDGE_ENABLED = true;",
  },
  {
    name: "screenshot",
    files: ["bridge.js"],
    before: "      return stored?.[ALLOW_SCREENSHOT] === true;",
    // Only in the copy: a picture shows the logged-in profile, so the shipped
    // extension stays closed until the operator opens it on the options page.
    after: "      return true;",
  },
];

/** The four seams with their replacement already resolved for this token. */
function seamAnchors(token) {
  return CHROMIUM_SEAMS.map((seam) => ({
    ...seam,
    replacement: typeof seam.after === "function" ? seam.after(token) : seam.after,
  }));
}

/**
 * Counts every anchor in every file of its seam; throws `seam moved` if any is off.
 *
 * Same shape and same failure text as the Firefox builder on purpose: an operator who
 * knows one output knows the other.
 */
export function checkChromiumSeams(sourceDir, { token = "<token>" } = {}) {
  if (!existsSync(path.join(sourceDir, MANIFEST))) {
    throw new Error(`no ${MANIFEST} in ${sourceDir} — is --source pointing at the chromium folder?`);
  }
  const counts = {};
  const moved = [];
  for (const seam of seamAnchors(token)) {
    for (const file of seam.files) {
      const fullPath = path.join(sourceDir, file);
      if (!existsSync(fullPath)) throw new Error(`no ${fullPath} — cannot count ${seam.name}`);
      const count = countAnchor(fullPath, seam.before);
      counts[seam.name] = count;
      if (count !== 1) moved.push(`${seam.name} (${count} hits in ${file})`);
    }
  }
  if (moved.length > 0) {
    throw new Error(`seam moved: ${moved.join(", ")} — expected exactly 1 per file`);
  }
  return counts;
}

/**
 * Copies `sourceDir` to `targetDir` and patches the four seams in the copy.
 *
 * Every anchor is counted before the first write and checked again afterwards, so a
 * half-patched copy never reaches the browser.
 */
export function buildChromiumExtension({ sourceDir = DEFAULT_SOURCE, targetDir, token }) {
  if (!targetDir) throw new Error("targetDir is required");
  if (!token) throw new Error("a token is required — the test copy has to authenticate");
  if (!existsSync(path.join(sourceDir, MANIFEST))) {
    throw new Error(`no ${MANIFEST} in ${sourceDir}`);
  }

  const counts = checkChromiumSeams(sourceDir, { token });
  mkdirSync(path.dirname(targetDir), { recursive: true });
  cpSync(sourceDir, targetDir, { recursive: true });

  for (const seam of seamAnchors(token)) {
    for (const file of seam.files) {
      const target = path.join(targetDir, file);
      const source = readFileSync(target, "utf8");
      // Exactly one occurrence, so `replaceAll` is the same edit as "replace the one
      // line" — and it cannot silently pick a second, unexpected site.
      writeFileSync(target, source.replaceAll(seam.before, seam.replacement));
    }
  }

  for (const seam of seamAnchors(token)) {
    for (const file of seam.files) {
      if (countAnchor(path.join(targetDir, file), seam.before) !== 0) {
        throw new Error(`seam moved: ${seam.name} survived the patch in ${file}`);
      }
    }
  }
  return { counts };
}

function parseArgs(argv) {
  const options = { source: DEFAULT_SOURCE, selfCheck: false };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    const value = argv[index + 1];
    switch (argument) {
      case "--source":
        if (!value) throw new Error("--source needs a directory");
        options.source = path.resolve(value);
        index += 1;
        break;
      case "--out":
        if (!value) throw new Error("--out needs a directory");
        options.out = path.resolve(value);
        index += 1;
        break;
      case "--token":
        if (!value) throw new Error("--token needs a value");
        options.token = value;
        index += 1;
        break;
      case "--self-check":
        options.selfCheck = true;
        break;
      case "--help":
        options.help = true;
        break;
      default:
        throw new Error(`unknown argument: ${argument}`);
    }
  }
  return options;
}

function usage() {
  return (
    "usage: scripts/e2e/chromium-extension.mjs --out <dir> --token <hex> [--source <dir>]\n" +
    "       scripts/e2e/chromium-extension.mjs --self-check [--source <dir>]\n\n" +
    "Copies the Chromium extension and replaces the endpoint, token, switch and\n" +
    "screenshot lines in the copy.\n" +
    "  --self-check  only count the four anchors; write nothing, start nothing\n"
  );
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    process.stdout.write(usage());
    return 0;
  }

  if (options.selfCheck) {
    const counts = checkChromiumSeams(options.source, { token: options.token ?? "<token>" });
    process.stdout.write(
      `seams ok: endpoint=${counts.endpoint} token=${counts.token} state=${counts.state} ` +
        `screenshot=${counts.screenshot} in ${options.source}\n`,
    );
    return 0;
  }

  if (!options.out) throw new Error("--out is required (or use --self-check)");
  if (!options.token) throw new Error("--token is required");
  const { counts } = buildChromiumExtension({
    sourceDir: options.source,
    targetDir: options.out,
    token: options.token,
  });
  process.stdout.write(
    `test copy at ${options.out}: endpoint=${counts.endpoint} token=${counts.token} ` +
      `state=${counts.state} screenshot=${counts.screenshot}\n`,
  );
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exitCode = main();
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
