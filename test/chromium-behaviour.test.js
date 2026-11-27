/**
 * What each Chromium tool *does* (spec 73, stages 6–12).
 *
 * One case per tool, thirteen in all. They prove the branch each tool takes — the code it
 * answers, the fields it builds, the one call it makes to the engine — against a scripted
 * page. What they cannot prove is that a real Chromium answers as the stubs do; that is
 * `docs/75`, and `## Bekannte Lücken` says so.
 */
import assert from "node:assert/strict";
import test from "node:test";

import { PIXEL_PNG_BASE64, PROTOCOL, agentTab, settle, startBridge } from "./chromium-harness.js";

const PAGE_URL = "https://example.com/page";
const PAGE_TITLE = "Example";

function options({ answer, storage = {}, tabs, capture = {} } = {}) {
  return {
    // Tab 7 is the agent tab unless a case says otherwise; the password switch is the one
    // the type case turns off.
    storage: { agentTabIds: [7], allowPasswordFields: true, ...storage },
    windows: [
      {
        id: 1,
        focused: true,
        tabs: tabs ?? [agentTab({ id: 7, url: PAGE_URL, title: PAGE_TITLE })],
      },
    ],
    page: { "*": { answer: answer ?? (() => undefined) } },
    capture,
  };
}

function answerWith(op, value) {
  return (asked) => (asked === op ? value : undefined);
}

test("chromiumNavigate_shouldAnswerCompleteAndSettled", async () => {
  // GIVEN an agent tab and a page that reports itself quiet after the load,
  const rig = await startBridge(
    options({ answer: answerWith("settle", { settled: true, waitedMs: 41 }) }),
  );

  // WHEN the tab is sent to a new address and the load finishes,
  const pending = rig.ask(PROTOCOL.METHODS.NAVIGATE, { url: "https://example.org/" });
  await settle(20);
  assert.equal(
    rig.tabById.get(7).status,
    "loading",
    "the tab is on its way before the answer, which is why the wait exists",
  );
  rig.markTabLoaded(7, { url: "https://example.org/", title: "Other" });
  const answer = await pending;

  // THEN the answer says what loaded and how quiet the page was — the loaded tab's
  // address, not the requested one, so redirects are visible.
  assert.equal(answer.ok, true);
  assert.equal(answer.result.complete, true);
  assert.equal(answer.result.url, "https://example.org/");
  assert.equal(answer.result.title, "Other");
  assert.equal(answer.result.settled, true);
  assert.equal(answer.result.waitedMs, 41);
  assert.equal(answer.result.tabId, 7);
  assert.equal(answer.result.windowId, 1);

  // The settle wait is a page call of its own, in the frame that will be read.
  const ops = rig.chromeCalls
    .filter((call) => call.kind === "tabs.sendMessage")
    .map((call) => call.message.op);
  assert.deepEqual(ops, ["settle"]);
});

test("chromiumOpenTab_shouldRefuseAboveTheLimitOfFive", async () => {
  // GIVEN five agent tabs — the limit — and a sixth one asked for,
  const tabs = [7, 8, 9, 10, 11].map((id) => agentTab({ id, url: `${PAGE_URL}#${id}` }));
  const rig = await startBridge(options({ storage: { agentTabIds: tabs.map((tab) => tab.id) }, tabs }));

  // WHEN `open_tab` is called,
  const answer = await rig.ask(PROTOCOL.METHODS.OPEN_TAB, { url: "https://example.org/" });

  // THEN the limit answers, and nothing was created: the refusal is about the operator's
  // tab bar, so it has to come before the browser is asked for a tab.
  assert.equal(answer.ok, false);
  assert.equal(answer.error.code, "too_many_tabs");
  assert.match(answer.error.message, /five agent tabs/i);
  assert.equal(
    rig.chromeCalls.filter((call) => call.kind === "tabs.create").length,
    0,
    "a refused call creates nothing",
  );
});

