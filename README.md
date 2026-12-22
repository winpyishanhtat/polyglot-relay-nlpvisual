# Polyglot NLP Explorer

An interactive website that explains the language-analysis part of
[Polyglot Relay](https://github.com/winpyishanhtat/polyglot-relay), a real-time multilingual captioning system: how
its `linguistics.py` module reads a piece of text and decides **whether the clause is finished**, which words are
the **key terms**, and which **names** are mentioned.

The site covers only that module and only the NLP methods the system really runs: tokenization, POS tagging,
dependency parsing, lemmatization, stop-word removal and named-entity recognition. The rest of Polyglot Relay (audio,
transcription, brokers, translation) is deliberately not on the page.

**Live site:** <https://winpyishanhtat.github.io/polyglot-relay-nlpvisual/>

## What is on the page

| Section | What you can do |
|---|---|
| **Hero** | The three questions the module answers (finished? key terms? names?) and which methods serve each |
| **The story** | Six steps through the analysis (text, words and tags, parse, verdict, key terms, names) for any sentence and stopping point you pick, with the real evidence the system used |
| **Where it stops** | Click any gap between words; see whether the clause is finished or unfinished there, why, and the reason in plain words (word lists vs. dependency parse) |
| **The parse** | English only: the dependency parse of the text so far as an arc diagram, the five checks the module runs on it (the first that fires decides), and where the parse changes a verdict the word lists alone would give |
| **Your turn** | A quiz: eight real stopping points, guess finished or unfinished, and see the system's real answer |
| **The methods** | Tokenization, POS tagging, dependency parse (arc diagram), lemmatization, stop-word removal and named-entity recognition, each with what it is *for* in the project and a tag key in plain words |
| **Try it** | Type text in nine languages and watch the verdict change; runs the real rule layer in your browser |
| **Evidence** | The measured results of the finished-or-unfinished verdict on held-out FLEURS sentences |
| **Honest limits** | What it does not do and does not prove |

## Run it

No build step and no dependencies. The page reads JSON files, so serve the `site/` folder over HTTP:

```
npm start
```

then open <http://localhost:8090>. (Or: `python -m http.server 8090 --directory site`.)
It loads nothing from the network: no CDN, no fonts, no analytics.

## Test it

```
npm test
```

Node 20 or newer. The tests check that

* the JavaScript rule layer (`site/js/rules.js`) gives **exactly the same answers as the Python code** in
  `linguistics.py` on more than 300 fragments in nine languages (`tests/golden.json`);
* the quiz and the plain-language explanations are consistent with the real verdicts;
* the exported data is internally consistent (stopping points, token offsets, detector results);
* the JavaScript port of the five parse checks gives the same answer as the Python code on every English fragment in the data;
* only the methods the system uses are shown, and nothing about audio, timing or translation is left on the page;
* the page references only files that exist, loads nothing remote and never builds markup from text.

## Where the data comes from

Nothing on the page is typed in by hand: it is exported from the Polyglot Relay project so the two cannot drift.

```
npm run export        # needs a Python with spaCy 3.8 and en_core_web_sm
```

runs `tools/export_data.py`, which imports the relay's own `linguistics.py` and writes

| File | Content |
|---|---|
| `site/data/lexicon.json` | closed-class words, stop words, language groups |
| `site/data/gallery.json` | the example sentences: the spaCy analysis the system uses (tokens, tags, lemmas, dependencies, entities, key terms), and the verdict at every possible stopping point (for English also the parse of the text so far) |
| `site/data/results.json` | condensed completeness results of `eval/syntax_eval.py` (held-out "final" split only) |
| `tests/golden.json` | what the Python rule layer answers, for the JavaScript port to match |

`npm run export` expects the relay in `../Real Time Multilanguage Translator`; call `python tools/export_data.py --relay PATH` to point elsewhere.

## What runs where

* **In your browser:** the rule layer (tokenization, closed-class tags, stop words, the word-list completeness test,
  key terms).
* **Recorded, not computed live:** the English dependency parses (of every stopping point), lemmas and entities. They come from spaCy
  `en_core_web_sm`, which cannot run in a browser, so they are shown for the fixed example sentences only. Typed text
  gets the word-list verdict, which the page says.
* **Left out on purpose:** spaCy also produces noun chunks and grammatical features, but nothing in the system reads
  them, so the exporter drops them and the page does not show them.

## Licences and credits

Code: MIT (see `LICENSE`). Example sentences are written for this site, except the one marked FLEURS
(Google FLEURS, CC-BY-4.0). English parses: spaCy 3.8 (MIT) with `en_core_web_sm` (MIT).
