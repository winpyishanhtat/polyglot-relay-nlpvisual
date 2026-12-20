// The rule layer of Polyglot Relay's linguistics.py, ported to JavaScript so it can run in the browser.
//
// What is ported: tokenization, closed-class tags, stop words, the "does this stop mid-clause?" test that uses
// word lists, and key-term extraction for the rule layer. What is NOT ported: the spaCy dependency parse. Its
// results for the English example sentences are exported by tools/export_data.py and shown as recorded data.
//
// tests/rules.test.mjs checks this file against what the Python code answers (tests/golden.json), so the two
// cannot drift apart unnoticed. Keep the reason strings identical to the Python ones.

const PUNCT_CHAR = /^[\p{P}\p{S}]$/u;
const TERMINAL = /[.!?。！？]["'”’)\]]*$/;
const TRAILING_OPEN = /(?:[:\-–—]|\.{3}|…)["'”’)\]]*$/;
const ALPHA = /\p{L}/u;

export const isPunctChar = (ch) => PUNCT_CHAR.test(ch);
export const allPunct = (word) => Array.from(word).every(isPunctChar);
const pieces = (text) => text.split(/\s+/).filter(Boolean);
const norm = (word) => word.toLowerCase().replace(/’/g, "'");

export function createRules(lexicon) {
  const spaced = new Set(lexicon.spaced);
  const unspaced = new Set(lexicon.unspaced);
  const stopSets = Object.fromEntries(Object.entries(lexicon.stopwords).map(([lang, words]) => [lang, new Set(words)]));
  const closedClass = lexicon.closedClass;

  const stopwords = (lang) => stopSets[lang] ?? new Set();

  /** Words and punctuation marks in order. Splits on spaces and peels punctuation off the edges of each piece,
   *  so "don't" and "e-mail" stay whole. For the scripts without word spaces the pieces are phrases. */
  function tokenize(text) {
    const tokens = [];
    for (const piece of pieces(text)) {
      const chars = Array.from(piece);
      let start = 0;
      let end = chars.length;
      const lead = [];
      while (start < end && isPunctChar(chars[start])) lead.push(chars[start++]);
      const trail = [];
      while (end > start && isPunctChar(chars[end - 1])) trail.push(chars[--end]);
      tokens.push(...lead);
      if (end > start) tokens.push(chars.slice(start, end).join(""));
      tokens.push(...trail.reverse());
    }
    return tokens;
  }

  function ruleTokens(text, lang) {
    const closed = closedClass[lang] ?? {};
    const stops = stopwords(lang);
    const out = [];
    let cursor = 0;
    for (const word of tokenize(text)) {
      let start = text.indexOf(word, cursor);
      if (start < 0) start = cursor;
      cursor = start + word.length;
      const key = norm(word);
      const pos = allPunct(word) ? "PUNCT" : (closed[key] ?? "X");
      out.push({ text: word, lemma: key, pos, stop: stops.has(key) && pos !== "PUNCT", start, end: cursor });
    }
    return out;
  }

  /** [finished, why] for a transcript, from the word lists alone. */
  function complete(text, lang) {
    const stripped = text.trim();
    if (!stripped || !spaced.has(lang)) {
      return [true, !stripped ? "nothing to wait for" : "language without word spaces: never held"];
    }
    if (TRAILING_OPEN.test(stripped)) return [false, "ends with an ellipsis, dash or colon"];
    if (TERMINAL.test(stripped)) return [true, "ends with sentence-final punctuation"];
    const words = tokenize(stripped).filter((w) => !allPunct(w));
    if (!words.length) return [true, "no words"];
    const last = norm(words[words.length - 1]);
    const pos = (closedClass[lang] ?? {})[last];
    if (pos) return [false, `ends with the ${pos} '${last}'`];
    return [true, "no sign of an unfinished clause"];
  }

  function analyse(text, lang) {
    const clean = pieces(text ?? "").join(" ");
    const known = spaced.has(lang) || unspaced.has(lang);
    const used = known ? lang : "und";
    const tokens = known ? ruleTokens(clean, used) : [];
    const [done, why] = complete(clean, used);
    return { lang: used, backend: "rules", tokens, complete: done, reason: why };
  }

  /** Key terms: lemmas of non-stop words of three letters or more, once each, in order of appearance. */
  function keywords(analysis, limit = 8) {
    const seen = new Map();
    for (const t of analysis.tokens) {
      const lemma = t.lemma;
      if (t.stop || Array.from(lemma).length < 3 || !ALPHA.test(lemma)) continue;
      if (t.pos === "PUNCT" || (analysis.backend === "spacy" && !lexicon.contentPos.includes(t.pos))) continue;
      const key = lemma.toLowerCase();
      if (!seen.has(key)) seen.set(key, true);
    }
    return [...seen.keys()].slice(0, limit);
  }

  /** For every place a microphone could cut `text`, the verdict on the part before the cut. */
  function cutMap(text, lang) {
    const words = pieces(text);
    const cuts = [];
    for (let k = 1; k < words.length; k++) {
      const first = words.slice(0, k).join(" ");
      const [done, why] = complete(first, lang);
      cuts.push({ after: k, first, rest: words.slice(k).join(" "), lists: [done, why], parse: [done, why] });
    }
    return cuts;
  }

  return { tokenize, ruleTokens, complete, analyse, keywords, cutMap, stopwords, words: pieces };
}
