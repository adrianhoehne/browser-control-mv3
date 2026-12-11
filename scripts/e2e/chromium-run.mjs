#!/usr/bin/env node
/**
 * The blackbox E2E for Chromium (`docs/75`): a real browser, the extension loaded
 * from a patched copy, MCP calls over the bridge — and **the page itself** proves the
 * click, by phoning home a second time.
 *
 * The Firefox run (`scripts/e2e/run.mjs`) already proves that a page it opened can
 * reach its beacon. What it cannot prove is a `click`: it has no button and no click
 * step. This run does, and it adds the one number nobody has measured — whether
 * `captureVisibleTab` returns a picture at all under `--headless=new`.
 *
 * **Ports.** 18810/18811/18990, the same pair the Firefox run owns. Two runs on one
 * machine collide, so every port is checked **before** anything starts and a taken port
 * is an immediate failure instead of a burnt deadline. In CI they cannot collide: the
 * Firefox job runs on `windows-latest`, this one on `ubuntu-latest`.
 *
 * **Work directory.** Under `$HOME`, never `/tmp`: a snap-packaged Chromium does not see
 * `/tmp` and answers "Manifest file is missing" for a copy it cannot read (measured
 * 2026-11-26). `E2E_CHROMIUM_WORK` names a fixed directory instead; that one is kept,
 * because deleting a path the operator chose is worse than leaving a profile behind.
 *
 * **Cleaning up.** Every child is started `detached`, so it leads its own process group,
 * and is stopped by that group — a bare PID kill leaves Chromium's zygote and renderer
 * children alive, and they keep the profile directory.
 *
 * Usage:
 *   node scripts/e2e/chromium-run.mjs [--keep]
 *   node scripts/e2e/chromium-run.mjs --self-check [--source <dir>]
 */
import { randomBytes } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
// The artifact download hands the binary back as `0644` (`docs/86`): `spawn` would answer
// `EACCES`. The owner's bit is set here, before anything starts it.
import { ensureExecutable } from "./binary-permissions.mjs";
import { buildChromiumExtension, checkChromiumSeams } from "./chromium-extension.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const BEACON_SCRIPT = path.join(REPO_ROOT, "scripts", "e2e", "beacon.mjs");
const DEFAULT_SOURCE = path.join(REPO_ROOT, "chromium");

const BRIDGE_BIND = "127.0.0.1:18810";
const BRIDGE_EXT_PORT = 18810;
const BRIDGE_HTTP_PORT = 18811;
const BEACON_PORT = 18990;
const BEACON_URL = `http://127.0.0.1:${BEACON_PORT}`;
const MCP_URL = `http://127.0.0.1:${BRIDGE_HTTP_PORT}/mcp`;

/** The same deadlines as the Firefox run, with the same 4 s measurement behind them. */
const BRIDGE_UP_TIMEOUT_MS = 20_000;
const CONNECT_TIMEOUT_MS = 90_000;
const BEACON_TIMEOUT_MS = 30_000;
const MCP_CALL_TIMEOUT_MS = 30_000;
const BEACON_UP_TIMEOUT_MS = 10_000;
const POLL_MS = 100;
const STOP_GRACE_MS = 3_000;

const LINUX_TARGET = "x86_64-unknown-linux-musl";

/** In order: what a runner and a desktop actually install. */
const CHROMIUM_CANDIDATES = ["chromium", "chromium-browser", "google-chrome", "microsoft-edge"];

class E2eError extends Error {}

