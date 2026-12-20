// The site shows exported data. These tests catch a broken export, numbers that contradict each other, and a page
// that references something that is not there.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync } from "node:fs";

const url = (p) => new URL(p, import.meta.url);
const json = (p) => JSON.parse(readFileSync(url(p), "utf8"));
const text = (p) => readFileSync(url(p), "utf8");
const gallery = json("../site/data/gallery.json");
const results = json("../site/data/results.json");
const lexicon = json("../site/data/lexicon.json");

test("every example has one cut per gap between words, with coherent verdicts", () => {
  assert.ok(gallery.length >= 10);
  const ids = new Set();
  for (const ex of gallery) {
    assert.ok(!ids.has(ex.id), `duplicate id ${ex.id}`);
    ids.add(ex.id);
    const words = ex.text.split(/\s+/);
    assert.equal(ex.cuts.length, words.length - 1, ex.id);
    ex.cuts.forEach((c, i) => {
      assert.equal(c.first, words.slice(0, i + 1).join(" "));
      assert.equal(c.rest, words.slice(i + 1).join(" "));
      assert.equal(typeof c.lists[0], "boolean");
      assert.equal(typeof c.parse[0], "boolean");
      assert.ok(c.lists[1] && c.parse[1], "a reason is always given");
      if (ex.lang !== "en") assert.deepEqual(c.parse, c.lists, "only English has a parse");
    });
    assert.equal(ex.backend, ex.lang === "en" ? "spacy" : "rules", ex.id);
  }
});

test("token offsets slice back to the token text", () => {
  for (const ex of gallery) for (const t of ex.analysis.tokens) {
    assert.equal(ex.text.slice(t.start, t.end), t.text, `${ex.id}: ${t.text}`);
  }
});

test("a parse never says a cut after sentence-final punctuation is unfinished, and parse only adds holds", () => {
  for (const ex of gallery) for (const c of ex.cuts) {
    if (c.lists[0] === false) assert.equal(c.parse[0], false, `${ex.id}: the parse must not undo a list hold (${c.first})`);
  }
});

test("dependency heads point at real tokens (English)", () => {
  for (const ex of gallery.filter((g) => g.lang === "en")) {
    const n = ex.analysis.tokens.length;
    for (const t of ex.analysis.tokens) assert.ok(t.head >= 0 && t.head < n, `${ex.id}: ${t.text}`);
    assert.equal(ex.analysis.tokens.filter((t) => t.dep === "ROOT").length >= 1, true, ex.id);
  }
});

test("every language in the lexicon has stop words, except the ones without word spaces", () => {
  for (const lang of lexicon.spaced) assert.ok(lexicon.stopwords[lang].length > 20, lang);
  for (const lang of lexicon.unspaced) assert.equal((lexicon.stopwords[lang] ?? []).length, 0, lang);
});

test("result numbers agree with each other", () => {
  assert.equal(results.split, "final", "only the untouched split is reported");
  for (const [lang, t] of Object.entries(results.mt.targets)) {
    const [mean, lo, hi] = t.difference.hold_parse_minus_split;
    assert.ok(lo <= mean && mean <= hi, `${lang}: mean outside its interval`);
    assert.ok(Math.abs(t.chrf.hold_parse - t.chrf.split - mean) < 0.02, `${lang}: difference does not match the scores`);
    const [m2, l2, h2] = t.difference.hold_parse_minus_hold_rules;
    assert.ok(l2 <= m2 && m2 <= h2, `${lang}`);
    assert.ok(Math.abs(t.chrf.hold_parse - t.chrf.hold_rules - m2) < 0.02, `${lang}: parse-vs-rules difference`);
    assert.ok(t.chrf.whole >= t.chrf.split - 0.5 || lang === "th", `${lang}: translating the whole sentence should not be worse than cutting it`);
  }
  for (const [lang, row] of Object.entries(results.completeness)) {
    assert.ok(row.sentences > 50, lang);
    for (const d of Object.values(row.detectors)) assert.ok(d.falseAlarm >= 0 && d.falseAlarm <= 10 && d.flaggedCuts > d.falseAlarm, lang);
  }
});

test("the page references only files that exist, and loads nothing from the network", () => {
  const html = text("../site/index.html");
  for (const m of html.matchAll(/(?:src|href)="([^"#]+)"/g)) {
    if (/^https?:/.test(m[1])) continue;                 // outbound links in the footer are fine, below
    assert.ok(existsSync(url(`../site/${m[1]}`)), `missing ${m[1]}`);
  }
  assert.ok(!/<(script|link)[^>]+(src|href)="https?:/.test(html), "no scripts or stylesheets from the network");
  assert.ok(!/url\(\s*["']?https?:/.test(text("../site/css/style.css")), "no remote fonts or images");
  for (const f of readdirSync(url("../site/js/"))) {
    assert.ok(!/from\s+["']https?:/.test(text(`../site/js/${f}`)), `${f} imports from the network`);
  }
});

test("every element id the script looks up exists in the page", () => {
  const html = text("../site/index.html");
  const js = text("../site/js/app.js");
  const wanted = new Set([...js.matchAll(/getElementById\("([^"]+)"\)/g)].map((m) => m[1]));
  const created = new Set([...js.matchAll(/id: "([^"$]+)"/g)].map((m) => m[1]));      // ids the script makes itself
  for (const id of wanted) assert.ok(html.includes(`id="${id}"`) || created.has(id), `#${id} is not in index.html`);
});

test("no script writes markup with innerHTML or similar", () => {
  for (const f of readdirSync(url("../site/js/"))) {
    assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(/.test(text(`../site/js/${f}`)), f);
  }
});

test("numbers written into the page text agree with the results file", () => {
  const html = text("../site/index.html");
  const gains = Object.values(results.mt.targets).map((t) => t.difference.hold_parse_minus_split[0]);
  const m = /Between \+(\d+\.\d) and \+(\d+\.\d) chrF/.exec(html);
  assert.ok(m, "the limits section states the range of gains");
  assert.equal(m[1], Math.min(...gains).toFixed(1));
  assert.equal(m[2], Math.max(...gains).toFixed(1));
  const quarter = Object.values(results.mt.targets).map((t) => t.heldCuts.sentences_worse_percent);
  assert.ok(Math.min(...quarter) >= 20 && Math.max(...quarter) <= 40, "“a quarter to a third got worse” must still be true");
});
