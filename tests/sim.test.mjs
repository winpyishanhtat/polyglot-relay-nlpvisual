import { test } from "node:test";
import assert from "node:assert/strict";
import { simulate, defaultHold, TICK } from "../site/js/sim-model.js";

const base = { transcribeA: 3, transcribeB: 3, hold: 10, mode: "new", aComplete: false };

test("a finished clause is sent as soon as it is transcribed", () => {
  const r = simulate({ ...base, gap: 5, aComplete: true });
  assert.equal(r.outcome, "sent");
  assert.equal(r.sentAt, 3);
  assert.equal(r.held, false);
});

test("the next slice arrives in time: the two are merged", () => {
  const r = simulate({ ...base, gap: 5 });
  assert.equal(r.outcome, "merged");
  assert.equal(r.sentAt, 8);
});

test("the speaker really stopped: after the wait the fragment goes on alone", () => {
  const r = simulate({ ...base, gap: 14 });
  assert.equal(r.outcome, "alone");
  assert.equal(r.flushAt, 10);
});

test("a slow transcriber of slice B does not make the new rule give up", () => {
  const r = simulate({ ...base, gap: 9, transcribeB: 12 });
  assert.equal(r.outcome, "merged", "B was received before the wait ended, so it is waited for");
  assert.equal(r.sentAt, 21);
});

test("the old fixed timer lost exactly that race", () => {
  const old = simulate({ ...base, mode: "old", gap: 9, transcribeB: 4 });
  assert.equal(old.outcome, "alone");
  const now = simulate({ ...base, mode: "new", gap: 9, transcribeB: 4 });
  assert.equal(now.outcome, "merged");
});

test("old timer counted from the transcript, not from the audio", () => {
  const old = simulate({ ...base, mode: "old", transcribeA: 10, gap: 12 });
  assert.equal(old.deadline, 16);
  const now = simulate({ ...base, mode: "new", transcribeA: 10, gap: 12 });
  assert.equal(now.deadline, 10);
});

test("a fragment whose transcript only arrives after the wait is sent at once unless the next slice is here", () => {
  const alone = simulate({ ...base, transcribeA: 12, gap: 20 });
  assert.equal(alone.outcome, "alone");
  assert.equal(alone.flushAt, 12);
  const merged = simulate({ ...base, transcribeA: 12, gap: 11 });
  assert.equal(merged.outcome, "merged");
});

test("flushes happen on half-second ticks", () => {
  const r = simulate({ ...base, hold: 7.2, gap: 30 });
  assert.equal(r.flushAt % TICK, 0);
  assert.equal(r.flushAt, 7.5);
});

test("events are in time order", () => {
  for (const gap of [1, 5, 9, 14, 30]) {
    const { events } = simulate({ ...base, gap });
    for (let i = 1; i < events.length; i++) assert.ok(events[i].t >= events[i - 1].t, `gap ${gap}`);
  }
});

test("the default wait is the longest slice plus two seconds", () => {
  assert.equal(defaultHold(8), 10);
  assert.equal(defaultHold(12), 14);
});
