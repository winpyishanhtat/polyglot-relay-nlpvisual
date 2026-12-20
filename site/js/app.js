import { createRules } from "./rules.js";
import { simulate, defaultHold, OLD_FIXED_WAIT } from "./sim-model.js";
import { arcDiagram } from "./arcs.js";
import { renderEvidence } from "./charts.js";
import { h, s, clear } from "./dom.js";
import { TAGS, tagName, plainReason } from "./plain.js";
import { mountReplay } from "./replay.js";
import { mountStory } from "./story.js";
import { mountQuiz } from "./quiz.js";

const LANG_NAME = { en: "English", id: "Indonesian", ms: "Malay", vi: "Vietnamese", tl: "Filipino", th: "Thai", my: "Burmese", km: "Khmer", lo: "Lao" };

async function load(name) {
  const res = await fetch(`data/${name}.json`);
  if (!res.ok) throw new Error(`${name}.json: ${res.status}`);
  return res.json();
}

let lexicon, gallery, results;
try {
  [lexicon, gallery, results] = await Promise.all(["lexicon", "gallery", "results"].map(load));
} catch (err) {
  document.querySelector("main").prepend(h("div", { class: "wrap", style: { paddingTop: "40px" } },
    h("div", { class: "card" }, h("h2", null, "The data files could not be loaded"),
      h("p", null, "This page reads JSON files, which browsers block when a page is opened straight from disk. Serve the ",
        h("code", null, "site"), " folder instead: ", h("code", null, "npm start"), " (or ",
        h("code", null, "python -m http.server --directory site"), ") and open http://localhost:8090."),
      h("p", { class: "note" }, String(err)))));
  throw err;
}
const rules = createRules(lexicon);

const state = {
  id: "station", cutIndex: 0, detector: "lists", method: "tok", punctArcs: false,
  sim: { tA: 3, gap: 5, tB: 3, hold: defaultHold(8), mode: "new" },
};
const example = () => gallery.find((g) => g.id === state.id) ?? gallery[0];
const verdictOf = (cut) => (state.detector === "parse" && example().lang === "en" ? cut.parse : cut.lists);
const isHold = (cut) => !verdictOf(cut)[0];
const short = (text, n = 64) => (Array.from(text).length > n ? Array.from(text).slice(0, n - 1).join("") + "…" : text);

/** The cut to show first: a held pause after "the" if there is one (the clearest case), otherwise the first held cut. */
function firstHeldCut() {
  const cuts = example().cuts;
  const i = cuts.findIndex((c) => isHold(c) && /\bthe$/i.test(c.first));
  const j = i >= 0 ? i : cuts.findIndex(isHold);
  return j < 0 ? 0 : j;
}

/* ---------- sentence pickers ---------- */
const pickers = ["pick-story", "pick-cuts", "pick-methods"].map((id) => document.getElementById(id));
for (const pick of pickers) {
  for (const ex of gallery) pick.append(h("option", { value: ex.id }, `${LANG_NAME[ex.lang]} · ${short(ex.text)}`));
  pick.addEventListener("change", () => {
    state.id = pick.value;
    state.cutIndex = firstHeldCut();
    renderAll();
  });
}

const storyCutPick = document.getElementById("pick-story-cut");
function fillStoryCuts() {
  const ex = example();
  clear(storyCutPick, ex.cuts.map((c, k) => h("option", { value: String(k) },
    `after “${c.first.split(" ").slice(-3).join(" ")}”  ${isHold(c) ? "⏸ held" : "✓ sent on"}`)));
  storyCutPick.value = String(state.cutIndex);
}
storyCutPick.addEventListener("change", () => selectCut(Number(storyCutPick.value)));

function verdictChip(done, label) {
  return done
    ? h("span", { class: "verdict send" }, "✓ ", label ?? "Send on")
    : h("span", { class: "verdict hold" }, "⏸ ", label ?? "Hold");
}

