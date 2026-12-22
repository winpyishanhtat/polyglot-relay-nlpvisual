import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseChecks, toTokens } from "../site/js/parse-model.js";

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
