import { createRules } from "./rules.js";
import { arcDiagram } from "./arcs.js";
import { renderEvidence } from "./charts.js";
import { h, clear } from "./dom.js";
import { tagName, plainReason } from "./plain.js";
import { mountStory } from "./story.js";
import { mountQuiz } from "./quiz.js";
import { parseChecks, systemVsParse } from "./parse-model.js";
import { LANG_NAME, chip, tagKey, unavailable, createViews } from "./views.js";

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
const views = createViews({ rules, lexicon });

const state = { id: "station", cutIndex: 0, detector: "lists", method: "tok", punctArcs: false };
const example = () => gallery.find((g) => g.id === state.id) ?? gallery[0];
const verdictOf = (cut) => (state.detector === "parse" && example().lang === "en" ? cut.parse : cut.lists);
const isUnfinished = (cut) => !verdictOf(cut)[0];
const short = (text, n = 64) => (Array.from(text).length > n ? Array.from(text).slice(0, n - 1).join("") + "…" : text);

/** The stopping point to show first: right after "the" if the clause is unfinished there (the clearest case), otherwise the first unfinished one. */
function firstUnfinishedCut() {
  const cuts = example().cuts;
  const i = cuts.findIndex((c) => isUnfinished(c) && /\bthe$/i.test(c.first));
  const j = i >= 0 ? i : cuts.findIndex(isUnfinished);
  return j < 0 ? 0 : j;
}

/* ---------- sentence pickers ---------- */
const pickers = ["pick-story", "pick-cuts", "pick-parse", "pick-methods"].map((id) => document.getElementById(id));
for (const pick of pickers) {
  for (const ex of gallery) pick.append(h("option", { value: ex.id }, `${LANG_NAME[ex.lang]} · ${short(ex.text)}`));
  pick.addEventListener("change", () => {
    state.id = pick.value;
    state.cutIndex = firstUnfinishedCut();
    renderAll();
  });
}

const cutPicks = ["pick-story-cut", "pick-parse-cut"].map((id) => document.getElementById(id));
function fillCutPicks() {
  const ex = example();
  for (const pick of cutPicks) {
    const unfinished = (c) => !(ex.lang === "en" ? c.parse : c.lists)[0];   // what the system itself decides
    clear(pick, ex.cuts.map((c, k) => h("option", { value: String(k) },
      `after “${c.first.split(" ").slice(-3).join(" ")}”  ${unfinished(c) ? "⏸ unfinished" : "✓ finished"}`)));
    pick.value = String(state.cutIndex);
  }
}
for (const pick of cutPicks) pick.addEventListener("change", () => selectCut(Number(pick.value)));

function verdictChip(finished, label) {
  return finished
    ? h("span", { class: "verdict send" }, "✓ ", label ?? "Finished")
    : h("span", { class: "verdict hold" }, "⏸ ", label ?? "Unfinished");
}

