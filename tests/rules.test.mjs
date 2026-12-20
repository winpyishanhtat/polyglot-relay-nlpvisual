// The JavaScript rule layer must answer exactly what linguistics.py answers. tests/golden.json holds the Python
// answers for a few hundred fragments (written by tools/export_data.py).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRules } from "../site/js/rules.js";

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const rules = createRules(read("../site/data/lexicon.json"));
const golden = read("./golden.json");

test("the golden file is substantial and covers every language", () => {
  assert.ok(golden.length > 300, `only ${golden.length} cases`);
  const langs = new Set(golden.map((g) => g.lang));
  for (const l of ["en", "id", "ms", "vi", "tl", "th", "my", "km", "lo"]) assert.ok(langs.has(l), l);
});

test("tokenization matches Python for every case", () => {
  for (const g of golden) assert.deepEqual(rules.tokenize(g.text), g.tokens, `${g.lang}: ${g.text}`);
});

test("completeness verdict and reason match Python for every case", () => {
  for (const g of golden) {
    const [done, why] = rules.complete(g.text, g.lang);
    assert.equal(done, g.complete, `${g.lang}: "${g.text}"`);
    assert.equal(why, g.reason, `${g.lang}: "${g.text}"`);
  }
});

test("tags, stop flags and offsets match Python for every case", () => {
  for (const g of golden) {
    const a = rules.analyse(g.text, g.lang);
    const got = a.tokens.map((t) => [t.text, t.pos, t.stop, t.start, t.end]);
    assert.deepEqual(got, g.analysis, `${g.lang}: "${g.text}"`);
  }
});

test("key terms match Python for every case", () => {
  for (const g of golden) assert.deepEqual(rules.keywords(rules.analyse(g.text, g.lang)), g.keywords, `${g.lang}: "${g.text}"`);
});

test("a few cases spelled out", () => {
  assert.deepEqual(rules.complete("We will meet at the", "en"), [false, "ends with the DET 'the'"]);
  assert.deepEqual(rules.complete("We will meet at the station.", "en"), [true, "ends with sentence-final punctuation"]);
  assert.deepEqual(rules.complete("He said -", "en"), [false, "ends with an ellipsis, dash or colon"]);
  assert.deepEqual(rules.complete("Kami akan bertemu di", "id"), [false, "ends with the ADP 'di'"]);
  assert.equal(rules.complete("สวัสดีครับ ทุกคน และ", "th")[0], true, "Thai is never held");
  assert.equal(rules.complete("", "en")[0], true);
});

test("cutMap lists one cut per gap between words", () => {
  const cuts = rules.cutMap("We will meet at the old station", "en");
  assert.equal(cuts.length, 6);
  assert.deepEqual(cuts.map((c) => c.lists[0]), [true, false, true, false, false, true]);
  assert.equal(cuts[3].first, "We will meet at");
  assert.equal(cuts[3].rest, "the old station");
});
