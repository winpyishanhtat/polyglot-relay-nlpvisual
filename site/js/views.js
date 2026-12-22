// Small pieces of the page that more than one section draws: word chips, tag key, highlighted spans, and the
// "key terms" and "names" views. `createViews` takes the JavaScript rule layer and the lexicon, so this file has no
// global state.
import { h } from "./dom.js";
import { TAGS } from "./plain.js";
import { arcDiagram } from "./arcs.js";
import { toTokens } from "./parse-model.js";

export const LANG_NAME = { en: "English", id: "Indonesian", ms: "Malay", vi: "Vietnamese", tl: "Filipino", th: "Thai", my: "Burmese", km: "Khmer", lo: "Lao" };

const POS_CLASS = { NOUN: "noun", PROPN: "noun", VERB: "verb", AUX: "verb", ADP: "func", DET: "func", CCONJ: "func", SCONJ: "func",
  PART: "func", PRON: "func", ADJ: "mod", ADV: "mod", NUM: "num", X: "x", PUNCT: "x" };
export const ENT = { PERSON: "a person", GPE: "country, city or state", LOC: "a place", ORG: "an organisation", FAC: "a facility", NORP: "a nationality or group",
  DATE: "a date", TIME: "a time", CARDINAL: "a number", ORDINAL: "an ordinal", MONEY: "money", PERCENT: "a percentage", QUANTITY: "a quantity",
  EVENT: "an event", PRODUCT: "a product", LANGUAGE: "a language", LAW: "a law", WORK_OF_ART: "a work of art" };

/** Text with highlighted character spans (non-overlapping). */
export function markup(text, spans) {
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

export const unavailable = (what) => h("div", { class: "unavailable" }, what);

/** "ADP  preposition · at, in, of" for the tags that occur in these tokens. */
export function tagKey(tokens) {
  const present = [...new Set(tokens.map((t) => t.pos))].filter((p) => TAGS[p] && p !== "X" && p !== "PUNCT");
  return h("div", { class: "tagkey" }, h("b", null, "Tag key: "), present.map((p) => h("span", null, h("code", null, p), ` ${TAGS[p].name}`, TAGS[p].eg ? ` (${TAGS[p].eg})` : "")));
}

export function chip(tok, extra = {}) {
  const cls = ["chip", `pos-${POS_CLASS[tok.pos] ?? "x"}`, extra.closed && "closed", extra.stop && "stop", extra.kw && "kw"].filter(Boolean).join(" ");
  const info = TAGS[tok.pos];
  const title = info ? `${tok.pos}: ${info.name}${info.eg ? ` (for example ${info.eg})` : ""}` : null;
  return h("span", { class: cls, title }, h("b", null, tok.text), extra.sub !== undefined ? h("small", null, extra.sub) : null, extra.after);
}

export function createViews({ rules, lexicon }) {
  /** What the system knows about a sentence: the recorded spaCy analysis for English, the rule layer for the rest. */
  function analysisOf(ex) {
    if (ex.backend === "spacy") return { backend: "spacy", tokens: ex.analysis.tokens, entities: ex.analysis.entities, keywords: ex.keywords };
    const a = rules.analyse(ex.text, ex.lang);
    return { backend: "rules", tokens: a.tokens, entities: [], keywords: rules.keywords(a) };
  }

  const closedFor = (lang, tok) => Boolean((lexicon.closedClass[lang] ?? {})[tok.text.toLowerCase().replace(/’/g, "'")]);

  const needsParser = (ex, what) => unavailable(`${what} needs a trained model, and Polyglot Relay has one only for English. For ${LANG_NAME[ex.lang]} the rule layer works with word lists alone, so this view is empty. Pick an English sentence to see it.`);

  /** The dependency parse of the text so far, as arcs (English only: other languages have no parser). */
  function parseFragmentView(ex, cut) {
    if (!cut.tree) return needsParser(ex, "A dependency parse");
    return h("div", null,
      h("div", { class: "arcs" }, arcDiagram(toTokens(cut.tree))),
      h("p", { class: "note" }, "Arrows point at the dependent word; the red line marks the root. Recorded output of spaCy en_core_web_sm for this text alone."));
  }

  /** Stop words struck through, key terms outlined, lemmas under the words that change. */
  function termsView(ex, a) {
    const kw = new Set(a.keywords);
    const changes = (t) => t.pos !== "PUNCT" && t.lemma && t.lemma.toLowerCase() !== t.text.toLowerCase();
    return [
      h("div", { class: "chips" }, a.tokens.map((t) => chip(t, { stop: t.stop, kw: kw.has(t.lemma.toLowerCase()) && !t.stop,
        sub: changes(t) ? `→ ${t.lemma.toLowerCase()}` : "" }))),
      h("div", { class: "key" }, h("span", { style: { "--c": "var(--surface-2)" } }, "struck through = stop word"),
        h("span", { style: { "--c": "var(--send-soft)" } }, "green outline = key term"),
        a.backend === "spacy" && h("span", { style: { "--c": "var(--accent-soft)" } }, "→ = dictionary form (lemma)")),
      h("p", null, h("b", null, "Key terms: "), a.keywords.length ? a.keywords.join(", ") : "none"),
      a.backend !== "spacy" && h("p", { class: "note warn" }, `No tagger or lemmatiser for ${LANG_NAME[ex.lang]}: the rule layer drops stop words and keeps every other word of three letters or more.`),
    ];
  }

  /** Entities highlighted in the sentence, and which of them the system counts as names. */
  function namesView(ex, a) {
    if (a.backend !== "spacy") return needsParser(ex, "Named-entity recognition");
    const isName = (e) => lexicon.nameLabels.includes(e.label);
    return [
      h("p", { class: "span-line" }, markup(ex.text, a.entities.map((e) => ({ ...e, cls: "hl-ent" + (isName(e) ? "" : " other"), tag: e.label })))),
      a.entities.length
        ? h("table", { class: "tbl" }, h("thead", null, h("tr", null, ["Entity", "Type", "Counted as a name?"].map((c) => h("th", { scope: "col" }, c)))),
          h("tbody", null, a.entities.map((e) => h("tr", null, h("th", { scope: "row" }, e.text),
            h("td", null, `${e.label}: ${ENT[e.label] ?? ""}`), h("td", null, isName(e) ? "✓ yes" : "no (not a name)")))))
        : h("p", { class: "note" }, "No entities in this sentence."),
    ];
  }

  return { analysisOf, closedFor, needsParser, parseFragmentView, termsView, namesView };
}