/* ---------- 1. where would the text stop ---------- */
function renderCutSentence() {
  const ex = example();
  const words = ex.text.split(/\s+/);
  const box = document.getElementById("cut-explorer");
  const parseOk = ex.lang === "en";
  document.getElementById("detector-wrap").hidden = !parseOk;
  const row = h("div", { class: "sentence", role: "group", "aria-label": "Sentence with possible stopping points" });
  words.forEach((word, k) => {
    row.append(h("span", { class: "w" }, word));
    if (k < words.length - 1) {
      const cut = ex.cuts[k];
      const unfinished = isUnfinished(cut);
      row.append(h("button", {
        class: "gap " + (unfinished ? "held" : "send"), type: "button", "aria-pressed": String(k === state.cutIndex),
        "aria-label": `Text stops after “${word}”: ${unfinished ? "unfinished" : "finished"}. ${verdictOf(cut)[1]}`, dataset: { k },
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
  const count = ex.cuts.filter(isUnfinished).length;
  clear(box, row,
    h("div", { class: "legend" },
      h("span", null, h("i", { class: "l-hold" }), "unfinished: the clause cannot be finished here"),
      h("span", null, h("i", { class: "l-send" }), "finished: could be a complete clause"),
      h("span", null, "← → move between stopping points")),
    h("p", { class: "summary" }, `${count} of ${ex.cuts.length} possible stopping points would be judged unfinished.`),
    h("div", { id: "cut-detail" }));
  renderCutDetail();
}

function selectCut(k, focus = false) {
  state.cutIndex = k;
  document.querySelectorAll("#cut-explorer .gap").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.k) === k)));
  if (focus) document.querySelector(`#cut-explorer .gap[data-k="${k}"]`)?.focus();
  cutPicks.forEach((pick) => { pick.value = String(k); });
  renderCutDetail();
  renderParse();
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
      h("div", { class: "slice a" }, h("small", null, "The text so far"), cut.first),
      h("div", { class: "slice b" }, h("small", null, "What the speaker says next"), cut.rest)),
    h("div", { class: "why" },
      h("div", { class: "row" }, h("b", null, "Word lists"), verdictChip(doneLists), h("span", null, whyLists)),
      ex.lang === "en" && h("div", { class: "row" + (differs ? " diff" : "") }, h("b", null, "Dependency parse"),
        verdictChip(doneParse), h("span", null, whyParse), differs && h("em", { class: "note" }, " (the parse changes the verdict)")),
      h("div", { class: "row plain" }, h("b", null, "In plain words"), plainReason(final[1])),
      h("div", { class: "row" }, h("b", null, "So the module answers"),
        final[0] ? "finished: there is nothing more to wait for."
          : "unfinished: the rest of the clause has not been said yet.")));
}

/* ---------- 2. the parse ---------- */
const RUNG = { hit: "hold", no: "no", skipped: "skipped" };
const RUNG_ICON = { hit: "⏸", no: "·", skipped: "–" };

function renderParse() {
  const ex = example();
  const cut = ex.cuts[state.cutIndex];
  const root = document.getElementById("parse-root");
  if (!cut) return;
  if (!cut.tree) { clear(root, views.needsParser(ex, "A dependency parse")); return; }
  const r = parseChecks(cut.tree);
  const sys = systemVsParse(cut);
  const changed = ex.cuts.filter((c) => c.lists[0] !== c.parse[0]);
  clear(root,
    h("div", { class: "detail" }, h("div", { class: "slice a" }, h("small", null, "The text so far"), cut.first)),
    views.parseFragmentView(ex, cut),
    h("h3", null, "The five checks, in order"),
    h("ol", { class: "ladder" }, r.checks.map((c) => {
      const kind = c.hit ? "hit" : c.reached ? "no" : "skipped";
      return h("li", { class: `rung ${RUNG[kind]}` }, h("span", { class: "rung-i", "aria-hidden": "true" }, RUNG_ICON[kind]),
        h("span", null, h("b", null, c.question), kind !== "skipped" && h("span", { class: "note" }, " ", c.hit ? c.detail : "No."),
          kind === "skipped" && h("span", { class: "note" }, " Not needed: an earlier check already decided.")));
    })),
    h("div", { class: "answer" },
      h("p", { class: "verdict-line" }, h("b", null, "The system’s answer: "), verdictChip(sys.done), " ",
        h("span", { class: "note" }, plainReason(sys.why), sys.decidedBy === "lists" ? " (decided by the word lists, which run first)" : " (decided by the parse)")),
      h("p", { class: "verdict-line" }, "The parse on its own: ", verdictChip(r.done), " ", h("span", { class: "note" }, plainReason(r.why))),
      sys.parseMissed && h("p", { class: "callout" }, h("b", null, "The parse alone gets this one wrong. "),
        `Cut off here, spaCy read the last word “${sys.last.text}” as ${sys.last.pos} (attached as “${sys.last.dep}”), so none of the five checks fires. `,
        "It was trained on whole sentences and can mis-tag a word in a fragment. The word lists catch it, which is why they run first and why the parse only adds to them."),
      !sys.parseMissed && sys.decidedBy === "parse" && !sys.done && h("p", { class: "note" }, "The word lists found nothing here; only the parse sees that the clause is unfinished."),
      !sys.parseMissed && sys.decidedBy === "parse" && sys.done && h("p", { class: "note" }, "The word lists found nothing and the parse agrees: the clause could be finished.")),
    h("h3", null, "What the parse adds to the word lists in this sentence"),
    h("p", { class: "summary" }, changed.length
      ? `The parse changes ${changed.length} of ${ex.cuts.length} verdicts here: the stopping points highlighted below.`
      : `The parse changes none of the ${ex.cuts.length} verdicts in this sentence: the word lists already find every unfinished stopping point.`),
    h("div", { class: "tablewrap" }, h("table", { class: "tbl" },
      h("caption", { class: "sr-only" }, "Verdict at every stopping point, word lists and parse"),
      h("thead", null, h("tr", null, ["Text stops after", "Word lists", "Lists + parse"].map((c) => h("th", { scope: "col" }, c)))),
      h("tbody", null, ex.cuts.map((c, k) => h("tr", { class: (c.lists[0] !== c.parse[0] ? "diff" : "") + (k === state.cutIndex ? " now" : "") },
        h("th", { scope: "row" }, `“…${c.first.split(" ").slice(-3).join(" ")}”`),
        h("td", null, verdictChip(c.lists[0])), h("td", null, verdictChip(c.parse[0]), c.lists[0] !== c.parse[0] && h("span", { class: "note" }, ` ${plainReason(c.parse[1])}`))))))));
}

