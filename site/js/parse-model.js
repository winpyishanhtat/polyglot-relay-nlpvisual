// The five checks linguistics._parse_verdict() makes on an English dependency parse, ported to JavaScript so the page
// can show which one fires. tests/parse.test.mjs checks the port against what the Python code answered for every
// fragment in data/gallery.json. Pure functions; no DOM.

const SUBORDINATORS = new Set("if because although though while whereas unless when whenever before after since until as once".split(" "));

/** The exported tokens [text, tag, relation, head, isPunct] as objects. */
export const toTokens = (tree) => tree.map(([text, pos, dep, head, punct]) => ({ text, pos, dep, head, punct: Boolean(punct) }));

/**
 * How the parse relates to the system's real answer for one stopping point. The word lists answer first; the parse is
 * only asked when they find nothing. `parseMissed` is true when the lists catch an unfinished clause that the parse
 * alone would have called finished: spaCy was trained on whole sentences and can mis-tag a word in a cut-off one.
 * @param cut an entry of gallery.json with `lists`, `parse`, `tree` (English) and `parseOnly`
 */
export function systemVsParse(cut) {
  const [done, why] = cut.parse;
  const listsDecided = cut.lists[1] !== "no sign of an unfinished clause";
  const [parseDone] = cut.parseOnly;
  const last = toTokens(cut.tree).filter((t) => !t.punct).at(-1);
  return { done, why, decidedBy: listsDecided ? "lists" : "parse", parseDone,
    parseMissed: listsDecided && !cut.lists[0] && parseDone, last };
}

/**
 * @returns { done, why, decidedBy, checks } where `checks` lists every check in the order the system makes them:
 * { id, question, hit, detail, why }. The first hit decides; `reached` is false for the checks after it.
 */
export function parseChecks(tree) {
  const toks = toTokens(tree);
  const content = toks.filter((t) => !t.punct);
  if (!content.length) return { done: true, why: "no words", decidedBy: null, checks: [] };
  const last = content.at(-1);
  const lastAt = toks.indexOf(last);
  const children = (i) => toks.filter((t, j) => t.head === i && j !== i);
  const kids = children(lastAt).map((c) => c.dep);

  const checks = [
    { id: "det", question: "Does it end on an article or other determiner?",
      hit: last.pos === "DET" && ["det", "poss"].includes(last.dep),
      detail: `The last word “${last.text}” is tagged ${last.pos} and attached as “${last.dep}”.`,
      why: `ends with the determiner '${last.text}'` },
    { id: "adp", question: "Does it end on a preposition with no object?",
      hit: last.pos === "ADP" && ["prep", "agent"].includes(last.dep) && !kids.some((d) => ["pobj", "pcomp", "dobj"].includes(d)),
      detail: last.pos === "ADP"
        ? `“${last.text}” is a preposition; ${kids.some((d) => ["pobj", "pcomp", "dobj"].includes(d)) ? "something already depends on it as its object" : "nothing depends on it as its object"}.`
        : `The last word “${last.text}” is tagged ${last.pos}, not a preposition.`,
      why: `the preposition '${last.text}' has no object yet` },
    { id: "join", question: "Does it end on a joining word (and, because, to…)?",
      hit: ["CCONJ", "SCONJ", "PART"].includes(last.pos) && ["cc", "mark", "aux"].includes(last.dep),
      detail: `The last word “${last.text}” is tagged ${last.pos} and attached as “${last.dep}”.`,
      why: `ends with the ${last.pos} '${last.text}'` },
    { id: "sub", question: "Is there a sub-clause (if, because, when…) and no main clause yet?",
      hit: toks.some((t, i) => t.dep === "ROOT" && children(i).some((c) => c.dep === "mark" && SUBORDINATORS.has(c.text.toLowerCase()))),
      detail: "The root of the sentence has a subordinating word (if, because, when…) attached to it.",
      why: "a subordinate clause with no main clause yet" },
    { id: "verb", question: "Six or more words and still no verb?",
      hit: content.length >= 6 && !content.some((t) => ["VERB", "AUX"].includes(t.pos)),
      detail: `${content.length} words, ${content.some((t) => ["VERB", "AUX"].includes(t.pos)) ? "with a verb" : "none of them a verb"}.`,
      why: "no verb yet" },
  ];
  const at = checks.findIndex((c) => c.hit);
  checks.forEach((c, i) => { c.reached = at < 0 || i <= at; });
  return at < 0
    ? { done: true, why: "the parse shows a finished clause", decidedBy: null, checks }
    : { done: false, why: checks[at].why, decidedBy: checks[at].id, checks };
}
