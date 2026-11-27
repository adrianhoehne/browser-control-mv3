/**
 * The parity yardstick (spec 72, stage 2): before a single Chromium tool exists, the
 * names and the wire methods it will answer are held against the bridge.
 *
 * Both reference lists are read out of the Rust sources at test time — never copied as
 * a literal. A hand-written copy is the failure this file exists to prevent: it would
 * stay green while a tool was renamed on the server, and the extension would answer
 * `unsupported_method` to a name the agent can see in its own tool list.
 *
 * Compared is Chromium JavaScript against Rust text. The Firefox client is
 * deliberately not involved: the two clients share no code (goal 3), so a comparison
 * through the Firefox files would prove the wrong thing twice.
 *
 * What is *not* checked here: the answer fields of each tool. Those grow with every
 * stage of `docs/73-chromium-werkzeuge.md`, together with a `chromiumAnswerFields_*`
 * case per tool; `browser_help` has no handler of its own — the bridge answers it —
 * so it appears as a name and nowhere else.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const TOOLS_RS = readFileSync(new URL("../bridge-rs/src/mcp/tools.rs", import.meta.url), "utf8");
const PROTOCOL_RS = readFileSync(
  new URL("../bridge-rs/src/protocol.rs", import.meta.url),
  "utf8",
);
const PROTOCOL_SOURCE = readFileSync(
  new URL("../chromium/protocol.js", import.meta.url),
  "utf8",
);

// `protocol.js` is a classic script (no `import`/`export`), so it is run the way the
// service worker will run it: in a context of its own, and read back off `globalThis`.
const protocolContext = vm.createContext({});
vm.runInContext(PROTOCOL_SOURCE, protocolContext, { filename: "chromium/protocol.js" });
const BC_PROTOCOL = protocolContext.BC_PROTOCOL;

/**
 * The tool names the bridge declares: the `BROWSER_*` string constants of `tools.rs`.
 *
 * Read from the declarations, not from the doc comments — the comments name tools too,
 * and a match there would hide a missing constant.
 */
function toolNamesOf(rust) {
  return [...rust.matchAll(/pub const BROWSER_[A-Z0-9_]+:\s*&str\s*=\s*"([^"]+)";/g)].map(
    (match) => match[1],
  );
}

/**
 * The wire methods of the `methods` group in `protocol.rs`, in declaration order.
 *
 * The group is the whole contract between client and bridge: a method listed here and
 * missing in the client is a tool the agent can call and that fails at runtime.
 */
function wireMethodsOf(rust) {
  const group = rust.match(/group methods as METHODS \{([\s\S]*?)\n\s*\}/);
  assert.notEqual(group, null, "protocol.rs must carry a `methods` group");
  return [...group[1].matchAll(/[A-Z0-9_]+:\s*&str\s*=\s*"([^"]+)"/g)].map((match) => match[1]);
}

test("chromiumToolNames_shouldNameTheFourteenToolsOfTheBridge", () => {
  // GIVEN the fourteen names the bridge declares, as the agent sees them in its tool
  // list,
  const declared = toolNamesOf(TOOLS_RS);
  assert.equal(declared.length, 14, "the bridge has fourteen tools");

  // WHEN we derive the names the Chromium client has to answer from its own method
  // table — one `browser_<method>` per wire method, plus `browser_help`, which the
  // bridge answers itself and no client handles,
  const derived = [
    ...Object.values(BC_PROTOCOL.METHODS).map((method) => `browser_${method}`),
    "browser_help",
  ].sort();

  // THEN the two lists are the same fourteen names. Sorted on both sides: the order of
  // a Rust const block and the order of a tool list are not the contract, the set is:
  assert.deepStrictEqual(derived, [...declared].sort());

  // ... and `browser_help` is a name without a wire method of its own — should someone
  // ever add a `help` method to the client, this line says it was not the plan:
  assert.equal(
    Object.values(BC_PROTOCOL.METHODS).includes("help"),
    false,
    "browser_help stays the bridge's job; no client gets a fourteenth handler",
  );
});

test("chromiumMethods_shouldBeTheThirteenWireMethodsOfTheBridge", () => {
  // GIVEN the methods group of `protocol.rs`,
  const declared = wireMethodsOf(PROTOCOL_RS);

  // WHEN we read the client's own table,
  const copied = Object.values(BC_PROTOCOL.METHODS);

  // THEN it carries the same thirteen values in the same order — a missing method is a
  // tool that answers `unsupported_method`, an extra one is a name the bridge will never
  // send:
  assert.equal(declared.length, 13);
  assert.deepStrictEqual(copied, declared);

  // ... and the counter is not the only promise: the protocol version the client
  // announces is the bridge's, or the `welcome` never comes. Read from the flat
  // `VERSION` declaration, whose Rust type is deliberately not pinned here:
  const version = PROTOCOL_RS.match(/\bVERSION:\s*u\d+\s*=\s*(\d+);/);
  assert.notEqual(version, null, "protocol.rs must declare VERSION");
  assert.equal(BC_PROTOCOL.VERSION, Number(version[1]));
});