function fail(message) {
  throw new E2eError(message);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function readIfExists(file) {
  return existsSync(file) ? readFileSync(file, "utf8") : "";
}

function tail(text, lines = 10) {
  const all = text.trimEnd().split("\n");
  return all.slice(Math.max(0, all.length - lines)).join("\n");
}

/**
 * The head *and* the tail of a log, because the reason sits at the top.
 *
 * Measured 2026-12-11: the `e2e-chromium` job failed with a Chromium crash whose
 * Breakpad register dump filled the last ten lines — the signal and the sentence
 * naming the cause are the first ones, and the old `tail`-only message threw them
 * away. A browser that starts fine writes six lines here, so the head is cheap.
 */
function headAndTail(text, headLines = 20, tailLines = 5) {
  const all = text.trimEnd().split("\n");
  if (all.length <= headLines + tailLines) return all.join("\n");
  const head = all.slice(0, headLines).join("\n");
  const rest = all.slice(Math.max(headLines, all.length - tailLines)).join("\n");
  return `${head}\n… ${all.length - headLines - tailLines} lines omitted …\n${rest}`;
}

function parseArgs(argv) {
  const options = { keep: false, selfCheck: false, source: DEFAULT_SOURCE };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    const value = argv[index + 1];
    switch (argument) {
      case "--keep":
        options.keep = true;
        break;
      case "--self-check":
        options.selfCheck = true;
        break;
      case "--source":
        if (!value) fail("--source needs a directory");
        options.source = path.resolve(value);
        index += 1;
        break;
      case "--help":
        options.help = true;
        break;
      default:
        fail(`unknown argument: ${argument}`);
    }
  }
  return options;
}

function usage() {
  return (
    "usage: node scripts/e2e/chromium-run.mjs [--keep]\n" +
    "       node scripts/e2e/chromium-run.mjs --self-check [--source <dir>]\n\n" +
    "Runs the flow of docs/75: bridge, beacon, Chromium with the patched copy, MCP\n" +
    "calls, a click the page proves, and one screenshot.\n" +
    "  --keep          leave the processes running and name the work directory\n" +
    "  --self-check    only count the four seam anchors; no process, no port, no browser\n" +
    "  --source <dir>  the extension folder for --self-check (default: chromium/)\n\n" +
    "Environment: E2E_BINARY, E2E_CHROMIUM, E2E_CHROMIUM_WORK, E2E_TOKEN_FILE.\n"
  );
}

/** `E2E_BINARY` wins, otherwise the release binary of this platform's target. */
function resolveBinary() {
  const configured = process.env.E2E_BINARY;
  if (configured) {
    const resolved = path.resolve(configured);
    if (!existsSync(resolved)) fail(`no binary at ${resolved} (E2E_BINARY)`);
    return resolved;
  }
  const binary = path.join(REPO_ROOT, "bridge-rs", "target", LINUX_TARGET, "release", "browser-control-bridge");
  if (!existsSync(binary)) {
    fail(
      `no binary at ${binary}\n` +
        `build it with: cargo build --release --manifest-path bridge-rs/Cargo.toml --target ${LINUX_TARGET}\n` +
        "or name one with E2E_BINARY=<path>",
    );
  }
  return binary;
}

/** A 64-hex token in a file; `E2E_TOKEN_FILE` names it, otherwise it is created. */
function ensureToken(workDir) {
  const configured = process.env.E2E_TOKEN_FILE;
  const file = configured ? path.resolve(configured) : path.join(workDir, "token");
  if (existsSync(file)) {
    const token = readFileSync(file, "utf8").trim();
    if (!/^[0-9a-f]{64}$/i.test(token)) fail(`${file} does not hold a 64-character hex token`);
    return { file, token };
  }
  const token = randomBytes(32).toString("hex");
  writeFileSync(file, `${token}\n`, { mode: 0o600 });
  return { file, token };
}

/**
 * The work directory: `E2E_CHROMIUM_WORK` if named, else a fresh one under `$HOME`.
 *
 * `os.homedir()` and not `os.tmpdir()`: a snap Chromium cannot read `/tmp`, and the
 * extension copy is loaded from here.
 */
function createWorkDir() {
  const configured = process.env.E2E_CHROMIUM_WORK;
  if (configured) {
    const directory = path.resolve(configured);
    mkdirSync(directory, { recursive: true });
    return { directory, named: true };
  }
  return { directory: mkdtempSync(path.join(os.homedir(), "browser-control-chromium-e2e-")), named: false };
}

/**
 * Fails at once when something is already listening, instead of waiting 20 s for a log
 * line that cannot come — a second E2E run is the usual cause.
 */
