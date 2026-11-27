/**
 * The injection seam of the Chromium bridge page (spec 73, stage 5).
 *
 * Three things are proven here and nowhere else: the page agent arrives as a *file* in the
 * isolated world, one call waits for one answer per frame — the frame id comes back over
 * the channel (`sender.frameId`), never from the injection — and the ported agent runs: a
 * realm with nothing but `chrome.runtime` and the page's globals is enough for it.
 *
 * The page behind the frames is scripted (`startBridge`), so the first two cases decide
 * the seam, not the DOM. `chromium/page-agent.js` is the ported Firefox agent; that it is
 * a file on disk with exactly two `chrome.runtime` lines is asserted here as well.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

import { PROTOCOL, agentTab, settle, startBridge } from "./chromium-harness.js";

const PAGE_URL = "https://example.com/page";
const PAGE_AGENT_SOURCE = readFileSync(
  new URL("../chromium/page-agent.js", import.meta.url),
  "utf8",
);

function rigOptions(answer) {
  return {
    storage: { agentTabIds: [7] },
    windows: [{ id: 1, focused: true, tabs: [agentTab({ id: 7, url: PAGE_URL, title: "Example" })] }],
    page: { 7: { answer } },
  };
}

test("chromiumInjection_shouldInjectThePageAgentFileIntoTheIsolatedWorld", async () => {
  // GIVEN an agent tab whose page answers a read,
  const rig = await startBridge(
    rigOptions((op) =>
      op === "settle"
        ? { settled: true, waitedMs: 3 }
        : {
            url: PAGE_URL,
            title: "Example",
            text: "Hello",
            offset: 0,
            chars: 5,
            totalChars: 5,
            truncated: false,
            via: "innerText",
            mode: "text",
          },
    ),
  );

  // WHEN the tool asks the page,
  const pending = rig.ask(PROTOCOL.METHODS.READ, { tab: 7 });
  await settle(10);
  const answer = await pending;
  assert.equal(answer.ok, true);
  assert.equal(answer.result.text, "Hello");

  // THEN the agent arrived as a file, in the isolated world: `files` and no `world` — the
  // isolated world is what Chromium uses when `world` is absent, and a `func` here would
  // be source text on the wire instead of the one file the manifest exposes.
  const injections = rig.executeScriptCalls;
  assert.equal(injections.length, 2, "one injection for the settle, one for the read");
  for (const details of injections) {
    assert.deepEqual([...details.files], ["page-agent.js"]);
    assert.equal(Object.hasOwn(details, "world"), false, "no world: the isolated one is the default");
    assert.equal(Object.hasOwn(details, "func"), false, "a file, not a function");
    assert.equal(Object.hasOwn(details, "args"), false);
    assert.deepEqual({ ...details.target, ...{ frameIds: [...details.target.frameIds] } }, { tabId: 7, frameIds: [0] }, "the main frame alone");
  }

  // ... and the message went to that same frame, not to the tab as a whole: a broadcast
  // would reach frames the injection never touched.
  const deliveries = rig.chromeCalls.filter((call) => call.kind === "tabs.sendMessage");
  assert.equal(deliveries.length, 2);
  for (const delivery of deliveries) {
    assert.deepEqual({ ...delivery.options }, { frameId: 0 });
    assert.notEqual(delivery.message.op, undefined);
  }

  // The file itself: two `chrome.runtime` lines, exactly the two docs/72 exempts.
  assert.equal(PAGE_AGENT_SOURCE.split("\n").length > 2000, true, "the ported agent, not a stub");
  assert.equal((PAGE_AGENT_SOURCE.match(/chrome\.runtime/g) ?? []).length, 2);
  assert.equal((PAGE_AGENT_SOURCE.match(/\bbrowser\s*\./g) ?? []).length, 0);

  // A second injection of the same file in the same frame must not install a second
  // listener: the guard is the first statement, and a duplicate answer would land under a
  // `callId` that already has one.
  assert.match(PAGE_AGENT_SOURCE, /if \(globalThis\.__bcPageAgentReady === true\) return;/);
});

test("chromiumInjection_shouldWaitForOneAnswerPerFrame", async () => {
  // GIVEN a page with three frames, of which the last one is slow,
  let releaseThird = () => {};
  const thirdAnswer = new Promise((resolve) => {
    releaseThird = resolve;
  });
  const rig = await startBridge({
    ...rigOptions((op, args, frameId) => {
      if (op !== "inventory") return undefined;
      if (frameId === 2) return thirdAnswer;
      return { href: `${PAGE_URL}#frame-${frameId}`, top: frameId === 0 };
    }),
  });
  rig.tabById.get(7).frameIds = [0, 1, 2];

  // WHEN the inventory is asked for — a broadcast, so every frame has to speak up,
  const pending = rig.ask(PROTOCOL.METHODS.FRAMES, { tab: 7 });
  await settle(12);
  const answered = rig.sockets.at(-1).sent.filter((frame) => frame.type === PROTOCOL.TYPES.RESPONSE);
  assert.equal(answered.length, 0, "two of three frames are no answer: the call keeps waiting");

  // THEN the third answer ends the wait, and the list carries what every frame said,
  releaseThird({ href: `${PAGE_URL}#frame-2`, top: false });
  await settle(12);
  const answer = await pending;
  assert.equal(answer.ok, true);
  assert.equal(answer.result.count, 3);
  assert.deepEqual(
    answer.result.frames.map((frame) => frame.href),
    [`${PAGE_URL}#frame-0`, `${PAGE_URL}#frame-1`, `${PAGE_URL}#frame-2`],
    "one entry per frame, in the order the frames answered",
  );
  assert.deepEqual(answer.result.frames.map((frame) => frame.top), [true, false, false]);

  // The broadcast is what reached the frames, and the injection addressed all three: a
  // `frameId` option on this path would have left frames 1 and 2 without the op.
  const deliveries = rig.chromeCalls.filter((call) => call.kind === "tabs.sendMessage");
  assert.equal(deliveries.at(-1).options, undefined);
  assert.deepEqual({ ...rig.executeScriptCalls.at(-1).target }, { tabId: 7, allFrames: true });

  // ... and a frame that never answers is the deadline's business, not an idle guess. The
  // same call with one silent frame ends at the injection budget and reports the two that
  // did speak.
  const silent = await startBridge({
    ...rigOptions((op, args, frameId) =>
      op !== "inventory" ? undefined : frameId === 2 ? new Promise(() => {}) : { href: PAGE_URL, top: frameId === 0 },
    ),
  });
  silent.tabById.get(7).frameIds = [0, 1, 2];
  const waiting = silent.ask(PROTOCOL.METHODS.FRAMES, { tab: 7 });
  await settle(12);
  assert.equal(
    silent.sockets.at(-1).sent.filter((frame) => frame.type === PROTOCOL.TYPES.RESPONSE).length,
    0,
    "a frame that never answers is not a frame that said nothing",
  );
  silent.clock.fireAll();
  await settle(12);
  const late = await waiting;
  assert.equal(late.ok, true);
  assert.equal(late.result.count, 2, "the two frames that answered are the inventory");
});

/**
 * Loads the ported page agent the way an injection runs it: as a file, once, in a realm of
 * its own with `chrome.runtime` and the page's globals.
 *
 * Nothing else of the extension is here — the file has to stand on its own, and that is
 * what this rig proves before it proves an answer.
 */