test("chromiumCloseTab_shouldAnswerTabIdAndClosed", async () => {
  // GIVEN two agent tabs, the last used one being 7,
  const tabs = [
    agentTab({ id: 8, url: `${PAGE_URL}#b` }),
    agentTab({ id: 7, url: PAGE_URL, title: PAGE_TITLE }),
  ];
  const rig = await startBridge(options({ storage: { agentTabIds: [8, 7] }, tabs }));

  // WHEN the call closes the last used one,
  const answer = await rig.ask(PROTOCOL.METHODS.CLOSE_TAB, {});

  // THEN the tab is gone, the answer names it, and the store forgot it — a stale id would
  // come back as `no_agent_tab` on the next call instead of the tab that is still there.
  assert.equal(answer.ok, true);
  assert.deepEqual(answer.result, { tabId: 7, closed: true });
  assert.equal(rig.tabById.has(7), false);
  assert.deepEqual([...rig.store.agentTabIds], [8]);
  assert.deepEqual(
    rig.chromeCalls.filter((call) => call.kind === "tabs.remove").map((call) => call.tabId),
    [7],
  );
});

test("chromiumFocus_shouldReportTheFocusedFlagAfterFocusing", async () => {
  // GIVEN a tab in the back of an unfocused window,
  const rig = await startBridge(options());
  rig.windows[0].focused = false;

  // WHEN the tool brings it forward,
  const answer = await rig.ask(PROTOCOL.METHODS.FOCUS, { tab: 7 });

  // THEN the answer carries what the browser *reports*, not what the call asked for:
  // `focused` is read back after the window update (spec 12).
  assert.equal(answer.ok, true);
  assert.deepEqual(answer.result, {
    tabId: 7,
    windowId: 1,
    url: PAGE_URL,
    title: PAGE_TITLE,
    active: true,
    focused: true,
  });
  const kinds = rig.chromeCalls.map((call) => call.kind);
  assert.ok(
    kinds.indexOf("tabs.update") < kinds.indexOf("windows.get"),
    "the read-back stands behind the update",
  );
});

test("chromiumRead_shouldAnswerOffsetCharsAndTotalChars", async () => {
  // GIVEN a page that answers a window of its text,
  const asked = [];
  const rig = await startBridge(
    options({
      answer: (op, args) => {
        if (op === "settle") return { settled: true, waitedMs: 2 };
        if (op !== "read") return undefined;
        asked.push({ ...args });
        return {
          url: PAGE_URL,
          title: PAGE_TITLE,
          text: "world",
          offset: args.offset,
          chars: 5,
          totalChars: 500,
          truncated: true,
          via: "innerText",
          mode: "text",
        };
      },
    }),
  );

  // WHEN the caller pages through the text,
  const answer = await rig.ask(PROTOCOL.METHODS.READ, { tab: 7, offset: 40, maxChars: 5 });

  // THEN the three window fields are the page's words, passed through untouched, and the
  // window is what travelled: this side never saw the whole text.
  assert.equal(answer.ok, true);
  assert.equal(answer.result.offset, 40);
  assert.equal(answer.result.chars, 5);
  assert.equal(answer.result.totalChars, 500);
  assert.equal(answer.result.truncated, true);
  assert.equal(answer.result.text, "world");
  assert.equal(asked.length, 1, "one read call, not a second one for the numbers");
  assert.equal(asked[0].offset, 40);
  assert.equal(asked[0].maxChars, 5);
  assert.equal(asked[0].mode, "text");
});

test("chromiumClick_shouldRefuseAmbiguousTextWithCandidates", async () => {
  // GIVEN a page whose text search hit three elements,
  const rig = await startBridge(
    options({
      answer: answerWith("click", {
        outcome: "text_ambiguous",
        matches: 3,
        candidates: ["a#one", "a#two", "a#three"],
        truncated: false,
      }),
    }),
  );

  // WHEN the click is asked for by text — `text` is the wire name of the MCP's
  // `contains_text` (spec 58, `## Der Vertrag`),
  const answer = await rig.ask(PROTOCOL.METHODS.CLICK, { tab: 7, text: "Go" });

  // THEN the refusal names the ambiguity, counts it, and hands the candidates over with
  // the advice the sentence carries — the agent has to be able to pick one.
  assert.equal(answer.ok, false);
  assert.equal(answer.error.code, "text_ambiguous");
  assert.match(answer.error.message, /more than one element/i);
  assert.equal(answer.error.matches, 3);
  assert.deepEqual([...answer.error.candidates], ["a#one", "a#two", "a#three"]);
  assert.equal(answer.error.truncated, false);
  assert.equal(
    rig.chromeCalls.filter((call) => call.kind === "tabs.sendMessage").length,
    1,
    "no second injection after a refusal: nothing was clicked",
  );
});