function assertPortFree(port, what) {
  return new Promise((resolve, reject) => {
    const socket = net.connect({ host: "127.0.0.1", port });
    socket.setTimeout(1_000);
    socket.once("connect", () => {
      socket.destroy();
      reject(new E2eError(`${what}: port ${port} is already in use — stop the other E2E run first`));
    });
    socket.once("timeout", () => {
      socket.destroy();
      resolve();
    });
    socket.once("error", () => {
      socket.destroy();
      resolve();
    });
  });
}

function startBridge({ binary, tokenFile, logFile }) {
  const out = openSync(logFile, "a");
  const child = spawn(binary, ["--http"], {
    cwd: REPO_ROOT,
    env: {
      ...process.env,
      BC_BIND: BRIDGE_BIND,
      BC_HTTP_PORT: String(BRIDGE_HTTP_PORT),
      BC_TOKEN_FILE: tokenFile,
    },
    // stdin on `ignore`, never a pipe: a pipe EOF ends the bridge with exit 0
    // (`docs/38`, stage 2f) and the test would then hunt a failure that is not there.
    stdio: ["ignore", out, out],
    detached: true,
  });
  closeSync(out);
  process.stdout.write(`e2e: bridge pid=${child.pid} ${BRIDGE_BIND} + :${BRIDGE_HTTP_PORT}\n`);
  return child;
}

function startBeacon({ logFile }) {
  const out = openSync(logFile, "a");
  const child = spawn(process.execPath, [BEACON_SCRIPT, "--port", String(BEACON_PORT)], {
    cwd: REPO_ROOT,
    env: { ...process.env, E2E_BEACON_MODE: process.env.E2E_BEACON_MODE ?? "ok" },
    stdio: ["ignore", out, out],
    detached: true,
  });
  closeSync(out);
  process.stdout.write(`e2e: beacon pid=${child.pid} port=${BEACON_PORT}\n`);
  return child;
}

/** `E2E_CHROMIUM`, else the first candidate `command -v` finds. */
function resolveChromium() {
  const configured = process.env.E2E_CHROMIUM;
  if (configured) {
    const resolved = path.resolve(configured);
    if (!existsSync(resolved)) fail(`no chromium at ${resolved} (E2E_CHROMIUM)`);
    return resolved;
  }
  for (const candidate of CHROMIUM_CANDIDATES) {
    const probe = probeCommand(candidate);
    if (probe) return probe;
  }
  fail(
    `no chromium — tried ${CHROMIUM_CANDIDATES.join(", ")}\n` +
      "install one or point E2E_CHROMIUM at a binary",
  );
}

/** `command -v` through a POSIX shell: it is a builtin, so there is nothing to spawn directly. */
function probeCommand(name) {
  const result = spawnSync("sh", ["-c", `command -v ${name}`], { encoding: "utf8" });
  const first = (result.stdout ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)[0];
  return result.status === 0 && first ? first : null;
}

function startChromium({ binary, extensionDir, profileDir, logFile }) {
  const args = [
    // Without this switch a Chromium 137+ ignores `--load-extension` and the service
    // worker never boots (`docs/75`, `## What could go wrong`).
    "--disable-features=DisableLoadExtensionCommandLineSwitch",
    `--disable-extensions-except=${extensionDir}`,
    `--load-extension=${extensionDir}`,
    `--user-data-dir=${profileDir}`,
    // Measured 2026-11-27: without it a snap Chromium 157 answers
    // `screenshot_failed: image readback failed` under `--headless=new`, with it the
    // capture returns a PNG (780×493, 3 899 bytes). The one number this run exists for.
    "--disable-gpu",
    // Measured 2026-12-11 in the CI job: Chromium 158 on the `ubuntu-24.04` runner dies
    // at startup with
    //   FATAL:zygote_host_impl_linux.cc:144] No usable sandbox! If you are running on
    //   Ubuntu 23.10+ … that has disabled unprivileged user namespaces with AppArmor …
    // `--no-sandbox` is the workaround that sentence names. It belongs to a throwaway
    // profile that loads one extension and nothing else, so the sandbox buys nothing
    // here; on Windows and macOS the flag is not added.
    ...(process.platform === "linux" ? ["--no-sandbox"] : []),
    "--no-first-run",
    "--no-default-browser-check",
    "--headless=new",
    "about:blank",
  ];
  const out = openSync(logFile, "a");
  const child = spawn(binary, args, {
    cwd: REPO_ROOT,
    stdio: ["ignore", out, out],
    detached: true,
  });
  closeSync(out);
  process.stdout.write(`e2e: chromium pid=${child.pid} ${binary} --headless=new\n`);
  return child;
}

