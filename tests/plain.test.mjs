import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { plainReason, ladder, tagName, TAGS } from "../site/js/plain.js";

const gallery = JSON.parse(readFileSync(new URL("../site/data/gallery.json", import.meta.url), "utf8"));

test("every reason the real system produced has a plain-language version", () => {
  const seen = new Set();
  for (const ex of gallery) for (const c of ex.cuts) for (const [, why] of [c.lists, c.parse]) seen.add(why);
  assert.ok(seen.size > 8, "the examples should exercise many different reasons");
  for (const why of seen) {
    const plain = plainReason(why);
    assert.notEqual(plain, why, `no plain version of: ${why}`);
    assert.ok(plain.length > 20 && !/\b(ADP|DET|CCONJ|SCONJ|AUX|PART)\b/.test(plain), `jargon left in: ${plain}`);
  }
});

test("plain reasons name the word", () => {
  assert.match(plainReason("ends with the ADP 'at'"), /“at” is a preposition/);
  assert.match(plainReason("ends with the DET 'the'"), /“the” is an article/);
  assert.match(plainReason("the preposition 'in' has no object yet"), /“in”/);
});

test("every tag the examples use has a name", () => {
  const used = new Set(gallery.flatMap((e) => e.analysis.tokens.map((t) => t.pos)));
  for (const pos of used) assert.ok(TAGS[pos], `no plain name for ${pos}`);
  assert.equal(tagName("ADP"), "preposition");
  assert.equal(tagName("NOPE"), "nope");
});

test("the ladder agrees with the system's verdict on every cut of every example", () => {
  for (const ex of gallery) for (const c of ex.cuts) {
    const final = ex.lang === "en" ? c.parse : c.lists;
    const l = ladder(c.lists, c.parse, ex.lang);
    assert.equal(l.decision, final[0] ? "send" : "hold", `${ex.id}: ${c.first}`);
    const decided = l.rows.filter((r) => r.outcome === "hold" || r.outcome === "send");
    assert.ok(decided.length <= 1, "only one row decides");
    // everything after the deciding row is skipped
    const at = l.rows.findIndex((r) => r.outcome === "hold" || r.outcome === "send");
    if (at >= 0) for (const r of l.rows.slice(at + 1)) assert.ok(["skipped", "unavailable"].includes(r.outcome), `${ex.id}: ${c.first}`);
  }
});

test("a language without word spaces gets a single explanatory row", () => {
  const th = gallery.find((e) => e.lang === "th");
  const l = ladder(th.cuts[0].lists, th.cuts[0].parse, "th");
  assert.equal(l.rows.length, 1);
  assert.equal(l.decision, "send");
});
