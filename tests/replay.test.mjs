import { test } from "node:test";
import assert from "node:assert/strict";
import { buildStages, WORD_MS } from "../site/js/replay-model.js";

const S = "We will meet at the old station near the market tomorrow morning.";

test("stages are in time order and every word is spoken exactly once", () => {
  const stages = buildStages(S, 5);
  for (let i = 1; i < stages.length; i++) assert.ok(stages[i].t >= stages[i - 1].t);
  const total = S.split(" ").length;
  assert.equal(stages.at(-1).spoken, total);
  const spokenSteps = stages.filter((s) => s.mic === "speaking").map((s) => s.spoken);
  assert.deepEqual(spokenSteps, Array.from({ length: total }, (_, i) => i + 1));
});

test("without the hold the translators get two fragments; with it, one clause", () => {
  const last = buildStages(S, 5).at(-1);
  assert.deepEqual(last.old.pieces.map((p) => p.text), ["We will meet at the", "old station near the market tomorrow morning."]);
  assert.ok(last.old.pieces.every((p) => p.state === "fragment"));
  assert.deepEqual(last.hold.pieces, [{ text: S, state: "joined" }]);
});

test("while the speaker carries on, the held fragment waits and the other column has already sent it", () => {
  const mid = buildStages(S, 5).find((s) => s.spoken === 8);
  assert.equal(mid.old.pieces[0].state, "fragment");
  assert.equal(mid.hold.pieces[0].state, "held");
  assert.equal(mid.hold.pieces.length, 1);
});

test("there is a pause before the cut, and a spoken word costs WORD_MS", () => {
  const stages = buildStages(S, 3);
  const pause = stages.find((s) => s.mic === "pause");
  const lastWord = stages.filter((s) => s.mic === "speaking" && s.spoken === 3)[0];
  assert.ok(pause.t > lastWord.t);
  assert.equal(stages[2].t - stages[1].t, WORD_MS);
});

test("a pause outside the sentence is refused", () => {
  assert.throws(() => buildStages(S, 0), RangeError);
  assert.throws(() => buildStages(S, S.split(" ").length), RangeError);
});