test("chromiumType_shouldRefuseAPasswordFieldWhileTheSwitchIsOff", async () => {
  // GIVEN the operator's password switch left closed — the default — and a page that
  // refuses a password field when the request arrives with `allowPasswordFields: false`,
  const seen = [];
  const rig = await startBridge(
    options({
      storage: { allowPasswordFields: false },
      answer: (op, args) => {
        if (op !== "type") return undefined;
        seen.push(args.request);
        return args.request.allowPasswordFields === false
          ? { outcome: "password_not_allowed" }
          : { outcome: "typed", typed: "input#pw", submitted: false };
      },
    }),
  );

  // WHEN `type` addresses a password field,
  const pending = rig.ask(PROTOCOL.METHODS.TYPE, {
    tab: 7,
    selector: "input#pw",
    text: "secret",
  });
  await settle(6);
  rig.clock.fireAll();
  const answer = await pending;

  // THEN the refusal carries the switch's decision, and the switch was passed on as
  // `false` instead of being left to the page: the extension decides, not the page.
  assert.equal(answer.ok, false);
  assert.equal(answer.error.code, "password_not_allowed");
  assert.match(answer.error.message, /password/i);
  assert.equal(seen.length, 1);
  assert.equal(seen[0].allowPasswordFields, false);

  // The switch is read from `storage.local` on every call, so unlocking it needs no
  // reload of the extension.
  assert.ok(
    rig.chromeCalls.some(
      (call) => call.kind === "storage.get" && call.keys.includes("allowPasswordFields"),
    ),
    "the switch is read per call",
  );
});

test("chromiumInspect_shouldCarryOffscreenForEveryElement", async () => {
  // GIVEN a page that found two elements, one of them outside the viewport,
  const elements = [
    {
      index: 0,
      selector: "a#top",
      tag: "a",
      id: "top",
      classes: ["x"],
      text: "Top",
      href: PAGE_URL,
      ariaLabel: null,
      visible: true,
      offscreen: false,
      disabled: false,
      rect: { x: 0, y: 0, width: 10, height: 10 },
    },
    {
      index: 1,
      selector: "a#below",
      tag: "a",
      id: "below",
      classes: [],
      text: "Below",
      href: PAGE_URL,
      ariaLabel: "below",
      visible: true,
      offscreen: true,
      disabled: false,
      rect: { x: 0, y: 4000, width: 10, height: 10 },
    },
  ];
  const rig = await startBridge(
    options({
      answer: answerWith("inspect", {
        outcome: "ok",
        url: PAGE_URL,
        title: PAGE_TITLE,
        count: 2,
        truncated: false,
        elements,
      }),
    }),
  );

  // WHEN the elements are listed,
  const answer = await rig.ask(PROTOCOL.METHODS.INSPECT, { tab: 7, selector: "a" });

  // THEN every element carries `offscreen` as a boolean — the field is what makes "found
  // but not reachable" tellable from "found" (spec 62) — and the count is the page's.
  assert.equal(answer.ok, true);
  assert.equal(answer.result.count, 2);
  assert.equal(answer.result.elements.length, 2);
  for (const element of answer.result.elements) {
    assert.equal(typeof element.offscreen, "boolean", `element ${element.index} has no offscreen`);
  }
  assert.deepEqual(
    answer.result.elements.map((element) => element.offscreen),
    [false, true],
  );
  assert.equal(answer.result.elements[1].ariaLabel, "below");
});

test("chromiumFrames_shouldAnswerTabIdUrlCountAndTheFrameList", async () => {
  // GIVEN a page with two frames that introduce themselves,
  const rig = await startBridge(
    options({
      answer: (op, args, frameId) =>
        op === "inventory" ? { href: `${PAGE_URL}#f${frameId}`, top: frameId === 0 } : undefined,
    }),
  );
  rig.tabById.get(7).frameIds = [0, 1];

  // WHEN the inventory is taken,
  const answer = await rig.ask(PROTOCOL.METHODS.FRAMES, { tab: 7 });

  // THEN the answer names the tab and its address, counts the frames that spoke, and lists
  // them — `count` and the list are the same number under one word.
  assert.equal(answer.ok, true);
  assert.equal(answer.result.tabId, 7);
  assert.equal(answer.result.url, PAGE_URL);
  assert.equal(answer.result.count, 2);
  assert.equal(answer.result.frames.length, 2);
  assert.deepEqual(
    answer.result.frames.map((frame) => frame.top),
    [true, false],
  );
});

