import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildRounds, score, verdictLine, mulberry32 } from "../site/js/quiz-model.js";

const gallery = JSON.parse(readFileSync(new URL("../site/data/gallery.json", import.meta.url), "utf8"));

test("the same seed gives the same rounds, a different seed gives different ones", () => {
  assert.deepEqual(buildRounds(gallery, 7), buildRounds(gallery, 7));
  assert.notDeepEqual(buildRounds(gallery, 7), buildRounds(gallery, 8));
});

test("rounds are half held and half sent, and each carries the system's real verdict", () => {
  for (const seed of [1, 2, 3, 99]) {
    const rounds = buildRounds(gallery, seed, 8);
    assert.equal(rounds.length, 8);
    assert.equal(rounds.filter((r) => r.held).length, 4);
    for (const r of rounds) {
      const ex = gallery.find((g) => g.id === r.exampleId);
      const cut = ex.cuts.find((c) => c.first === r.first);
      const [done, why] = ex.lang === "en" ? cut.parse : cut.lists;
      assert.equal(r.held, !done);
      assert.equal(r.reason, why);
      assert.equal(`${r.first} ${r.rest}`, ex.text);
    }
  }
});

test("languages the system never holds are not quizzed", () => {
  for (const r of buildRounds(gallery, 5, 8)) assert.ok(["en", "id", "ms", "vi", "tl"].includes(r.lang));
});

test("no round is repeated within a game", () => {
  const rounds = buildRounds(gallery, 11, 8);
  assert.equal(new Set(rounds.map((r) => r.exampleId + r.first)).size, rounds.length);
});

test("scoring counts matches and lists the misses", () => {
  const rounds = [{ held: true }, { held: false }, { held: true }];
  assert.deepEqual(score(rounds, [true, true, undefined]), { correct: 1, answered: 2, total: 3, missed: [1] });
});

test("the verdict line follows the score", () => {
  assert.match(verdictLine({ correct: 8, total: 8 }), /Perfect/);
  assert.match(verdictLine({ correct: 6, total: 8 }), /Very close/);
  assert.match(verdictLine({ correct: 2, total: 8 }), /stricter/);
});

test("the random generator is deterministic and in [0, 1)", () => {
  const a = mulberry32(42), b = mulberry32(42);
  for (let i = 0; i < 100; i++) { const x = a(); assert.equal(x, b()); assert.ok(x >= 0 && x < 1); }
});