/* ---------- 3. the methods ---------- */
const REL = { nsubj: "nominal subject", nsubjpass: "passive subject", dobj: "direct object", pobj: "object of a preposition",
  prep: "preposition attached to its head", det: "determiner", amod: "adjective modifier", advmod: "adverb modifier", aux: "auxiliary",
  auxpass: "passive auxiliary", neg: "negation", compound: "compound noun part", poss: "possessor", cc: "coordinating conjunction",
  conj: "conjunct", mark: "subordinating marker", advcl: "adverbial clause", relcl: "relative clause", ccomp: "clausal complement",
  xcomp: "open clausal complement", acomp: "adjectival complement", attr: "attribute", agent: "agent of a passive", npadvmod: "noun used as adverb",
  nummod: "number modifier", quantmod: "quantifier modifier", punct: "punctuation", pcomp: "complement of a preposition",
  prt: "particle", dative: "indirect object", appos: "apposition", acl: "clause modifying a noun", case: "case marker", ROOT: "root of the sentence" };

const METHODS = [
  { id: "tok", name: "Tokenization", what: "Cut the text into words and punctuation marks: the base every other step builds on.",
    use: ["tokenize() in linguistics.py. The completeness check needs the last word, and every other method starts from tokens. Language-aware: Thai, Burmese, Khmer and Lao are written without spaces, so the rule layer can only return space-separated phrases there; real word segmentation would need a dictionary segmenter this project does not ship."],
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
  { id: "pos", name: "POS tagging", what: "Label every word with its part of speech.",
    use: ["The completeness check looks at the last word. A determiner, preposition, conjunction or auxiliary at the end (“…at the”, “…and”, “…will”) means the clause cannot be finished. Words with a dashed outline are in the closed-class list: a clause cannot end on them. Key terms keep only nouns, names, verbs and adjectives."],
    render(ex, a) {
      return [
        h("div", { class: "chips" }, a.tokens.map((t) => chip(t, { sub: t.pos === "PUNCT" ? "" : tagName(t.pos), closed: views.closedFor(ex.lang, t) && t.pos !== "PUNCT" }))),
        tagKey(a.tokens),
        h("div", { class: "key" }, [["nouns", "var(--pos-noun)"], ["verbs & auxiliaries", "var(--pos-verb)"], ["function words", "var(--pos-func)"], ["adjectives & adverbs", "var(--pos-mod)"], ["numbers", "var(--pos-num)"], ["other / unknown", "var(--pos-other)"]]
          .map(([n, c]) => h("span", { style: { "--c": c } }, n))),
        a.backend !== "spacy" && h("p", { class: "note warn" }, `No tagger for ${LANG_NAME[ex.lang]}: the rule layer only knows closed-class words, so everything else is X (unknown).`),
      ];
    } },
  { id: "dep", name: "Dependency parsing", what: "Link each word to the word it depends on, and name the relation. Chosen over constituency parsing: it is fast, copes with fragments of speech, and Universal Dependencies covers many languages.",
    use: ["_parse_verdict(): a preposition left without an object, a subordinate clause (“if…”, “because…”) with no main clause yet, or six or more words with no verb all mean “not finished”. English only."],
    render(ex, a) {
      if (a.backend !== "spacy") return views.needsParser(ex, "A dependency parse");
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
  { id: "lemma", name: "Lemmatization", what: "Reduce each word to its dictionary form, its lemma: “museums” → “museum”, “visited” → “visit”.",
    use: ["keywords() counts lemmas, so “museums” and “museum” are one key term in a session’s list (GET /api/entities). Only English has a lemmatiser here. spaCy also reads grammatical features such as plural and tense, but the system does not use them."],
    render(ex, a) {
      if (a.backend !== "spacy") return unavailable(`No lemmatiser for ${LANG_NAME[ex.lang]}: the rule layer just lowercases words. Pick an English sentence to see lemmas.`);
      return h("table", { class: "tbl" },
        h("thead", null, h("tr", null, ["Word", "Lemma"].map((c) => h("th", { scope: "col" }, c)))),
        h("tbody", null, a.tokens.filter((t) => t.pos !== "PUNCT").map((t) => h("tr", null,
          h("th", { scope: "row" }, t.text),
          h("td", null, t.lemma.toLowerCase() === t.text.toLowerCase() ? h("span", { class: "note" }, "same") : h("b", null, t.lemma))))));
    } },
  { id: "stop", name: "Stop-word removal", what: "Set aside the very common words (the, of, not, will) to see which words carry the content.",
    use: ["keywords() only, to pick key terms. The sentence itself is never changed: removing “not” or “the” would change what it says, so stop words are only skipped when choosing terms."],
    render(ex, a) {
      const kw = new Set(a.keywords);
      const stripped = a.tokens.filter((t) => !t.stop && t.pos !== "PUNCT").map((t) => t.text).join(" ");
      const nothing = a.tokens.every((t) => !t.stop);
      return [
        h("div", { class: "chips" }, a.tokens.map((t) => chip(t, { stop: t.stop, kw: kw.has(t.lemma.toLowerCase()) && !t.stop }))),
        h("div", { class: "key" }, h("span", { style: { "--c": "var(--surface-2)" } }, "struck through = stop word"), h("span", { style: { "--c": "var(--send-soft)" } }, "green outline = key term")),
        h("div", { class: "cmp" },
          h("div", { class: "line yes" }, h("small", null, "The sentence (never changed)"), ex.text),
          h("div", { class: "line no" }, h("small", null, "Without stop words (only used to choose key terms)"), nothing ? "(no stop-word list for this language: nothing would be set aside)" : stripped || "(nothing left)")),
        h("p", null, h("b", null, "Key terms: "), a.keywords.length ? a.keywords.join(", ") : "none"),
      ];
    } },
  { id: "ner", name: "Named-entity recognition", what: "Find the names of people, places and organisations, and the dates and numbers.",
    use: ["names() in linguistics.py keeps the names (people, places, organisations, events…) and the dashboard counts them per room (GET /api/entities). Dates and numbers are recognised but not counted. English only."],
    render(ex, a) { return views.namesView(ex, a); } },
];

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
  clear(panel, h("h3", null, m.name), h("p", { class: "note" }, m.what), m.render(ex, views.analysisOf(ex)),
    h("div", { class: "usage" }, h("b", null, "In Polyglot Relay: "), m.use));
}

/* ---------- 3. playground ---------- */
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
    return h("span", { class: done ? "s" : "h", title: done ? "finished" : "unfinished" }, `${done ? "✓" : "⏸"} ${w}`);
  });
  clear(document.getElementById("play-examples"), PLAY_EXAMPLES[lang].map((t) => h("button", { type: "button", class: "btn",
    onclick: () => { document.getElementById("play-text").value = t; renderPlay(); } }, short(t, 34))));
  clear(document.getElementById("play-out"),
    h("div", { class: "verdict-big", id: "play-verdict", "aria-live": "polite" }, verdictChip(a.complete), h("span", null, a.reason)),
    h("div", null, h("b", null, "Tokens "), h("span", { class: "note" }, "(dashed = closed-class word: a clause cannot end on it · struck through = stop word)"),
      h("div", { class: "chips" }, a.tokens.map((t) => chip(t, { sub: t.pos === "X" || t.pos === "PUNCT" ? "" : tagName(t.pos), closed: views.closedFor(lang, t) && t.pos !== "PUNCT", stop: t.stop })))),
    words.length > 1 && h("div", null, h("b", null, "If the text had stopped after each word"), h("div", { class: "prefixes", style: { marginTop: "6px" } }, prefixes)),
    h("div", null, h("b", null, "Key terms: "), kws.length ? kws.join(", ") : "none"));
}

