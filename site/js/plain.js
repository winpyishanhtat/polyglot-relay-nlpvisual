// Plain-language explanations of the jargon the page shows: part-of-speech tags, the system's verdict reasons,
// and the order in which the system looks for evidence. Pure functions, tested in tests/plain.test.mjs.

export const TAGS = {
  NOUN: { name: "noun", eg: "station, market" },
  PROPN: { name: "name", eg: "Maria, Yangon" },
  VERB: { name: "verb", eg: "meet, open" },
  AUX: { name: "helper verb", eg: "will, is, can" },
  ADP: { name: "preposition", eg: "at, in, of" },
  DET: { name: "article", eg: "the, a, my" },
  CCONJ: { name: "and / or / but", eg: "and, but, or" },
  SCONJ: { name: "linking word", eg: "because, if, when" },
  PART: { name: "particle", eg: "to, not" },
  PRON: { name: "pronoun", eg: "we, it, they" },
  ADJ: { name: "adjective", eg: "slow, old" },
  ADV: { name: "adverb", eg: "however, very" },
  NUM: { name: "number", eg: "two, 25" },
  INTJ: { name: "interjection", eg: "yes, oh, well" },
  SYM: { name: "symbol", eg: "%, $, +" },
  PUNCT: { name: "punctuation", eg: ", . ?" },
  X: { name: "unknown", eg: "" },
};
export const tagName = (pos) => TAGS[pos]?.name ?? pos.toLowerCase();

/** The system's reason, in words anyone can follow. */
export function plainReason(reason) {
  let m;
  if ((m = /^ends with the (\w+) '(.+)'$/.exec(reason))) {
    const [, pos, w] = m;
    const text = {
      ADP: `“${w}” is a preposition: it needs something after it, so the clause cannot end here.`,
      DET: `“${w}” is an article: a noun must follow, so the clause cannot end here.`,
      CCONJ: `“${w}” joins two parts, and the second part has not been said yet.`,
      SCONJ: `“${w}” opens a sub-clause whose second half is still to come.`,
      AUX: `“${w}” is a helper verb: the main verb is still to come.`,
      ADV: `“${w}” introduces something that has not been said yet.`,
      PART: `“${w}” needs a word after it.`,
    }[pos];
    return text ?? `“${w}” is a word a clause cannot end on.`;
  }
  if ((m = /^ends with the determiner '(.+)'$/.exec(reason))) return `“${m[1]}” is an article: a noun must follow, so the clause cannot end here.`;
  if ((m = /^the preposition '(.+)' has no object yet$/.exec(reason))) return `“${m[1]}” is a preposition with nothing after it yet.`;
  if (reason === "ends with an ellipsis, dash or colon") return "A trailing “…”, dash or colon means the speaker is about to carry on.";
  if (reason === "ends with sentence-final punctuation") return "A full stop, question mark or exclamation mark means the speaker finished.";
  if (reason === "a subordinate clause with no main clause yet") return "It began with “if”, “because”, “when”… but the main part has not come yet.";
  if (reason === "no verb yet") return "Six or more words and still no verb: the sentence cannot be complete.";
  if (reason === "no sign of an unfinished clause" || reason === "the parse shows a finished clause") return "Nothing suggests the clause is unfinished, so it counts as finished.";
  if (reason === "language without word spaces: never held") return "This language is written without spaces between words, so the system cannot check it and never judges it unfinished.";
  if (reason === "nothing to wait for" || reason === "no words") return "There is nothing to wait for.";
  return reason;
}

/**
 * The order in which the system looks for evidence, and where it stopped.
 * `lists` and `parse` are [finished, reason] pairs; `lang` is the language code.
 */
export function ladder(lists, parse, lang) {
  const [listsDone, listsWhy] = lists;
  const [parseDone, parseWhy] = parse;
  if (listsWhy === "language without word spaces: never held") {
    return { decision: "send", rows: [{ q: "Is this a language with word spaces?", outcome: "send", detail: plainReason(listsWhy) }] };
  }
  const rows = [];
  let decision = null;
  const push = (q, outcome, detail) => {
    if (decision) { rows.push({ q, outcome: "skipped", detail: "" }); return; }
    rows.push({ q, outcome, detail });
    if (outcome === "hold" || outcome === "send") decision = outcome;
  };
  // 1. punctuation
  const byPunct = listsWhy === "ends with an ellipsis, dash or colon" ? "hold" : listsWhy === "ends with sentence-final punctuation" ? "send" : "no";
  push("Does it end with . ! ? or … – :", byPunct, byPunct === "no" ? "No punctuation at the end." : plainReason(listsWhy));
  // 2. word lists
  const byList = /^ends with the \w+ '/.test(listsWhy) ? "hold" : "no";
  push("Is the last word one a clause cannot end on?", byList, byList === "hold" ? plainReason(listsWhy) : "No: the last word could end a clause.");
  // 3. parse (English only)
  if (lang !== "en") {
    rows.push({ q: "Does the grammar parse show a gap?", outcome: "unavailable", detail: "Only English has a parser." });
  } else {
    const byParse = !parseDone ? "hold" : "no";
    push("Does the grammar parse show a gap?", byParse, byParse === "hold" ? plainReason(parseWhy) : "No gap found.");
  }
  return { decision: decision ?? "send", rows };
}