/* ---------- 1. where would it cut ---------- */
function renderCutSentence() {
  const ex = example();
  const words = ex.text.split(/\s+/);
  const box = document.getElementById("cut-explorer");
  const parseOk = ex.lang === "en";
  document.getElementById("detector-wrap").hidden = !parseOk;
  const row = h("div", { class: "sentence", role: "group", "aria-label": "Sentence with possible cut points" });
  words.forEach((word, k) => {
    row.append(h("span", { class: "w" }, word));
    if (k < words.length - 1) {
      const cut = ex.cuts[k];
      const held = isHold(cut);
      row.append(h("button", {
        class: "gap " + (held ? "held" : "send"), type: "button", "aria-pressed": String(k === state.cutIndex),
        "aria-label": `Cut after “${word}”: ${held ? "hold" : "send on"}. ${verdictOf(cut)[1]}`, dataset: { k },
        onclick: () => selectCut(k),
        onkeydown: (e) => {
          if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
          e.preventDefault();
          const next = Math.max(0, Math.min(ex.cuts.length - 1, k + (e.key === "ArrowRight" ? 1 : -1)));
          selectCut(next, true);
        },
      }));
    }
  });
  const heldCount = ex.cuts.filter(isHold).length;
  clear(box, row,
    h("div", { class: "legend" },
      h("span", null, h("i", { class: "l-hold" }), "hold: the clause cannot be finished here"),
      h("span", null, h("i", { class: "l-send" }), "send on: could be a complete clause"),
      h("span", null, "← → move between cuts")),
    h("p", { class: "summary" }, `${heldCount} of ${ex.cuts.length} possible cut points would be held.`),
    h("div", { id: "cut-detail" }));
  renderCutDetail();
}

function selectCut(k, focus = false) {
  state.cutIndex = k;
  document.querySelectorAll("#cut-explorer .gap").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.k) === k)));
  if (focus) document.querySelector(`#cut-explorer .gap[data-k="${k}"]`)?.focus();
  storyCutPick.value = String(k);
  renderCutDetail();
  renderSim();
  story.render();
}

function renderCutDetail() {
  const ex = example();
  const cut = ex.cuts[state.cutIndex];
  if (!cut) return;
  const [doneLists, whyLists] = cut.lists;
  const [doneParse, whyParse] = cut.parse;
  const differs = ex.lang === "en" && (doneLists !== doneParse || whyLists !== whyParse);
  const final = verdictOf(cut);
  clear(document.getElementById("cut-detail"),
    h("div", { class: "detail" },
      h("div", { class: "slice a" }, h("small", null, "Slice A: what was said before the pause"), cut.first),
      h("div", { class: "slice b" }, h("small", null, "Slice B: what the speaker says next"), cut.rest)),
    h("div", { class: "why" },
      h("div", { class: "row" }, h("b", null, "Word lists"), verdictChip(doneLists), h("span", null, whyLists)),
      ex.lang === "en" && h("div", { class: "row" + (differs ? " diff" : "") }, h("b", null, "Dependency parse"),
        verdictChip(doneParse), h("span", null, whyParse), differs && h("em", { class: "note" }, " (the parse changes the verdict)")),
      h("div", { class: "row plain" }, h("b", null, "In plain words"), plainReason(final[1])),
      h("div", { class: "row" }, h("b", null, "So the system"),
        final[0] ? "sends slice A to translation straight away."
          : "holds slice A and waits for slice B, then translates them as one clause (see “Hold & merge”).")));
}

/* ---------- 2. the methods ---------- */
const POS_CLASS = { NOUN: "noun", PROPN: "noun", VERB: "verb", AUX: "verb", ADP: "func", DET: "func", CCONJ: "func", SCONJ: "func",
  PART: "func", PRON: "func", ADJ: "mod", ADV: "mod", NUM: "num", X: "x", PUNCT: "x" };
const REL = { nsubj: "nominal subject", nsubjpass: "passive subject", dobj: "direct object", pobj: "object of a preposition",
  prep: "preposition attached to its head", det: "determiner", amod: "adjective modifier", advmod: "adverb modifier", aux: "auxiliary",
  auxpass: "passive auxiliary", neg: "negation", compound: "compound noun part", poss: "possessor", cc: "coordinating conjunction",
  conj: "conjunct", mark: "subordinating marker", advcl: "adverbial clause", relcl: "relative clause", ccomp: "clausal complement",
  xcomp: "open clausal complement", acomp: "adjectival complement", attr: "attribute", agent: "agent of a passive", npadvmod: "noun used as adverb",
  nummod: "number modifier", quantmod: "quantifier modifier", punct: "punctuation", pcomp: "complement of a preposition",
  prt: "particle", dative: "indirect object", appos: "apposition", acl: "clause modifying a noun", case: "case marker", ROOT: "root of the sentence" };
