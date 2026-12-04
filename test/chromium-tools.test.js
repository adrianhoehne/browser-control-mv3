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

import { PROTOCOL, agentTab, settle, startBridge } from "./chromium-harness.js";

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

/* ------------------------------------------------- the scripted page (spec 73) */

const PAGE_URL = "https://example.com/page";
const PAGE_TITLE = "Example";
const NAVIGATED_URL = "https://example.org/";
const NEW_TAB_ID = 8;

/** The page's answers, one op each: the shape the real page agent answers with. */
function pageAnswer(op, args) {
  if (op === "settle") return { settled: true, waitedMs: 7 };
  if (op === "inventory") return { href: PAGE_URL, top: true };
  if (op === "read") {
    return {
      url: PAGE_URL,
      title: PAGE_TITLE,
      text: "Hello world",
      offset: args.offset ?? 0,
      chars: 11,
      totalChars: 11,
      truncated: false,
      via: "innerText",
      mode: args.mode ?? "text",
      // The two fields article mode adds, and *only* article mode: in text mode their
      // absence is the contract.
      ...(args.mode === "article" ? { root: "main", fellBack: false } : {}),
    };
  }
  if (op === "click") return { outcome: "clicked", clicked: "a#go", scrolled: false };
  if (op === "type") return { outcome: "typed", typed: "input#q", submitted: args.request.submit };
  if (op === "inspect") {
    return {
      outcome: "ok",
      url: PAGE_URL,
      title: PAGE_TITLE,
      count: 1,
      truncated: false,
      elements: [
        {
          index: 0,
          selector: "a#go",
          tag: "a",
          id: "go",
          classes: [],
          text: "Go",
          href: PAGE_URL,
          ariaLabel: null,
          visible: true,
          offscreen: false,
          disabled: false,
          rect: { x: 0, y: 0, width: 10, height: 10 },
        },
      ],
    };
  }
  if (op === "transcriptGate") return { outcome: "ok", visibilityState: "visible" };
  // The player's menu, as the page agent answers it: without an active subtitle track the
  // list carries no row whose value is a track name (spec 79).
  if (op === "transcriptMenu") return { outcome: "no_row" };
  if (op === "transcriptCaption") {
    return {
      outcome: "caption",
      deliveredLanguage: "en",
      segments: [{ time: 1, timeText: "0:01", text: "hi" }],
      totalChars: 2,
      chars: 2,
      offset: 0,
      truncated: false,
    };
  }
  return undefined;
}

/** The player model behind the MAIN-world read of the transcript. */
const PLAYER_RESPONSE = {
  captions: {
    playerCaptionsTracklistRenderer: {
      captionTracks: [{ languageCode: "en", vssId: ".en", name: { simpleText: "English" }, kind: "" }],
      audioTracks: [{ audioTrackId: "en-US.4", defaultCaptionTrackIndex: 0 }],
    },
  },
};

/** One agent tab in one focused window, all three switches on. */
const rigOptions = {
  storage: { agentTabIds: [7], allowEval: true, allowScreenshot: true, allowPasswordFields: true },
  windows: [{ id: 1, focused: true, tabs: [agentTab({ id: 7, url: PAGE_URL, title: PAGE_TITLE })] }],
  page: { 7: { answer: pageAnswer } },
  capture: { window: { ytInitialPlayerResponse: PLAYER_RESPONSE } },
};

/**
 * The call of each tool: its wire parameters, and what the case has to drive because the
 * browser would do it — a load that finishes, a timer that runs out, a request the player
 * made.
 */
const TOOL_CALLS = {
  status: {},
  navigate: {
    params: { url: NAVIGATED_URL },
    drive: async (rig) => {
      await settle(4);
      rig.markTabLoaded(7, { url: NAVIGATED_URL, title: "Other" });
    },
  },
  open_tab: {
    params: { url: NAVIGATED_URL },
    drive: async (rig) => {
      await settle(4);
      rig.markTabLoaded(NEW_TAB_ID, { url: NAVIGATED_URL, title: "Other" });
    },
  },
  close_tab: { params: { tab: 7 } },
  focus: { params: { tab: 7 } },
  read: { params: { tab: 7, mode: "article" } },
  click: { params: { tab: 7, selector: "a#go" } },
  type: {
    params: { tab: 7, selector: "input#q", text: "hello", submit: true },
    // The 300 ms window of `type` is the one wait that is a timer, not a page answer.
    drive: async (rig) => {
      await settle(4);
      rig.clock.fireAll();
    },
  },
  inspect: { params: { tab: 7, selector: "a" } },
  frames: { params: { tab: 7 } },
  eval: { params: { tab: 7, code: "return 42" } },
  screenshot: { params: { tab: 7 } },
  transcript: {
    params: { tab: 7, offset: 0, maxChars: 100 },
    // The address of the track file is observed, never read out of the page (spec 34).
    drive: async (rig) => {
      rig.emitWebRequest({
        tabId: 7,
        url: "https://www.youtube.com/api/timedtext?lang=en&kind=&v=abc&signature=x",
      });
      await settle(4);
    },
  },
};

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

/* ------------------------------------------------- the answer fields (spec 73) */

const HELP_CONTRACT_RS = readFileSync(
  new URL("../bridge-rs/tests/help_contract.rs", import.meta.url),
  "utf8",
);

/**
 * The fields each tool answers, read out of the Rust guard at test time.
 *
 * A hand-written copy is what this comparison exists to prevent: it would stay green while
 * the bridge's answer grew a field, and the manual the agent reads would describe a shape
 * that no longer exists. Both tables are read — the five pinned ones and the nine measured
 * ones — and nested names are flattened exactly as `help_contract.rs` writes them.
 */
