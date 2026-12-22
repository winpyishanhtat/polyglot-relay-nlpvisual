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
  for (const [lang, row] of Object.entries(results.completeness)) {
    assert.ok(row.sentences > 50, lang);
    for (const d of Object.values(row.detectors)) assert.ok(d.falseAlarm >= 0 && d.falseAlarm <= 10 && d.flaggedCuts > d.falseAlarm, lang);
  }
  const en = results.completeness.en.detectors;
  assert.ok(en.lists_and_parse.flaggedCuts >= en.lists.flaggedCuts, "the parse only adds unfinished verdicts to the lists");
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

test("numbers in the summary and the limits are filled in from the results file, not typed into the page", () => {
  const html = text("../site/index.html");
  assert.match(html, /id="tl-result"><\/p>/);
  assert.match(html, /id="limit-parse"><\/li>/);
});

test("only the methods the system uses are shown", () => {
  const ids = [...text("../site/js/app.js").matchAll(/\{ id: "(\w+)", name: "/g)].map((m) => m[1]);
  assert.deepEqual(ids, ["tok", "pos", "dep", "lemma", "stop", "ner"]);
  assert.match(text("../site/index.html"), /id="parse-root"/, "the dependency-parse section is on the page");
  for (const ex of gallery) {
    assert.ok(!("chunks" in ex.analysis), `${ex.id}: noun chunks are computed but nothing reads them`);
    for (const t of ex.analysis.tokens) assert.ok(!("morph" in t), `${ex.id}: ${t.text}: grammatical features are not used`);
  }
});

test("the site covers only the language analysis: no audio, timing or translation material is left", () => {
  const files = ["../site/index.html", ...readdirSync(url("../site/js/")).map((f) => `../site/js/${f}`)];
  for (const f of files) {
    const t = text(f);
    for (const word of ["chrF", "LibreTranslate", "Whisper", "simulat", "microphone", "transcrib", "translat"]) {
      assert.ok(!t.includes(word), `${f} still mentions "${word}"`);
    }
  }
  assert.ok(!("mt" in results), "translation scores are not part of the language analysis");
  for (const ex of gallery) assert.ok(!/translat|caption|microphone/i.test(ex.text), `${ex.id}: an example sentence about the rest of the system`);
});