const ENT = { PERSON: "a person", GPE: "country, city or state", LOC: "a place", ORG: "an organisation", FAC: "a facility", NORP: "a nationality or group",
  DATE: "a date", TIME: "a time", CARDINAL: "a number", ORDINAL: "an ordinal", MONEY: "money", PERCENT: "a percentage", QUANTITY: "a quantity",
  EVENT: "an event", PRODUCT: "a product", LANGUAGE: "a language", LAW: "a law", WORK_OF_ART: "a work of art" };

function analysisOf(ex) {
  if (ex.backend === "spacy") return { backend: "spacy", tokens: ex.analysis.tokens, chunks: ex.analysis.chunks, entities: ex.analysis.entities, keywords: ex.keywords };
  const a = rules.analyse(ex.text, ex.lang);
  return { backend: "rules", tokens: a.tokens, chunks: [], entities: [], keywords: rules.keywords(a) };
}
const closedFor = (lang, tok) => Boolean((lexicon.closedClass[lang] ?? {})[tok.text.toLowerCase().replace(/’/g, "'")]);
const unavailable = (what) => h("div", { class: "unavailable" }, what);
const needsParser = (ex, what) => unavailable(`${what} needs a trained parser, and Polyglot Relay has one only for English. For ${LANG_NAME[ex.lang]} the rule layer works with word lists alone, so this view is empty. Pick an English sentence to see it.`);

/** "ADP  preposition · at, in, of" for the tags that occur in these tokens. */
function tagKey(tokens) {
  const present = [...new Set(tokens.map((t) => t.pos))].filter((p) => TAGS[p] && p !== "X" && p !== "PUNCT");
  return h("div", { class: "tagkey" }, h("b", null, "Tag key: "), present.map((p) => h("span", null, h("code", null, p), ` ${TAGS[p].name}`, TAGS[p].eg ? ` (${TAGS[p].eg})` : "")));
}

function chip(tok, extra = {}) {
  const cls = ["chip", `pos-${POS_CLASS[tok.pos] ?? "x"}`, extra.closed && "closed", extra.stop && "stop", extra.kw && "kw"].filter(Boolean).join(" ");
  const info = TAGS[tok.pos];
  const title = info ? `${tok.pos}: ${info.name}${info.eg ? ` (for example ${info.eg})` : ""}` : null;
  return h("span", { class: cls, title }, h("b", null, tok.text), extra.sub !== undefined ? h("small", null, extra.sub) : null, extra.after);
}

