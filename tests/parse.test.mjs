import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseChecks, systemVsParse, toTokens } from "../site/js/parse-model.js";

const gallery = JSON.parse(readFileSync(new URL("../site/data/gallery.json", import.meta.url), "utf8"));
const english = gallery.filter((e) => e.lang === "en");
const cuts = english.flatMap((e) => e.cuts.map((c) => ({ ex: e, cut: c })));

test("every English stopping point carries the parse of the text so far, and only English does", () => {
  assert.ok(cuts.length > 80);
  for (const { ex, cut } of cuts) {
    assert.ok(Array.isArray(cut.tree) && cut.tree.length >= cut.after, `${ex.id}: ${cut.first}`);
    assert.equal(typeof cut.parseOnly[0], "boolean");
  }
  for (const ex of gallery.filter((e) => e.lang !== "en")) for (const c of ex.cuts) assert.ok(!("tree" in c), ex.id);
});

test("the JavaScript port of the five checks gives the same answer as the Python code on every fragment", () => {
  for (const { ex, cut } of cuts) {
    const r = parseChecks(cut.tree);
    assert.deepEqual([r.done, r.why], cut.parseOnly, `${ex.id}: ${cut.first}`);
  }
});

test("the parse alone and the word lists combine into the system's verdict", () => {
  for (const { ex, cut } of cuts) {
    const listsDecided = cut.lists[1] !== "no sign of an unfinished clause";
    // the lists answer first; the parse is only consulted when they find nothing
    assert.deepEqual(cut.parse, listsDecided ? cut.lists : cut.parseOnly, `${ex.id}: ${cut.first}`);
  }
});

test("the first check that fires decides, and later checks are marked as not reached", () => {
  for (const { cut } of cuts) {
    const r = parseChecks(cut.tree);
    const hits = r.checks.filter((c) => c.hit).length;
    if (r.done) { assert.equal(hits, 0); assert.ok(r.checks.every((c) => c.reached)); }
    else {
      const at = r.checks.findIndex((c) => c.id === r.decidedBy);
      assert.ok(r.checks[at].hit && r.checks.slice(0, at).every((c) => !c.hit));
      assert.ok(r.checks.slice(at + 1).every((c) => !c.reached));
    }
  }
});

test("every check can fire on the examples, so the page can show each one", () => {
  const fired = new Set(cuts.map(({ cut }) => parseChecks(cut.tree).decidedBy));
  for (const id of ["adp", "sub", "verb"]) assert.ok(fired.has(id), `no example makes the “${id}” check fire`);
});

test("dependency heads of every fragment point at real tokens", () => {
  for (const { ex, cut } of cuts) for (const t of toTokens(cut.tree)) assert.ok(t.head >= 0 && t.head < cut.tree.length, `${ex.id}: ${cut.first}`);
});

test("when the word lists catch what the parse misses, the page says so (\"She told us that the\")", () => {
  const cut = english.find((e) => e.id === "library").cuts.find((c) => c.first === "She told us that the");
  const r = systemVsParse(cut);
  assert.equal(r.done, false, "the system's answer is unfinished");
  assert.equal(r.decidedBy, "lists");
  assert.equal(r.parseDone, true, "the parse alone calls it finished");
  assert.ok(r.parseMissed);
  assert.deepEqual([r.last.text, r.last.pos], ["the", "PRON"], "spaCy tags the dangling article as a pronoun in a fragment");
});

test("parseMissed is only ever set where the system's answer is unfinished and the parse alone says finished", () => {
  for (const { ex, cut } of cuts) {
    const r = systemVsParse(cut);
    assert.equal(r.parseMissed, !cut.lists[0] && cut.parseOnly[0], `${ex.id}: ${cut.first}`);
    assert.equal(r.done, cut.parse[0]);
  }
});
