// Charts for the evidence section, drawn from data/results.json (exported from the project's own result files).
// One accent colour; filled vs hollow markers carry the "clearly above zero" distinction, so colour is never the
// only cue. Every chart has its numbers written out next to it.
import { h, s, clear } from "./dom.js";

const LANG = { en: "English", id: "Indonesian", ms: "Malay", vi: "Vietnamese", tl: "Filipino", th: "Thai" };
const fmt = (n, plus = false) => (plus && n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n).toFixed(2);

export function renderEvidence(root, results) {
  clear(root,
    detectorBlock(results),
    h("div", { class: "grid2", style: { marginTop: "20px" } },
      forest(results, {
        title: "Holding vs translating the pieces separately",
        sub: "Change in chrF++ (higher is better), with 95% bootstrap interval, by target language",
        key: "hold_parse_minus_split",
      }),
      forest(results, {
        title: "Dependency parse vs word lists only",
        sub: "What the parse adds on top of the lists: change in chrF++, 95% interval",
        key: "hold_parse_minus_hold_rules",
      })),
    scoreTable(results),
    h("div", { class: "callout" },
      h("b", null, "How to read this. "),
      "A filled dot means the interval stays above zero (a gain you can tell apart from noise). A hollow dot means it crosses zero. ",
      "On the right, every interval but Thai’s crosses zero, and Thai’s is 0.09 chrF: the parse adds almost nothing to the lists for translation quality. ",
      "Scores are on ", results.mt.sentences, " held-out sentences cut at one random word each; ",
      `${results.mt.heldPercent.hold_rules}% of cuts were held by the lists and ${results.mt.heldPercent.hold_parse}% by lists plus parse.`));
}

function detectorBlock(results) {
  const rows = Object.entries(results.completeness);
  const max = 50;
  return h("div", { class: "card" },
    h("h3", null, "Can it tell a finished sentence from a cut one?"),
    h("p", { class: "note" }, "Held-out FLEURS sentences (", results.split, " split, three random cuts each, final punctuation removed). ",
      "“Flagged cuts” is the share of random mid-sentence cuts the detector would hold. “False alarms” is the share of ",
      "complete sentences it would wrongly hold. With the final full stop kept, false alarms were 0.0% in every language."),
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

function forest(results, { title, sub, key }) {
  const rows = Object.entries(results.mt.targets).map(([t, r]) => ({
    label: LANG[t] ?? t, n: r.sentences, mean: r.difference[key][0], lo: r.difference[key][1], hi: r.difference[key][2],
  }));
  const W = 520, rowH = 36, top = 34, left = 92, right = 148, bottom = 34;
  const H = top + rows.length * rowH + bottom;
  const domain = [-1.2, 2.2];
  const x = (v) => left + ((v - domain[0]) / (domain[1] - domain[0])) * (W - left - right);
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, class: "forest", role: "img",
    "aria-label": `${title}. ` + rows.map((r) => `${r.label} ${fmt(r.mean, true)}, interval ${fmt(r.lo, true)} to ${fmt(r.hi, true)}`).join("; ") });
  for (let v = -1; v <= 2; v++) {
    svg.append(s("line", { class: "grid", x1: x(v), x2: x(v), y1: top - 6, y2: H - bottom + 4 }));
    svg.append(s("text", { class: "muted", x: x(v), y: H - bottom + 20, "text-anchor": "middle" }, (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v)));
  }
  svg.append(s("line", { class: "zero", x1: x(0), x2: x(0), y1: top - 10, y2: H - bottom + 4 }));
  svg.append(s("text", { class: "muted", x: x(0), y: top - 16, "text-anchor": "middle" }, "no change"));
  rows.forEach((r, i) => {
    const y = top + i * rowH + rowH / 2;
    const clear0 = r.lo > 0;
    const g = s("g", { class: "row", tabindex: 0 });
    g.append(s("title", null, `${r.label} (n=${r.n}): ${fmt(r.mean, true)} chrF, 95% interval ${fmt(r.lo, true)} to ${fmt(r.hi, true)}${clear0 ? "" : " (crosses zero)"}`));
    g.append(s("text", { x: 6, y: y + 4 }, r.label));
    g.append(s("line", { class: "ci", x1: x(r.lo), x2: x(r.hi), y1: y, y2: y }));
    g.append(s("circle", { class: "pt" + (clear0 ? "" : " hollow"), cx: x(r.mean), cy: y, r: 6 }));
    g.append(s("text", { x: W - right + 14, y: y + 4 }, `${fmt(r.mean, true)}  `));
    g.append(s("text", { class: "muted", x: W - right + 56, y: y + 4 }, `[${fmt(r.lo, true)}, ${fmt(r.hi, true)}]`));
    svg.append(g);
  });
  return h("div", { class: "card" }, h("h3", null, title), h("p", { class: "note" }, sub), svg);
}

function scoreTable(results) {
  const rows = Object.entries(results.mt.targets);
  return h("div", { class: "card", style: { marginTop: "20px" } },
    h("h3", null, "The scores behind the charts"),
    h("p", { class: "note" }, `chrF++ against the FLEURS reference, translated by ${results.mt.engine}. “Whole” translates the uncut sentence: the ceiling for any holding strategy.`),
    h("div", { class: "tablewrap" }, h("table", { class: "tbl" },
      h("thead", null, h("tr", null, h("th", { scope: "col" }, "Target"), h("th", { scope: "col", class: "num" }, "n"),
        ["Split", "Hold (lists)", "Hold (lists + parse)", "Whole"].map((c) => h("th", { scope: "col", class: "num" }, c)),
        h("th", { scope: "col", class: "num" }, "Held cuts improved / worse"))),
      h("tbody", null, rows.map(([t, r]) => h("tr", null,
        h("th", { scope: "row" }, LANG[t] ?? t), h("td", { class: "num" }, r.sentences),
        h("td", { class: "num" }, r.chrf.split.toFixed(2)), h("td", { class: "num" }, r.chrf.hold_rules.toFixed(2)),
        h("td", { class: "num" }, r.chrf.hold_parse.toFixed(2)), h("td", { class: "num" }, r.chrf.whole.toFixed(2)),
        h("td", { class: "num" }, `${r.heldCuts.sentences_improved_percent}% / ${r.heldCuts.sentences_worse_percent}%`)))))));
}
