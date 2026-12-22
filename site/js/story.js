// "Follow one sentence": six steps through the language-analysis module, for the sentence and stopping point chosen
// on the page. The explanation is plain language; the picture beside it is built from the real data.
import { h, clear } from "./dom.js";
import { ladder, plainReason, tagName } from "./plain.js";
import { LANG_NAME, chip } from "./views.js";
import { parseChecks, systemVsParse } from "./parse-model.js";

const AUTOPLAY_MS = 4200;

const STEPS = [
  { id: "text", short: "Text", title: "The module is given some text",
    text: "A piece of text and the language it is in. Nothing else: no audio, and often no punctuation.",
    why: "It cannot hear that the speaker is about to carry on, so it has to judge from the words alone.", code: "linguistics.analyse(text, lang)" },
  { id: "words", short: "Words", title: "Split into words, and label each one",
    text: "Tokenization cuts the text into words and punctuation marks. Part-of-speech tagging then labels each word: noun, verb, preposition… English uses spaCy’s tagger. The other languages with word spaces use a list of closed-class words (the, at, and, di, akan…) and leave every other word unlabelled.",
    why: "The label of the last word is the main clue: an article, a preposition, a conjunction or a helper verb cannot end a clause.", code: "linguistics.tokenize() · spaCy" },
  { id: "parse", short: "Parse", title: "English only: read the grammar",
    text: "A dependency parse links every word to the word it depends on. Five checks then look at the result: does the text end on an article, on a preposition with nothing after it, or on a joining word like “and”? Is there an “if…” clause with no main clause? Six words and no verb?",
    why: "The word lists look only at the last word. The parse sees how all the words connect, so it can notice a missing object, a missing main clause or a missing verb.", code: "linguistics._parse_verdict()" },
  { id: "verdict", short: "Verdict", title: "Is the clause finished?",
    text: "The module looks for evidence, cheapest first: the end punctuation, then the last word, then (English only) the dependency parse. It stops at the first evidence it finds.",
    why: "The last word is usually enough: nothing can end on “the”. The parse catches what the word lists cannot, such as a preposition with no object.", code: "linguistics.completeness()" },
  { id: "terms", short: "Key terms", title: "The same analysis picks out key terms",
    text: "Stop words (the, of, will…) are set aside. The remaining nouns, names, verbs and adjectives are reduced to their lemma, “museums” → “museum”, and each is kept once. This step uses the whole sentence.",
    why: "Reducing words to their dictionary form makes “museum” and “museums” one term. The sentence itself is never changed: stop words are only skipped when choosing terms.", code: "linguistics.keywords()" },
  { id: "names", short: "Names", title: "…and the names",
    text: "Named-entity recognition labels spans of the text: PERSON, GPE (a country or city), ORG… Only names of people, places, organisations and the like are counted. Dates and numbers are recognised but ignored. This step uses the whole sentence.",
    why: "Counting the names a session keeps using shows which ones matter. Only English has a name finder here.", code: "linguistics.names()" },
];

export function mountStory(root, api) {
  let step = 0;
  let timer = null;
  const pipe = h("ol", { class: "st-pipe", "aria-label": "Steps" });
  const visual = h("div", { class: "st-visual", "aria-live": "polite" });
  const copy = h("div", { class: "st-copy" });
  const back = h("button", { type: "button", class: "btn", onclick: () => go(step - 1) }, "← Back");
  const next = h("button", { type: "button", class: "btn primary", onclick: () => go(step + 1) }, "Next →");
  const auto = h("button", { type: "button", class: "btn", "aria-pressed": "false", onclick: toggleAuto }, "▶ Auto-play");

  clear(root, pipe, h("div", { class: "st-body" }, copy, visual), h("div", { class: "st-controls" }, back, next, auto));
  root.addEventListener("keydown", (e) => {
    if (e.target.closest("textarea, select, input")) return;
    if (e.key === "ArrowRight") { e.preventDefault(); go(step + 1); }
    if (e.key === "ArrowLeft") { e.preventDefault(); go(step - 1); }
  });

  function toggleAuto() {
    if (timer) { stopAuto(); return; }
    auto.textContent = "⏸ Stop";
    auto.setAttribute("aria-pressed", "true");
    if (step === STEPS.length - 1) go(0);
    timer = setInterval(() => { if (step >= STEPS.length - 1) { stopAuto(); return; } go(step + 1, true); }, AUTOPLAY_MS);
  }
  function stopAuto() {
    clearInterval(timer);
    timer = null;
    auto.textContent = "▶ Auto-play";
    auto.setAttribute("aria-pressed", "false");
  }
  function go(i, fromTimer = false) {
    if (!fromTimer) stopAuto();
    step = Math.max(0, Math.min(STEPS.length - 1, i));
    render();
  }

  function render() {
    const ctx = api.context();
    clear(pipe, STEPS.map((st, i) => h("li", null, h("button", { type: "button", class: `st-node${i === step ? " active" : ""}${i < step ? " done" : ""}`,
      "aria-current": i === step ? "step" : "false", onclick: () => go(i) },
      h("span", { class: "st-dot" }, String(i + 1)), h("span", { class: "st-name" }, st.short)))));
    pipe.style.setProperty("--p", String(step / (STEPS.length - 1)));
    const st = STEPS[step];
    clear(copy,
      h("p", { class: "eyebrow" }, `Step ${step + 1} of ${STEPS.length}`),
      h("h3", null, st.title), h("p", null, st.text),
      h("p", { class: "st-why" }, h("b", null, "Why it matters: "), st.why),
      h("p", { class: "note" }, "In the code: ", h("code", null, st.code)));
    clear(visual, VISUALS[st.id](ctx));
    back.disabled = step === 0;
    next.disabled = step === STEPS.length - 1;
  }

  return { render };
}