/**
 * Waits until every needle is in the log; a child that already exited fails on the spot
 * with its log, so a port clash does not cost the whole deadline.
 */
async function waitForLog({ logFile, needles, timeoutMs, what, child }) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const text = readIfExists(logFile);
    if (needles.every((needle) => text.includes(needle))) return text;
    if (child && child.exitCode !== null) {
      fail(
        `${what} — the process exited with ${child.exitCode}\n` +
          `--- ${path.basename(logFile)} (head and tail) ---\n${headAndTail(text)}`,
      );
    }
    await sleep(POLL_MS);
  }
  fail(
    `${what} — no ${needles.map((needle) => `"${needle}"`).join(" and ")} in ` +
      `${logFile} within ${Math.round(timeoutMs / 1000)} s\n` +
      `--- ${path.basename(logFile)} (head and tail) ---\n${headAndTail(readIfExists(logFile))}`,
  );
}

async function waitForBeaconUp({ timeoutMs = BEACON_UP_TIMEOUT_MS } = {}) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${BEACON_URL}/state`);
      if (response.ok) return;
    } catch {
      // Not listening yet; the child prints its line a moment before the bind.
    }
    await sleep(POLL_MS);
  }
  fail(`the beacon did not answer on ${BEACON_URL}/state`);
}

/**
 * One MCP call, with the header and the JSON-RPC envelope.
 *
 * A tool that refuses is **not** a JSON-RPC error: the bridge answers `content` with
 * `isError: true` and one readable sentence (`tools.rs`, `tool_error`). Both shapes are
 * failures here, and both quote the sentence.
 */
async function mcpCall({ token, name, args = {} }) {
  const body = JSON.stringify({
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name, arguments: args },
  });
  let response;
  try {
    response = await fetch(MCP_URL, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body,
      signal: AbortSignal.timeout(MCP_CALL_TIMEOUT_MS),
    });
  } catch (error) {
    fail(`${name}: POST ${MCP_URL} failed: ${error.message}`);
  }
  const text = await response.text();
  if (!response.ok) fail(`${name}: POST ${MCP_URL} answered ${response.status}: ${text.slice(0, 300)}`);
  let message;
  try {
    message = JSON.parse(text);
  } catch {
    fail(`${name}: POST ${MCP_URL} answered no JSON: ${text.slice(0, 300)}`);
  }
  if (message.error) fail(`${name} failed: ${message.error.message ?? JSON.stringify(message.error)}`);
  const result = message.result;
  if (!result) fail(`${name}: the answer carries no result`);
  if (result.isError === true) {
    const sentence = result.content?.find?.((block) => block.type === "text")?.text ?? "(no sentence)";
    fail(`${name} refused: ${sentence}`);
  }
  return result;
}

/** The JSON of the first text block — what every tool answers as its main payload. */
function answerOf(result, name) {
  const text = result.content?.find?.((block) => block.type === "text")?.text;
  if (!text) fail(`${name}: the answer carries no text block`);
  try {
    return JSON.parse(text);
  } catch {
    fail(`${name}: the text block is no JSON: ${text.slice(0, 300)}`);
  }
}

/** A hit only counts when the beacon answered 204; `want` is what the run expects. */
async function waitForHits({ want, timeoutMs }) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${BEACON_URL}/state`);
      if (response.ok) {
        const state = await response.json();
        if (state.hits >= want) return state;
      }
    } catch {
      // A beacon that is up but silent answers `hits: 0`.
    }
    await sleep(POLL_MS);
  }
  fail(`/state did not report ${want} hits within ${Math.round(timeoutMs / 1000)} s — the page did not phone home`);
}