const METHODS = [
  { id: "tok", name: "Tokenization", what: "Cut the text into words and punctuation marks: the base every other step builds on.",
    use: ["tokenize() in linguistics.py. Language-aware: Thai, Burmese, Khmer and Lao are written without spaces, so the rule layer can only return space-separated phrases there; real word segmentation would need a dictionary segmenter this project does not ship."],
    render(ex, a) {
      const ruleToks = rules.tokenize(ex.text);
      return [
        h("div", { class: "chips" }, a.tokens.map((t, i) => chip(t, { sub: String(i + 1) }))),
        a.backend === "spacy" && [
          h("p", { class: "note" }, "Above: the spaCy tokenizer. Below: the dependency-free rule layer used for the other languages. They differ on contractions and attached punctuation."),
          h("div", { class: "chips" }, ruleToks.map((t, i) => chip({ text: t, pos: "X" }, { sub: String(i + 1) }))),
        ],
        ["th", "my", "km", "lo"].includes(ex.lang) && h("p", { class: "note warn" }, "Each piece here is a phrase between spaces, not a word."),
      ];
    } },
  { id: "morph", name: "Morphological analysis", what: "Reduce each word to its dictionary form (lemma) and read its grammatical features: plural, tense, person.",
    use: ["The lemma makes “museums” and “museum” one key term in keywords() and in the per-room glossary candidates at GET /api/entities. Only English has a lemmatiser here."],
    render(ex, a) {
      if (a.backend !== "spacy") return unavailable(`No lemmatiser or morphological analyser for ${LANG_NAME[ex.lang]}: the rule layer just lowercases words. Pick an English sentence to see lemmas and features.`);
      return h("table", { class: "tbl" },
        h("thead", null, h("tr", null, ["Word", "Lemma", "Features"].map((c) => h("th", { scope: "col" }, c)))),
        h("tbody", null, a.tokens.filter((t) => t.pos !== "PUNCT").map((t) => h("tr", null,
          h("th", { scope: "row" }, t.text),
          h("td", null, t.lemma.toLowerCase() === t.text.toLowerCase() ? h("span", { class: "note" }, "same") : h("b", null, t.lemma)),
          h("td", { class: "mono" }, t.morph ? t.morph.split("|").join(" · ") : "—")))));
    } },
  { id: "pos", name: "POS tagging", what: "Label every word with its part of speech.",
    use: ["The completeness check looks at the last word. A determiner, preposition, conjunction or auxiliary at the end (“…at the”, “…and”, “…will”) means the clause cannot be finished. Words with a dashed outline are in the closed-class list: a clause cannot end on them."],
    render(ex, a) {
      return [
        h("div", { class: "chips" }, a.tokens.map((t) => chip(t, { sub: t.pos === "PUNCT" ? "" : tagName(t.pos), closed: closedFor(ex.lang, t) && t.pos !== "PUNCT" }))),
        tagKey(a.tokens),
        h("div", { class: "key" }, [["nouns", "var(--pos-noun)"], ["verbs & auxiliaries", "var(--pos-verb)"], ["function words", "var(--pos-func)"], ["adjectives & adverbs", "var(--pos-mod)"], ["numbers", "var(--pos-num)"], ["other / unknown", "var(--pos-other)"]]
          .map(([n, c]) => h("span", { style: { "--c": c } }, n))),
        a.backend !== "spacy" && h("p", { class: "note warn" }, `No tagger for ${LANG_NAME[ex.lang]}: the rule layer only knows closed-class words, so everything else is X (unknown).`),
      ];
    } },
  { id: "dep", name: "Dependency parsing", what: "Link each word to the word it depends on, and name the relation. Chosen over constituency parsing: it is fast, copes with the fragments a microphone produces, and Universal Dependencies covers many languages.",
    use: ["_parse_verdict(): a preposition left without an object, a subordinate clause (“if…”, “because…”) with no main clause yet, or six or more words with no verb all mean “not finished”. English only."],
    render(ex, a) {
      if (a.backend !== "spacy") return needsParser(ex, "A dependency parse");
      const present = [...new Set(a.tokens.map((t) => t.dep))].filter((d) => REL[d] && (state.punctArcs || d !== "punct"));
      return [
        h("label", { class: "note" }, h("input", { type: "checkbox", checked: state.punctArcs,
          onchange: (e) => { state.punctArcs = e.target.checked; renderMethods(); } }), " Show punctuation arcs"),
        h("div", { class: "arcs" }, arcDiagram(a.tokens, { punct: state.punctArcs })),
        tagKey(a.tokens),
        h("p", { class: "note" }, "Arrows point at the dependent word; the red line marks the root. Recorded output of spaCy en_core_web_sm."),
        h("p", { class: "note" }, present.map((d, i) => [h("code", null, d), ` ${REL[d]}`, i < present.length - 1 ? " · " : ""])),
      ];
    } },
  { id: "stop", name: "Stop-word removal", what: "Drop the very common words (the, of, not, will) to see which words carry the content.",
    use: ["keywords() only, to pick key terms. It is never applied to text sent for translation: removing “not” or “the” changes the meaning and the grammar the translators work from."],
    render(ex, a) {
      const kw = new Set(a.keywords);
      const stripped = a.tokens.filter((t) => !t.stop && t.pos !== "PUNCT").map((t) => t.text).join(" ");
      const nothing = a.tokens.every((t) => !t.stop);
      return [
        h("div", { class: "chips" }, a.tokens.map((t) => chip(t, { stop: t.stop, kw: kw.has(t.lemma.toLowerCase()) && !t.stop }))),
        h("div", { class: "key" }, h("span", { style: { "--c": "var(--surface-2)" } }, "struck through = stop word"), h("span", { style: { "--c": "var(--send-soft)" } }, "green outline = key term")),
        h("div", { class: "cmp" },
          h("div", { class: "line yes" }, h("small", null, "What is sent to translation"), ex.text),
          h("div", { class: "line no" }, h("small", null, "If stop words were removed (never done)"), nothing ? "(no stop-word list for this language: nothing would be removed)" : stripped || "(nothing left)")),
        h("p", null, h("b", null, "Key terms: "), a.keywords.length ? a.keywords.join(", ") : "none"),
      ];
    } },
  { id: "chunk", name: "Chunking", what: "Group words into noun phrases: “the old station”, “two museums”.",
    use: ["Noun phrases are counted per room as key terms and offered at GET /api/entities, so the terms a session keeps using can go into the glossary."],
    render(ex, a) {
      if (a.backend !== "spacy") return needsParser(ex, "Chunking");
      return [h("p", { class: "span-line" }, markup(ex.text, a.chunks.map((c) => ({ ...c, cls: "hl-chunk" })))),
        h("p", null, h("b", null, "Noun chunks: "), a.chunks.map((c) => c.text).join(" · ") || "none")];
    } },
  { id: "ner", name: "Named-entity recognition", what: "Find the names of people, places and organisations, and the dates and numbers.",
    use: ["Names (people, places, organisations, events…) are counted per room and offered as glossary candidates, so a name is translated the same way every time. Dates and numbers are recognised but not offered."],
    render(ex, a) {
      if (a.backend !== "spacy") return needsParser(ex, "Named-entity recognition");
      const isName = (e) => lexicon.nameLabels.includes(e.label);
      return [
        h("p", { class: "span-line" }, markup(ex.text, a.entities.map((e) => ({ ...e, cls: "hl-ent" + (isName(e) ? "" : " other"), tag: e.label })))),
        a.entities.length
          ? h("table", { class: "tbl" }, h("thead", null, h("tr", null, ["Entity", "Type", "Glossary candidate?"].map((c) => h("th", { scope: "col" }, c)))),
            h("tbody", null, a.entities.map((e) => h("tr", null, h("th", { scope: "row" }, e.text),
              h("td", null, `${e.label}: ${ENT[e.label] ?? ""}`), h("td", null, isName(e) ? "✓ yes" : "no")))))
          : h("p", { class: "note" }, "No entities in this sentence."),
      ];
    } },
];