function startPageAgent({ href, topIsSelf = true } = {}) {
  const answers = [];
  const listeners = [];
  const pageWindow = { location: { href } };
  pageWindow.top = topIsSelf ? pageWindow : { location: { href: "https://outer.example/" } };
  const chrome = {
    runtime: {
      onMessage: { addListener: (listener) => listeners.push(listener) },
      sendMessage: async (message) => {
        answers.push(message);
      },
    },
  };
  const context = vm.createContext({
    chrome,
    location: pageWindow.location,
    window: pageWindow,
    document: { title: "" },
    console,
    setTimeout,
    clearTimeout,
  });
  vm.runInContext(PAGE_AGENT_SOURCE, context, { filename: "chromium/page-agent.js" });
  return { answers, listeners, context };
}

test("chromiumPageAgent_shouldAnswerTheInventoryOfItsFrame", async () => {
  // GIVEN the ported agent, injected into a frame that is the top frame,
  const agent = startPageAgent({ href: "https://example.com/page" });

  // WHEN a call of the frame inventory arrives,
  assert.equal(agent.listeners.length, 1, "the file installs exactly one listener");
  agent.listeners[0]({ callId: 7, op: "inventory", args: {} });
  await settle(4);

  // THEN it answers under its own `callId`, as its own message, with the address and
  // `top` — the two fields `frames` is built from.
  assert.equal(agent.answers.length, 1);
  assert.equal(agent.answers[0].callId, 7);
  assert.equal(agent.answers[0].ok, true);
  assert.equal(agent.answers[0].value.href, "https://example.com/page");
  assert.equal(agent.answers[0].value.top, true);

  // A message that is not a call of ours stays unanswered: the answer of an earlier call
  // carries an integer id too, and a listener that answered everything would drown in its
  // own echoes.
  agent.listeners[0]({ type: "bc:connection", connected: true });
  agent.listeners[0]({ op: "inventory" });
  await settle(4);
  assert.equal(agent.answers.length, 1, "nothing answered a message without a callId");

  // An op nobody registered is answered as such instead of being guessed at.
  agent.listeners[0]({ callId: 8, op: "no_such_op" });
  await settle(4);
  assert.equal(agent.answers.length, 2);
  assert.equal(agent.answers[1].ok, false);
  assert.match(agent.answers[1].error, /unknown op: no_such_op/);

  // ... and a frame that is not the top one says so: `top` is the page's own word about
  // its place, and the inventory of a tab needs it.
  const frame = startPageAgent({ href: "https://example.com/embed", topIsSelf: false });
  frame.listeners[0]({ callId: 1, op: "inventory", args: {} });
  await settle(4);
  assert.equal(frame.answers[0].value.top, false);
});