/**
 * Stops one process by the PID it was started with, as a **group**: headless Chromium
 * forks zygote and renderer children, and a bare PID kill orphans them.
 */
async function stopProcess({ name, pid }) {
  if (!pid) return;
  const signal = (name_) => {
    try {
      process.kill(-pid, name_);
      return true;
    } catch {
      return false;
    }
  };
  if (!signal("SIGTERM")) {
    process.stdout.write(`cleanup: ${name} pid=${pid} (already gone)\n`);
    return;
  }
  const deadline = Date.now() + STOP_GRACE_MS;
  while (Date.now() < deadline) {
    try {
      process.kill(-pid, 0);
    } catch {
      process.stdout.write(`cleanup: ${name} pid=${pid}\n`);
      return;
    }
    await sleep(POLL_MS);
  }
  signal("SIGKILL");
  process.stdout.write(`cleanup: ${name} pid=${pid} (killed)\n`);
}

/** One stack of cleanups, run in reverse start order: the browser goes down first. */
function createCleanupStack() {
  const steps = [];
  return {
    push(step) {
      steps.push(step);
    },
    async run() {
      for (const step of steps.reverse()) {
        try {
          await step();
        } catch (error) {
          process.stderr.write(`cleanup: ${error.message}\n`);
        }
      }
    },
  };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    process.stdout.write(usage());
    return;
  }

  // Criterion 1 and 4 of docs/75: only the four anchors, no port, no binary, no browser.
  if (options.selfCheck) {
    const counts = checkChromiumSeams(options.source);
    process.stdout.write(
      `seams ok: endpoint=${counts.endpoint} token=${counts.token} state=${counts.state} ` +
        `screenshot=${counts.screenshot} in ${options.source}\n`,
    );
    return;
  }

  if (process.platform === "win32") {
    fail("this run is POSIX-only — the Firefox E2E covers Windows (docs/75, ## Non-goals)");
  }

  const work = createWorkDir();
  const workDir = work.directory;
  const cleanup = createCleanupStack();
  // Named outside the try block: a failure has to be able to quote the logs before the
  // work directory goes away with them.
  let bridgeLog = null;
  let chromiumLog = null;
  try {
    // 1. Nothing may already be listening on the three ports of this run.
    await assertPortFree(BRIDGE_EXT_PORT, "the bridge");
    await assertPortFree(BRIDGE_HTTP_PORT, "the bridge");
    await assertPortFree(BEACON_PORT, "the beacon");

    // 2. Binary, token, test copy. The binary is made executable right away, where it is
    // resolved: an `E2E_BINARY` out of a zip or an artifact has no owner's bit.
    const binary = ensureExecutable(resolveBinary());
    process.stdout.write(`e2e: binary ${binary}\n`);
    const token = ensureToken(workDir);

    const extensionDir = path.join(workDir, "ext");
    const seams = buildChromiumExtension({ targetDir: extensionDir, token: token.token });
    process.stdout.write(`e2e: test copy ${extensionDir} (seams ${JSON.stringify(seams.counts)})\n`);

    bridgeLog = path.join(workDir, "bridge.log");
    const beaconLog = path.join(workDir, "beacon.log");
    chromiumLog = path.join(workDir, "chromium.log");

    // 3. The bridge, on the ports that belong to this run.
    const bridge = startBridge({ binary, tokenFile: token.file, logFile: bridgeLog });
    cleanup.push(() => stopProcess({ name: "bridge", pid: bridge.pid }));
    await waitForLog({
      logFile: bridgeLog,
      needles: [`127.0.0.1:${BRIDGE_EXT_PORT}`, "for POST /mcp"],
      timeoutMs: BRIDGE_UP_TIMEOUT_MS,
      what: "the bridge did not start",
      child: bridge,
    });

    // 4. The beacon, which is what the page phones home to.
    const beacon = startBeacon({ logFile: beaconLog });
    cleanup.push(() => stopProcess({ name: "beacon", pid: beacon.pid }));
    await waitForBeaconUp();

    // 5. The browser, with the patched copy loaded.
    const chromium = resolveChromium();
    const profileDir = path.join(workDir, "profile");
    const browser = startChromium({ binary: chromium, extensionDir, profileDir, logFile: chromiumLog });
    cleanup.push(() => stopProcess({ name: "chromium", pid: browser.pid }));

    // 6. The extension has to dial in. 90 s is 22 × the measured 4 s (`docs/40`).
    await waitForLog({
      logFile: bridgeLog,
      needles: ["extension connected"],
      timeoutMs: CONNECT_TIMEOUT_MS,
      what: "the extension did not connect",
    });
    process.stdout.write("e2e: extension connected\n");

    // 7. Hit 1: opening the page loads it, and the load phones home.
    const opened = answerOf(
      await mcpCall({ token: token.token, name: "browser_open_tab", args: { url: `${BEACON_URL}/page` } }),
      "browser_open_tab",
    );
    process.stdout.write(`e2e: browser_open_tab tab=${opened.tabId ?? "?"} url=${BEACON_URL}/page\n`);
    await waitForHits({ want: 1, timeoutMs: BEACON_TIMEOUT_MS });

    // 8. The page is readable, and it is our page.
    const page = answerOf(await mcpCall({ token: token.token, name: "browser_read" }), "browser_read");
    if (!String(page.text ?? "").includes("beacon")) {
      fail(`browser_read did not return the beacon page: ${String(page.text ?? "").slice(0, 200)}`);
    }
    process.stdout.write(`e2e: browser_read chars=${page.chars ?? "?"} via=${page.via ?? "?"}\n`);

    // 9. The click — and hit 2, which the **page** reports, not the answer.
    const clicked = answerOf(
      await mcpCall({ token: token.token, name: "browser_click", args: { selector: "#again" } }),
      "browser_click",
    );
    // `clicked` names the target it touched (`button#again`), it is not a boolean — the
    // field is the Firefox contract and `docs/56` put `scrolled` directly behind it.
    if (typeof clicked.clicked !== "string" || clicked.clicked === "") {
      fail(`browser_click did not name the target it clicked: ${JSON.stringify(clicked.clicked)}`);
    }
    process.stdout.write(`e2e: browser_click clicked=${clicked.clicked}\n`);

    const state = await waitForHits({ want: 2, timeoutMs: BEACON_TIMEOUT_MS });
    process.stdout.write(`e2e: hits=${state.hits}\n`);

    // 10. The one unmeasured number: a picture from captureVisibleTab under --headless=new.
    const shot = answerOf(
      await mcpCall({ token: token.token, name: "browser_screenshot" }),
      "browser_screenshot",
    );
    if (!(shot.bytes > 0)) fail(`browser_screenshot answered bytes=${shot.bytes} — no picture came back`);
    process.stdout.write(`e2e: screenshot bytes=${shot.bytes} format=${shot.format} ${shot.width}x${shot.height}\n`);

    process.stdout.write("e2e: ok\n");
  } catch (error) {
    // The bridge log is where "the extension never dialled in" is decided; the browser
    // log is where a refused load says why. Both belong to a red run.
    if (bridgeLog) {
      process.stderr.write(`--- bridge.log (head and tail) ---\n${headAndTail(readIfExists(bridgeLog))}\n`);
    }
    if (chromiumLog) {
      process.stderr.write(`--- chromium.log (head and tail) ---\n${headAndTail(readIfExists(chromiumLog))}\n`);
    }
    throw error;
  } finally {
    // Processes go unless `--keep` asks otherwise. The **directory** stays when the
    // operator named it: deleting a path they chose is worse than a leftover profile,
    // and the token in it is the one they keep anyway.
    if (options.keep) {
      process.stdout.write(`e2e: --keep, leaving everything at ${workDir}\n`);
    } else {
      await cleanup.run();
      if (work.named) {
        process.stdout.write(`e2e: E2E_CHROMIUM_WORK, the directory stays at ${workDir}\n`);
      } else {
        rmSync(workDir, { recursive: true, force: true });
      }
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    process.stderr.write(`e2e: ${error.message}\n`);
    process.exitCode = 1;
  });
}