/** Text with highlighted character spans (non-overlapping). */
function markup(text, spans) {
  const out = [];
  let at = 0;
  for (const sp of [...spans].sort((a, b) => a.start - b.start)) {
    if (sp.start < at) continue;
    out.push(text.slice(at, sp.start));
    out.push(h("span", { class: sp.cls }, text.slice(sp.start, sp.end), sp.tag && h("sup", null, sp.tag)));
    at = sp.end;
  }
  out.push(text.slice(at));
  return out;
}

function renderMethods() {
  const tabs = document.getElementById("method-tabs");
  const panel = document.getElementById("method-panel");
  clear(tabs, METHODS.map((m, i) => h("button", {
    type: "button", role: "tab", id: `tab-${m.id}`, "aria-selected": String(m.id === state.method), "aria-controls": "method-panel",
    tabindex: m.id === state.method ? "0" : "-1",
    onclick: () => { state.method = m.id; renderMethods(); },
    onkeydown: (e) => {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      e.preventDefault();
      state.method = METHODS[(i + (e.key === "ArrowRight" ? 1 : METHODS.length - 1)) % METHODS.length].id;
      renderMethods();
      document.getElementById(`tab-${state.method}`).focus();
    },
  }, h("span", { class: "n" }, i + 1), m.name)));
  const m = METHODS.find((x) => x.id === state.method);
  const ex = example();
  panel.setAttribute("aria-labelledby", `tab-${m.id}`);
  clear(panel, h("h3", null, m.name), h("p", { class: "note" }, m.what), m.render(ex, analysisOf(ex)),
    h("div", { class: "usage" }, h("b", null, "In Polyglot Relay: "), m.use));
}

/* ---------- 3. hold and merge ---------- */
const PRESETS = [
  { name: "Speaker carries straight on", v: { tA: 3, gap: 5, tB: 3, hold: defaultHold(8), mode: "new" } },
  { name: "Speaker really stopped", v: { tA: 3, gap: 16, tB: 3, hold: defaultHold(8), mode: "new" } },
  { name: "Busy transcriber", v: { tA: 4, gap: 9, tB: 12, hold: defaultHold(8), mode: "new" } },
  { name: "The first version’s mistake", v: { tA: 3, gap: 5, tB: 5, hold: defaultHold(8), mode: "old" } },
];
const SLIDERS = [
  { key: "tA", label: "Transcribing slice A takes", min: 1, max: 14, step: 0.5, unit: "s" },
  { key: "gap", label: "Slice B’s audio reaches the server at", min: 1, max: 24, step: 0.5, unit: "s" },
  { key: "tB", label: "Transcribing slice B takes", min: 1, max: 14, step: 0.5, unit: "s" },
  { key: "hold", label: "Wait limit (POLYGLOT_SYNTAX_HOLD_SECONDS)", min: 2, max: 20, step: 0.5, unit: "s" },
];