document.getElementById("play-text").addEventListener("input", renderPlay);
document.getElementById("play-lang").addEventListener("change", () => {
  document.getElementById("play-text").value = PLAY_EXAMPLES[document.getElementById("play-lang").value][0];
  renderPlay();
});
document.querySelectorAll("input[name=detector]").forEach((r) => r.addEventListener("change", () => {
  state.detector = r.value;
  state.cutIndex = firstUnfinishedCut();
  renderAll();
}));

/* ---------- 4. evidence ---------- */
document.getElementById("evidence-intro").textContent =
  "The word lists were written while reading FLEURS sentences whose id ends in 0–6. Everything below comes only from sentences ending in 7–9, " +
  "which I did not open until the rules were frozen (about 100 per language).";
renderEvidence(document.getElementById("charts"), results);

function renderAll() {
  pickers.forEach((p) => { p.value = state.id; });
  document.querySelectorAll("input[name=detector]").forEach((r) => { r.checked = r.value === state.detector; });
  renderCutSentence();
  renderParse();
  renderMethods();
  fillCutPicks();
  story.render();
}

const story = mountStory(document.getElementById("story-root"), {
  context() {
    const ex = example();
    return { ex, cut: ex.cuts[state.cutIndex], rules, views };
  },
});

state.cutIndex = firstUnfinishedCut();
renderAll();
renderPlay();
mountQuiz(document.getElementById("quiz-root"), gallery);

/* ---------- numbers written into the page come from the results file, so they cannot drift ---------- */
{
  const english = results.completeness.en.detectors;
  const alarms = Object.values(results.completeness).flatMap((r) => Object.values(r.detectors).map((d) => d.falseAlarm));
  clear(document.getElementById("tl-result"),
    "On held-out English sentences, the lists plus the parse judged ", h("b", null, `${english.lists_and_parse.flaggedCuts}%`),
    " of random mid-sentence cuts unfinished, and wrongly judged at most ", h("b", null, `${Math.max(...alarms)}%`),
    " of whole sentences unfinished, in any language. Key terms and names come from the same analysis but were not measured.");
  const flagged = english.lists_and_parse.flaggedCuts - english.lists.flaggedCuts;
  clear(document.getElementById("limit-parse"), h("b", null, "The parse adds little over the word lists. "),
    `It flags ${flagged.toFixed(1)} more points of the random cuts (${english.lists.flaggedCuts.toFixed(1)}% → ${english.lists_and_parse.flaggedCuts.toFixed(1)}%) and raises false alarms from ${english.lists.falseAlarm.toFixed(1)}% to ${english.lists_and_parse.falseAlarm.toFixed(1)}%. Most of the detector’s power comes from the word lists.`);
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