/* ---------- the pictures ---------- */
const box = (cls, label, text) => h("div", { class: `slice ${cls}` }, h("small", null, label), text);

function textVisual({ ex, cut }) {
  return h("div", { class: "st-flow" },
    box("a", `The text, in ${LANG_NAME[ex.lang]}`, cut.first),
    h("div", { class: "st-arrow", "aria-hidden": "true" }, "…and, later"),
    box("b dim", "What the speaker says next (the module does not have it yet)", cut.rest));
}

function wordsVisual({ ex, cut, rules }) {
  const a = rules.analyse(cut.first, ex.lang);
  const last = a.tokens.filter((t) => t.pos !== "PUNCT").at(-1);
  return h("div", null,
    h("p", { class: "note" }, "The text so far, as tokens, with the last word marked:"),
    h("div", { class: "chips" }, a.tokens.map((t) => chip(t, { sub: t === last ? "last word" : t.pos === "X" || t.pos === "PUNCT" ? "" : tagName(t.pos) }))),
    h("p", { class: "note" }, ex.lang === "en"
      ? "Shown with the rule layer’s labels (closed-class words only). The real English pipeline, spaCy, labels every word; the next section shows its full output."
      : "Words the rule layer does not know stay unlabelled."));
}

function parseVisual({ ex, cut, views }) {
  if (!cut.tree) return views.parseFragmentView(ex, cut);
  const r = parseChecks(cut.tree);
  const sys = systemVsParse(cut);
  return h("div", null, views.parseFragmentView(ex, cut),
    h("p", { class: "verdict-line" }, "The parse on its own says: ", r.done
      ? h("span", { class: "verdict send" }, "✓ Finished") : h("span", { class: "verdict hold" }, "⏸ Unfinished"),
    " ", h("span", { class: "note" }, plainReason(r.why))),
    sys.parseMissed && h("p", { class: "callout" }, h("b", null, "Here the parse is wrong. "),
      `Cut off at “${sys.last.text}”, spaCy tagged it ${sys.last.pos}, not a determiner. The word lists catch it in the next step.`),
    h("p", { class: "note" }, "The section “The parse” below shows all five checks for any stopping point."));
}

function verdictVisual({ ex, cut }) {
  const l = ladder(cut.lists, cut.parse, ex.lang);
  const icon = { hold: "⏸", send: "✓", no: "·", skipped: "–", unavailable: "n/a" };
  return h("div", null,
    h("p", { class: "note" }, "The module’s checks, in order:"),
    h("ol", { class: "ladder" }, l.rows.map((r) => h("li", { class: `rung ${r.outcome}` },
      h("span", { class: "rung-i", "aria-hidden": "true" }, icon[r.outcome]),
      h("span", null, h("b", null, r.q), r.detail && h("span", { class: "note" }, " ", r.detail))))),
    h("p", { class: "verdict-line" }, l.decision === "hold"
      ? h("span", { class: "verdict hold" }, "⏸ Unfinished")
      : h("span", { class: "verdict send" }, "✓ Finished"),
    " ", h("span", { class: "note" }, plainReason((ex.lang === "en" ? cut.parse : cut.lists)[1]))));
}

function termsVisual({ ex, views }) {
  return h("div", null, h("p", { class: "note" }, "The whole sentence:"), views.termsView(ex, views.analysisOf(ex)));
}

function namesVisual({ ex, views }) {
  return h("div", null, h("p", { class: "note" }, "The whole sentence:"), views.namesView(ex, views.analysisOf(ex)));
}

const VISUALS = { text: textVisual, words: wordsVisual, parse: parseVisual, verdict: verdictVisual, terms: termsVisual, names: namesVisual };