function buildSimControls() {
  clear(document.getElementById("presets"), PRESETS.map((p) => h("button", { type: "button", class: "btn",
    onclick: () => { Object.assign(state.sim, p.v); buildSimControls(); renderSim(); } }, p.name)));
  clear(document.getElementById("sliders"),
    h("div", { class: "field" }, "Rule",
      h("div", { class: "seg", role: "radiogroup", "aria-label": "Which version of the rule" },
        [["new", "Now: counted from the audio"], ["old", `First version: fixed ${OLD_FIXED_WAIT} s`]].map(([v, label]) =>
          h("label", null, h("input", { type: "radio", name: "simmode", value: v, checked: state.sim.mode === v,
            onchange: () => { state.sim.mode = v; renderSim(); } }), h("span", null, label))))),
    SLIDERS.map((sl) => {
      const out = h("span", { class: "rangeval" }, `${state.sim[sl.key]} ${sl.unit}`);
      const input = h("input", { type: "range", min: sl.min, max: sl.max, step: sl.step, value: state.sim[sl.key], id: `sim-${sl.key}`,
        oninput: (e) => { state.sim[sl.key] = Number(e.target.value); out.textContent = `${e.target.value} ${sl.unit}`; renderSim(); } });
      return h("label", { class: "field", for: `sim-${sl.key}` }, h("span", null, sl.label, " "), out, input);
    }));
}

function renderSim() {
  const ex = example();
  const cut = ex.cuts[state.cutIndex];
  if (!cut) return;
  const held = isHold(cut);
  const last = cut.first.split(" ").slice(-4).join(" ");
  clear(document.getElementById("sim-cut"),
    "Selected cut: slice A ends “…", h("b", null, last), "” ", verdictChip(!held, held ? "unfinished" : "finished"),
    held ? "" : " (a finished clause is not held: pick a dashed-amber gap in the first section to see a hold)");

  const params = { transcribeA: state.sim.tA, gap: state.sim.gap, transcribeB: state.sim.tB, hold: state.sim.hold, aComplete: !held };
  const r = simulate({ ...params, mode: state.sim.mode });
  const currentRule = state.sim.mode === "old" ? simulate({ ...params, mode: "new" }) : r;
  drawTimeline(r);

  const box = (cls, label, text) => h("div", { class: `slice ${cls}` }, h("small", null, label), text);
  const heading = { sent: `Finished clause: sent to translation at ${r.sentAt.toFixed(1)} s.`,
    merged: `Merged: A and B go to translation as one clause at ${r.sentAt.toFixed(1)} s.`,
    alone: `Sent alone at ${r.sentAt.toFixed(1)} s: the translators get a fragment, and B arrives separately.` }[r.outcome];
  const out = document.getElementById("outcome");
  out.className = `outcome ${r.outcome}`;
  clear(out, h("b", null, heading),
    r.outcome === "merged" && h("div", { class: "slicebar", style: { marginTop: "10px" } }, box("ab", "Translated together", `${cut.first} ${cut.rest}`)),
    r.outcome === "alone" && h("div", { class: "slicebar", style: { marginTop: "10px" } }, box("a bad", "A, on its own", cut.first), box("b bad", "B, later", cut.rest)),
    r.outcome === "alone" && state.sim.mode === "old" && currentRule.outcome === "merged" &&
      h("p", { class: "note warn" }, `With the current rule this would have merged: slice B reached the server at ${state.sim.gap} s, before the wait of ${state.sim.hold} s ended. The first version started its ${OLD_FIXED_WAIT} s timer only when A’s transcript was ready, and did not notice that B was still being transcribed.`),
    h("ol", { class: "events" }, r.events.map((e) => h("li", null, h("b", null, `${e.t.toFixed(1)} s`), "  ", e.label))));
}

