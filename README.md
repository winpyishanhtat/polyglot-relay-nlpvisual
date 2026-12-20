# Polyglot NLP Explorer

An interactive website that explains how [Polyglot Relay](https://github.com/winpyishanhtat/polyglot-relay), a
real-time multilingual captioning system, uses NLP methods to decide **when a spoken sentence is finished**.

A live microphone is cut at pauses, and people pause in the middle of clauses ("we will meet at the | old station").
Translate each piece on its own and the meaning breaks. Polyglot Relay's `linguistics.py` notices a half-finished
clause, holds it, and joins it to the next slice. This site lets you see and poke at every step.

**Live site:** <https://winpyishanhtat.github.io/polyglot-relay-nlpvisual/>

## What is on the page

| Section | What you can do |
|---|---|
| **Hero replay** | An animation of a speaker pausing mid-clause: translating each slice alone (two fragments) next to holding and joining (one clause). Loops by itself, with a pause button |
| **The story** | Six steps from microphone to caption (hear, transcribe, analyse, hold, merge, translate) for any sentence and pause position you pick, with the real evidence the system used |
| **Where it cuts** | Click any gap between words; see whether the system would hold or send, why, and the reason in plain words (word lists vs. dependency parse) |
| **Your turn** | A quiz: eight real cut points, guess hold or send, and see the system's real answer |
| **The methods** | Tokenization, morphological analysis (lemmas), POS tagging, dependency parse (arc diagram), stop-word removal, chunking and named-entity recognition, each with what it is *for* in the project and a tag key in plain words |
| **Hold & merge** | A simulator of the live rule: slice timing, transcription time and wait limit, including the bug the first version had |
| **A real example** | One sentence translated both ways by the running system |
| **Try it** | Type text in nine languages and watch the verdict change; runs the real rule layer in your browser |
| **Evidence** | The measured results on held-out FLEURS sentences, with confidence intervals |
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
* the hold-and-merge simulator behaves as `web_ui.py` does, and the replay, quiz and plain-language explanations are consistent with the real verdicts;
* the exported data is internally consistent (cut points, token offsets, confidence intervals);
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
| `site/data/gallery.json` | the example sentences: full spaCy analysis, and the verdict at every possible cut |
| `site/data/results.json` | condensed results of `eval/syntax_eval.py` (held-out "final" split only) |
| `tests/golden.json` | what the Python rule layer answers, for the JavaScript port to match |

`npm run export` expects the relay in `../Real Time Multilanguage Translator`; call `python tools/export_data.py --relay PATH` to point elsewhere.

## What runs where

* **In your browser:** the rule layer (tokenization, closed-class tags, stop words, the word-list completeness test,
  key terms) and the simulator.
* **Recorded, not computed live:** the English dependency parses, lemmas, noun chunks and entities. They come from
  spaCy `en_core_web_sm`, which cannot run in a browser, so they are shown for the fixed example sentences only.
  Typed text gets the word-list verdict, which the page says.

## Licences and credits

Code: MIT (see `LICENSE`). Example sentences are written for this site, except the one marked FLEURS
(Google FLEURS, CC-BY-4.0). English parses: spaCy 3.8 (MIT) with `en_core_web_sm` (MIT).