function expectedReturnsOf(rust) {
  const lists = new Map();
  const tablePattern = /const (?:EXPECTED|MEASURED)_RETURNS: \[\(&str, &\[&str\]\); \d+\] = \[([\s\S]*?)\n\];/g;
  for (const table of rust.matchAll(tablePattern)) {
    for (const entry of table[1].matchAll(/\(\s*"(browser_[a-z_]+)",\s*&\[([\s\S]*?)\]\s*,?\s*\)/g)) {
      const names = [...entry[2].matchAll(/"([^"]+)"/g)].map((match) => match[1]);
      lists.set(entry[1], names);
    }
  }
  return lists;
}

/**
 * Every key name of an answer, nested ones included, once each and sorted.
 *
 * A record is walked into, a value object is not: `rect` is one field of an `elements`
 * entry in `help_contract.rs`, and its four numbers are not four more names. The stop set
 * says which objects are leaves — a second rule would be a second answer to "what is a
 * field".
 */
const VALUE_OBJECTS = new Set(["rect"]);

function wireFieldsOf(value, into = new Set()) {
  if (Array.isArray(value)) {
    for (const entry of value) wireFieldsOf(entry, into);
    return into;
  }
  if (value !== null && typeof value === "object") {
    for (const [key, entry] of Object.entries(value)) {
      into.add(key);
      if (VALUE_OBJECTS.has(key)) continue;
      wireFieldsOf(entry, into);
    }
  }
  return into;
}

const expectedReturns = expectedReturnsOf(HELP_CONTRACT_RS);

/**
 * The answer one tool gives on the scripted page, as one case per tool.
 *
 * Every rig is fresh: `close_tab` removes the agent tab and `open_tab` adds one, so a
 * shared rig would make each case depend on the order of the others.
 */
async function answerOfTool(name) {
  const rig = await startBridge(rigOptions);
  rig.setPageWorld({ url: PAGE_URL, title: PAGE_TITLE });
  const { params, drive } = TOOL_CALLS[name];
  const pending = rig.ask(PROTOCOL.METHODS[name.toUpperCase()], params);
  if (drive !== undefined) await drive(rig);
  await settle(8);
  return pending;
}

test("chromiumAnswerFields_shouldCoverEveryToolTheRustGuardNames", () => {
  // GIVEN the fourteen names the guard pins,
  const pinned = [...expectedReturns.keys()].sort();

  // WHEN we look at the cases below,
  const covered = [...Object.keys(TOOL_CALLS).map((name) => `browser_${name}`), "browser_help"].sort();

  // THEN the two lists are the same fourteen: a tool without a case here is a tool whose
  // answer shape nobody checks.
  assert.deepStrictEqual(covered, pinned);
  assert.equal(expectedReturns.size, 14);
});

for (const name of Object.keys(TOOL_CALLS)) {
  const caseName = `chromiumAnswerFields_browser_${name}_shouldMatchTheRustFieldList`;
  test(caseName, async () => {
    // GIVEN the scripted page and the tool's case,
    const answer = await answerOfTool(name);

    // WHEN the tool answers,
    assert.equal(answer.ok, true, `${name} answered ${JSON.stringify(answer.error)}`);

    // THEN its fields are the guard's fields — flattened and sorted on both sides, because
    // `help_contract.rs` writes the bare names and `Object.keys` reports the wire's order.
    // One field is not compared: `base64` is the picture itself, and the bridge lifts it
    // into the MCP image block instead of listing it as a field.
    const { base64, ...rest } = answer.result;
    const actual = [...wireFieldsOf(rest)].sort();
    const expected = [...new Set(expectedReturns.get(`browser_${name}`))].sort();
    assert.deepStrictEqual(actual, expected);
    if (name !== "screenshot") assert.equal(base64, undefined, "no other tool carries a picture");
  });
}

test("chromiumAnswerFields_browser_help_shouldStayTheBridgesJob", async () => {
  // GIVEN the guard's list for `browser_help`, which is empty on purpose: the bridge answers
  // a markdown manual, so there is no `Object.keys` to read,
  assert.deepStrictEqual(expectedReturns.get("browser_help"), []);

  // WHEN we ask the client for that method,
  const rig = await startBridge(rigOptions);
  const answer = await rig.ask("help");

  // THEN it has no handler — the name is not in the client's table, and the answer is the
  // fallback every unsent name gets, so the client can never claim a manual of its own:
  assert.equal(Object.values(BC_PROTOCOL.METHODS).includes("help"), false);
  assert.equal(answer.ok, false);
  assert.equal(answer.error.code, "unsupported_method");
});

/* ----------------------------------- the message without a subtitle track (spec 79) */

test("chromiumTranscript_withoutASubtitleTrack_shouldNameTheNextStep", async () => {
  // GIVEN the scripted watch page, whose menu lists no track row,
  const rig = await startBridge(rigOptions);
  rig.setPageWorld({ url: PAGE_URL, title: PAGE_TITLE });
  // ... and no `api/timedtext` request is driven: the first look at the resource list then
  // finds no address, which is exactly the way into the menu. Driving one would let the
  // caption answer the call and the menu branch would never be reached.
  const pending = rig.ask(PROTOCOL.METHODS.TRANSCRIPT, TOOL_CALLS.transcript.params);
  await settle(12);

  // WHEN the tool answers,
  const answer = await pending;

  // THEN the refusal carries both sentences, in this order: the row was not found, *then*
  // what the caller does about it. Written as one whole string, because a partial match
  // would pass on either half alone,
  assert.equal(answer.ok, false);
  assert.equal(answer.error.code, "transcript_failed");
  assert.equal(
    answer.error.message,
    "The track row in the player's settings menu was not found.\n" +
      "Turn subtitles on in the player, then try again.",
  );
});