function drawTimeline(r) {
  const W = 760, x0 = 96, x1 = 740;
  const maxT = Math.max(20, Math.ceil(Math.max(r.bBack, r.sentAt, r.deadline ?? 0) + 2));
  const X = (t) => x0 + (t / maxT) * (x1 - x0);
  const svg = s("svg", { viewBox: `0 0 ${W} 232`, role: "img",
    "aria-label": `Timeline. ${r.events.map((e) => `${e.t.toFixed(1)} seconds: ${e.label}`).join(". ")}` });
  for (let t = 0; t <= maxT; t += 2) {
    svg.append(s("line", { class: "tick", x1: X(t), x2: X(t), y1: 28, y2: 190 }));
    svg.append(s("text", { class: "muted", x: X(t), y: 208, "text-anchor": "middle" }, String(t)));
  }
  svg.append(s("text", { class: "muted", x: x1, y: 226, "text-anchor": "end" }, "seconds since slice A’s audio reached the server"));
  const lane = (y, label) => svg.append(s("text", { x: 8, y: y + 19 }, label));
  lane(40, "Slice A"); lane(88, "Slice B"); lane(136, "Wait");
  svg.append(s("rect", { class: "bar-a", x: X(0), y: 40, width: X(r.aBack) - X(0), height: 28, rx: 6 }));
  svg.append(s("text", { x: X(0) + 8, y: 58 }, "transcribing"));
  svg.append(s("path", { class: "bar-b", d: `M${X(r.gap)},84 l-5,-6 h10 z` }));
  svg.append(s("rect", { class: "bar-b", x: X(r.gap), y: 88, width: Math.max(2, X(r.bBack) - X(r.gap)), height: 28, rx: 6 }));
  svg.append(s("text", { x: X(r.gap) + 8, y: 106 }, "transcribing"));
  if (r.held) {
    const endT = r.outcome === "merged" ? r.sentAt : r.flushAt;
    svg.append(s("rect", { class: "hold", x: X(r.aBack), y: 136, width: Math.max(2, X(endT) - X(r.aBack)), height: 28, rx: 6 }));
    svg.append(s("text", { x: X(r.aBack) + 8, y: 154 }, "held, waiting for slice B"));
    if (r.deadline != null) {
      svg.append(s("line", { class: "deadline", x1: X(r.deadline), x2: X(r.deadline), y1: 28, y2: 190 }));
      svg.append(s("text", { class: "muted", x: X(r.deadline) + 5, y: 38 }, "wait ends"));
    }
  }
  const good = r.outcome !== "alone";
  svg.append(s("path", { class: good ? "out" : "out-alone", d: `M${X(r.sentAt)},166 l8,9 l-8,9 l-8,-9 z` }));
  svg.append(s("text", { x: Math.min(X(r.sentAt) + 14, W - 130), y: 180 }, r.outcome === "merged" ? "merged, sent" : r.outcome === "sent" ? "sent" : "sent alone"));
  clear(document.getElementById("timeline"), svg);
}

/* ---------- 4. playground ---------- */
const PLAY_EXAMPLES = {
  en: ["We will meet at the", "We will meet at the station.", "Because", "He said -", "The reasons are:", "I know that"],
  id: ["Kami akan bertemu di", "Kami akan bertemu di aula utama.", "Rapat dimulai karena"],
  ms: ["Dia pergi kerana", "Kami akan bertemu di dewan utama."],
  vi: ["Chúng tôi sẽ gặp nhau tại", "Anh ấy đi học và"],
  tl: ["Pupunta kami sa", "Kumain siya ng prutas."],
  th: ["สวัสดีครับ ทุกคน และ"], my: ["မင်္ဂလာပါ။"], km: ["សួស្តី"], lo: ["ສະບາຍດີ"],
};

function renderPlay() {
  const lang = document.getElementById("play-lang").value;
  const text = document.getElementById("play-text").value;
  const a = rules.analyse(text, lang);
  const kws = rules.keywords(a);
  const cuts = rules.cutMap(text, lang);
  const words = rules.words(text);
  const prefixes = words.map((w, i) => {
    const done = i === words.length - 1 ? a.complete : cuts[i].lists[0];
    return h("span", { class: done ? "s" : "h", title: done ? "send on" : "hold" }, `${done ? "✓" : "⏸"} ${w}`);
  });
  clear(document.getElementById("play-examples"), PLAY_EXAMPLES[lang].map((t) => h("button", { type: "button", class: "btn",
    onclick: () => { document.getElementById("play-text").value = t; renderPlay(); } }, short(t, 34))));
  clear(document.getElementById("play-out"),
    h("div", { class: "verdict-big", id: "play-verdict", "aria-live": "polite" }, verdictChip(a.complete, a.complete ? "Send on" : "Hold"), h("span", null, a.reason)),
    h("div", null, h("b", null, "Tokens "), h("span", { class: "note" }, "(dashed = closed-class word: a clause cannot end on it · struck through = stop word)"),
      h("div", { class: "chips" }, a.tokens.map((t) => chip(t, { sub: t.pos === "X" || t.pos === "PUNCT" ? "" : tagName(t.pos), closed: closedFor(lang, t) && t.pos !== "PUNCT", stop: t.stop })))),
    words.length > 1 && h("div", null, h("b", null, "If the microphone had cut after each word"), h("div", { class: "prefixes", style: { marginTop: "6px" } }, prefixes)),
    h("div", null, h("b", null, "Key terms: "), kws.length ? kws.join(", ") : "none"));
}

