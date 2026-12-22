// The evidence section, drawn from data/results.json (exported from the project's own result files): how often the
// detector judges a clause unfinished, on real sentences cut at random words and on whole sentences. Every bar has
// its numbers written out next to it, so colour is never the only cue.
import { h, clear } from "./dom.js";

const LANG = { en: "English", id: "Indonesian", ms: "Malay", vi: "Vietnamese", tl: "Filipino", th: "Thai" };

export function renderEvidence(root, results) {
  clear(root,
    detectorBlock(results),
    h("div", { class: "callout" },
      h("b", null, "How to read this. "),
      "A good detector judges many random mid-sentence cuts unfinished (the bars) and almost no whole sentences unfinished (the false alarms). ",
      "Indonesian, Malay, Vietnamese and Filipino use word lists only. English has two bars because the dependency parse is an optional second layer: ",
      "it flags a few more cuts, at the price of a few more false alarms."));
}

function detectorBlock(results) {
  const rows = Object.entries(results.completeness);
  const max = 50;
  return h("div", { class: "card" },
    h("h3", null, "Can it tell a finished sentence from a cut one?"),
    h("p", { class: "note" }, "Held-out FLEURS sentences (", results.split, " split, three random cuts each, final punctuation removed). ",
      "“Random cuts flagged” is the share of random mid-sentence cuts the detector judges unfinished. “False alarms” is the share of ",
      "complete sentences it wrongly judges unfinished. With the final full stop kept, false alarms were 0.0% in every language."),
    h("div", { class: "tablewrap" }, h("table", { class: "tbl" },
      h("caption", { class: "sr-only" }, "Detector results by language"),
      h("thead", null, h("tr", null,
        h("th", { scope: "col" }, "Language"), h("th", { scope: "col", class: "num" }, "Sentences"),
        h("th", { scope: "col" }, "Random cuts flagged (%)"), h("th", { scope: "col", class: "num" }, "False alarms (%)"))),
      h("tbody", null, rows.map(([lang, row]) => {
        const lists = row.detectors.lists;
        const parse = row.detectors.lists_and_parse;
        const cell = (label, d, cls) => h("div", { class: "bar " + cls, style: { width: `${(d.flaggedCuts / max) * 100}%` },
          role: "img", "aria-label": `${label}: ${d.flaggedCuts}% of cuts flagged` });
        return h("tr", null,
          h("th", { scope: "row" }, LANG[lang] ?? lang),
          h("td", { class: "num" }, row.sentences),
          h("td", null, h("div", { class: "barcell" },
            cell("word lists", lists, "lists"),
            parse && cell("lists + parse", parse, "parse"),
            h("small", null, parse ? `lists ${lists.flaggedCuts}% · lists + parse ${parse.flaggedCuts}%` : `${lists.flaggedCuts}%`))),
          h("td", { class: "num" }, parse ? `${lists.falseAlarm} · ${parse.falseAlarm}` : `${lists.falseAlarm}`));
      })))),
    h("p", { class: "note" }, "English shows two bars: the upper, dimmer one is the word lists alone; the lower, brighter one adds the dependency parse. ",
      "Its false alarms read “lists · lists + parse”."));
}