test("chromiumEval_shouldInjectWithWorldMain", async () => {
  // GIVEN an operator-unlocked `eval` and a page whose title and address are known,
  const rig = await startBridge(options({ storage: { allowEval: true } }));
  rig.setPageWorld({ url: PAGE_URL, title: PAGE_TITLE });

  // WHEN the code runs,
  const answer = await rig.ask(PROTOCOL.METHODS.EVAL, { tab: 7, code: "return 42" });

  // THEN it ran as a `func` injection in the page's own world — the only door to the
  // page's variables, and the reason `eval` works at all (specs 47, 48) — and the answer
  // is the page's value with the page's own address and title.
  const details = rig.executeScriptCalls.at(-1);
  assert.equal(details.world, "MAIN");
  assert.equal(typeof details.func, "function");
  assert.equal(details.args[0], "return 42");
  assert.equal(details.args[2], null, "no frame filter: the main frame");
  assert.deepEqual({ ...details.target, frameIds: [...details.target.frameIds] }, { tabId: 7, frameIds: [0] });
  assert.equal(answer.ok, true);
  assert.equal(answer.result.result, 42);
  assert.equal(answer.result.url, PAGE_URL);
  assert.equal(answer.result.title, PAGE_TITLE);
  assert.equal(typeof answer.result.elapsedMs, "number");

  // ... and a closed switch refuses before anything is injected.
  const locked = await startBridge(options());
  const refused = await locked.ask(PROTOCOL.METHODS.EVAL, { tab: 7, code: "return 1" });
  assert.equal(refused.ok, false);
  assert.equal(refused.error.code, "eval_not_allowed");
  assert.equal(locked.executeScriptCalls.length, 0);
});

test("chromiumScreenshot_shouldActivateTheTabBeforeTheCapture", async () => {
  // GIVEN an agent tab in the back, behind the operator's page,
  const rig = await startBridge(options({ storage: { allowScreenshot: true } }));
  rig.tabById.get(7).active = false;

  // WHEN a picture is asked for,
  const answer = await rig.ask(PROTOCOL.METHODS.SCREENSHOT, { tab: 7 });

  // THEN the tab came forward first — Chromium photographs the visible area of the active
  // tab and nothing else — and `activated` says the operator saw the tab move.
  assert.equal(answer.ok, true);
  const kinds = rig.chromeCalls.map((call) => call.kind);
  const activatedAt = kinds.indexOf("tabs.update");
  const capturedAt = kinds.indexOf("tabs.captureVisibleTab");
  assert.notEqual(activatedAt, -1, "no activation before the capture");
  assert.ok(activatedAt < capturedAt, "the activation stands before the capture");
  assert.deepEqual({ ...rig.chromeCalls[activatedAt].update }, { active: true });
  assert.equal(answer.result.activated, true);
  assert.equal(answer.result.format, "png");
  assert.equal(answer.result.width, 1);
  assert.equal(answer.result.height, 1);
  assert.equal(answer.result.bytes, 70);
  assert.equal(answer.result.scaled, false);
  assert.equal(answer.result.base64, PIXEL_PNG_BASE64);

  // ... and a tab that is already in front is not switched, and says so: a second switch
  // would move the operator's focus for nothing.
  const front = await startBridge(options({ storage: { allowScreenshot: true } }));
  front.tabById.get(7).active = true;
  const second = await front.ask(PROTOCOL.METHODS.SCREENSHOT, { tab: 7 });
  assert.equal(second.ok, true);
  assert.equal(second.result.activated, false);
  assert.equal(
    front.chromeCalls.filter((call) => call.kind === "tabs.update").length,
    0,
    "no activation for a tab that is already in front",
  );
});