document.getElementById("play-text").addEventListener("input", renderPlay);
document.getElementById("play-lang").addEventListener("change", () => {
  document.getElementById("play-text").value = PLAY_EXAMPLES[document.getElementById("play-lang").value][0];
  renderPlay();
});
document.querySelectorAll("input[name=detector]").forEach((r) => r.addEventListener("change", () => {
  state.detector = r.value;
  state.cutIndex = firstHeldCut();
  renderAll();
}));

/* ---------- 5. evidence ---------- */
document.getElementById("evidence-intro").textContent =
  "The word lists were written while reading FLEURS sentences whose id ends in 0–6. Everything below comes only from sentences ending in 7–9, which I did not open until the rules were frozen " +
  `(about 100 per language; ${results.mt.engine} for translation).`;
renderEvidence(document.getElementById("charts"), results);

function renderAll() {
  pickers.forEach((p) => { p.value = state.id; });
  document.querySelectorAll("input[name=detector]").forEach((r) => { r.checked = r.value === state.detector; });
  renderCutSentence();
  renderMethods();
  renderSim();
  fillStoryCuts();
  story.render();
}

const story = mountStory(document.getElementById("story-root"), {
  context() {
    const ex = example();
    const cut = ex.cuts[state.cutIndex];
    return { ex, cut, held: isHold(cut), rules, hold: defaultHold(8) };
  },
});

state.cutIndex = firstHeldCut();
buildSimControls();
renderAll();
renderPlay();
mountQuiz(document.getElementById("quiz-root"), gallery);
const heroEx = gallery.find((g) => g.id === "station");
// the textbook case: a pause right after "at the", which the system holds
const heroCut = heroEx.cuts.find((c) => !c.parse[0] && c.first.endsWith(" the"));
mountReplay(document.getElementById("replay"), { sentence: heroEx.text, pauseAfter: heroCut.after });

/* ---------- 30-second summary: numbers come from the results file, so they cannot drift ---------- */
{
  const gains = Object.values(results.mt.targets).map((t) => t.difference.hold_parse_minus_split[0]);
  const alarms = Object.values(results.completeness).flatMap((r) => Object.values(r.detectors).map((d) => d.falseAlarm));
  clear(document.getElementById("tl-result"),
    "On held-out sentences, holding improved translation quality by ", h("b", null, `+${Math.min(...gains).toFixed(1)} to +${Math.max(...gains).toFixed(1)} chrF`),
    " and wrongly held at most ", h("b", null, `${Math.max(...alarms)}%`), " of finished sentences. A modest gain: the grammar parse added little beyond the word lists.");
}

/* ---------- reading position: highlight the section in view, and a thin progress bar ---------- */
{
  const links = [...document.querySelectorAll("#nav a")];
  const byId = new Map(links.map((a) => [a.getAttribute("href").slice(1), a]));
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) {
      const current = byId.get(e.target.id);
      links.forEach((a) => a.classList.toggle("current", a === current));
      const nav = current?.parentElement;
      if (nav && nav.scrollWidth > nav.clientWidth) nav.scrollTo({ left: current.offsetLeft - 40, behavior: "smooth" });
    }
  }, { rootMargin: "-25% 0px -65% 0px" });
  byId.forEach((_, id) => { const el = document.getElementById(id); if (el) io.observe(el); });
  const bar = document.getElementById("progress");
  const update = () => { const max = document.documentElement.scrollHeight - innerHeight; bar.style.transform = `scaleX(${max > 0 ? Math.min(1, scrollY / max) : 0})`; };
  addEventListener("scroll", update, { passive: true });
  update();
}