test("chromiumScreenshot_shouldNeverPassATabToCaptureVisibleTab", async () => {
  // GIVEN a window whose id is not the tab's id — the mistake this case exists to catch,
  const rig = await startBridge(options({ storage: { allowScreenshot: true } }));
  assert.notEqual(rig.tabById.get(7).windowId, 7);

  // WHEN a picture is asked for,
  const answer = await rig.ask(PROTOCOL.METHODS.SCREENSHOT, { tab: 7 });

  // THEN the capture names the *window*: `captureVisibleTab` takes a window id, and a tab
  // id in its place would photograph a different window of the operator's.
  assert.equal(answer.ok, true);
  assert.equal(rig.captureCalls.length, 1);
  assert.equal(rig.captureCalls[0].windowId, 1);
  assert.equal(rig.captureCalls[0].windowId, rig.tabById.get(7).windowId);
  assert.deepEqual({ ...rig.captureCalls[0].options }, { format: "png" });
  assert.equal(rig.captureCalls[0].windowId === 7, false, "a tab id would have been 7");

  // A failed capture is the one readable sentence, not the browser's own text.
  const failing = await startBridge(
    options({ storage: { allowScreenshot: true }, capture: { fails: true } }),
  );
  const failed = await failing.ask(PROTOCOL.METHODS.SCREENSHOT, { tab: 7 });
  assert.equal(failed.ok, false);
  assert.equal(failed.error.code, "screenshot_failed");
});

test("chromiumTranscript_shouldReadTheModelInTheMainWorld", async () => {
  // GIVEN a watch page whose player response hangs off one of the known containers, and a
  // track file the player already asked for,
  const rig = await startBridge(
    options({
      answer: (op) => {
        if (op === "transcriptGate") return { outcome: "ok", visibilityState: "visible" };
        if (op !== "transcriptCaption") return undefined;
        return {
          outcome: "caption",
          deliveredLanguage: "en",
          segments: [{ time: 0, timeText: "0:00", text: "hi" }],
          totalChars: 2,
          chars: 2,
          offset: 0,
          truncated: false,
        };
      },
      capture: {
        window: {
          ytInitialPlayerResponse: {
            captions: {
              playerCaptionsTracklistRenderer: {
                captionTracks: [
                  { languageCode: "en", vssId: ".en", name: { simpleText: "English" }, kind: "" },
                ],
                audioTracks: [{ audioTrackId: "en-US.4", defaultCaptionTrackIndex: 0 }],
              },
            },
          },
        },
      },
    }),
  );
  rig.emitWebRequest({
    tabId: 7,
    url: "https://www.youtube.com/api/timedtext?lang=en&kind=&v=abc&signature=x",
  });

  // WHEN the transcript is read,
  const pending = rig.ask(PROTOCOL.METHODS.TRANSCRIPT, { tab: 7 });
  await settle(10);
  const answer = await pending;

  // THEN the model was read by a `func` injection into the page's own world: the isolated
  // world of the page agent cannot see the page's variables, and Chromium has no
  // `wrappedJSObject` to borrow them through.
  const modelCall = rig.executeScriptCalls.find((details) => details.world === "MAIN");
  assert.notEqual(modelCall, undefined, "the model read did not use the MAIN world");
  assert.equal(typeof modelCall.func, "function");
  assert.deepEqual([...modelCall.args[0]], [
    "ytplayer.bootstrapPlayerResponse",
    "ytplayer.response",
    "ytInitialPlayerResponse",
    "ytplayer.config.args.player_response",
    "ytplayer.config.args.raw_player_response",
  ]);
  assert.deepEqual(
    { ...modelCall.target, frameIds: [...modelCall.target.frameIds] },
    { tabId: 7, frameIds: [0] },
  );

  // ... and the page agent was never asked for the model: it has no op for it, and a
  // second path to the same answer is the drift this port avoids.
  const ops = rig.chromeCalls
    .filter((call) => call.kind === "tabs.sendMessage")
    .map((call) => call.message.op);
  assert.equal(ops.includes("transcriptModel"), false);
  assert.deepEqual(ops, ["transcriptGate", "transcriptCaption"]);

  // The answer names the container that answered, so a live run can tell which one did.
  assert.equal(answer.ok, true);
  assert.equal(answer.result.source, "ytInitialPlayerResponse");
  assert.equal(answer.result.requestedLanguage, "en");
  assert.equal(answer.result.deliveredLanguage, "en");
  assert.equal(answer.result.segments.length, 1);
});
