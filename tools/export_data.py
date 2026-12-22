"""Exports what the site shows from the Polyglot Relay project, so the site and the system cannot drift apart.

    python tools/export_data.py --relay "D:/UIT/Real Time Multilanguage Translator"

Run it with a Python that has spaCy and en_core_web_sm installed (the real parse of the English examples comes
from there). It imports the relay's own `linguistics.py` and writes:

  site/data/lexicon.json   the closed-class words, stop words and language groups the rule layer uses
  site/data/gallery.json   the example sentences: the analysis of each (tokens with tags, lemmas, stop words and
                           dependencies; entities; key terms), and for every possible cut point the verdict
                           "is the first part a finished clause?" - with the word lists alone and with the
                           dependency parse; for English also the parse of that first part and what the parse
                           alone says about it. Only what the system actually uses is exported: spaCy also computes
                           noun chunks and grammatical features, but nothing reads them, so they are left out.
  site/data/results.json   the measured completeness results from eval/syntax_eval.py (condensed)
  tests/golden.json        what the Python rule layer answers for a few hundred fragments; the JavaScript port
                           is tested against it

The example sentences are written for this site. The one marked FLEURS is from the FLEURS test set
(google/fleurs, CC-BY-4.0).
"""
from __future__ import annotations

import argparse
import json
import pathlib
import sys
from unittest import mock

ROOT = pathlib.Path(__file__).resolve().parents[1]

# (id, language, sentence, what it shows)
EXAMPLES = [
    ("opening", "en", "Maria Lopez will open the conference in Yangon on Monday morning.",
     "Names and dates: a person, a city and a day are found as entities."),
    ("museums", "en", "The engineers visited two museums and met the mayor of Mandalay.",
     "Plural nouns and a past-tense verb: \"museums\" and \"visited\" reduce to the lemmas \"museum\" and \"visit\"."),
    ("chairs", "en", "We don't have enough chairs, so please bring your own.",
     "Contractions: the parser splits \"don't\" into \"do\" + \"n't\"; the rule layer keeps it as one word."),
    ("train", "en", "If you want to catch the early train, you should leave before sunrise.",
     "A subordinate clause: cut after \"train\" and the speaker has said only the \"if\" half."),
    ("relative", "en", "The report that the committee published last week was criticised by several researchers.",
     "A relative clause nested inside the subject."),
    ("library", "en", "She told us that the new library will open within two weeks.",
     "A clause that is the object of \"told\"."),
    ("thanks", "en", "Thank you all for coming to the University of Information Technology today.",
     "A long organisation name is found as one entity."),
    ("station", "en", "We will meet at the old station near the market tomorrow morning.",
     "The cut after \"at\" or \"the\" is the textbook mid-clause pause."),
    ("fleurs", "en", "However, due to the slow communication channels, styles in the west could lag behind by 25 to 30 years.",
     "FLEURS (CC-BY-4.0). The sentence from the live test of the system."),
    ("not-good", "en", "This is not a good time to change the glossary.",
     "\"not\" is on every stop-word list - and removing it reverses the meaning."),
    ("id-rapat", "id", "Rapat akan dimulai di aula utama pada pukul sembilan pagi.",
     "Indonesian: the rule layer reads the closed-class words (di, akan, pada)."),
    ("ms-mesyuarat", "ms", "Mesyuarat akan diadakan di dewan utama kerana ramai peserta hadir.",
     "Malay: the same idea, with Malay's own word lists."),
    ("vi-ga", "vi", "Chúng tôi sẽ gặp nhau tại nhà ga gần chợ cũ vào sáng mai.",
     "Vietnamese is read syllable by syllable; function words like \"tại\" and \"sẽ\" are single syllables."),
    ("tl-palengke", "tl", "Pupunta kami sa palengke bukas ng umaga at bibili ng prutas.",
     "Filipino: \"sa\", \"ng\" and \"at\" cannot end a clause."),
    ("th-greeting", "th", "สวัสดีครับ ทุกคน ยินดีต้อนรับสู่การประชุมวันนี้",
     "Thai has no spaces between words, so there is no rule layer: it is never held."),
]

# Fragments that are not prefixes of the examples above, to exercise the rules more (golden file only).
EXTRA_FRAGMENTS = [
    ("en", t) for t in ("Because", "However,", "Well...", "We went to the", "He said -", "The reasons are:", "I know that",
                        "It came out", "They grew up", "Yes I did", "A car bomb detonated at", "We will", "Wait...",
                        "Good morning everyone", "It is what it is.", "Where are you going to?", "and then we went to the")
] + [
    ("id", t) for t in ("Kami akan bertemu di", "Rapat dimulai karena", "Dia membeli roti dan", "Itu adalah", "Saya suka itu",
                        "Terima kasih.")
] + [
    ("ms", t) for t in ("Dia pergi kerana", "Kami akan", "Mesyuarat akan diadakan di")
] + [
    ("vi", t) for t in ("Anh ấy đi học và", "Đây là sách của", "Tôi đã ăn cơm rồi")
] + [
    ("tl", t) for t in ("Kumain siya ng", "Mahal ko ang", "Kumain na ako")
] + [
    ("th", "สวัสดีครับ ทุกคน และ"), ("my", "မင်္ဂလာပါ။"), ("km", "សួស្តី"), ("lo", "ສະບາຍດີ"),
    ("en", ""), ("en", "   "), ("fr", "bonjour le monde"),
]


# More sentences for the golden file only: every prefix of each is a test case for the JavaScript port.
EXTRA_SENTENCES = [
    ("en", "\u201cWe can't wait,\u201d she said, \"because the bus leaves at noon\"."),
    ("en", "Prices rose by 4.5% in the third quarter - the biggest rise since 2019."),
    ("en", "Whether or not the board agrees, the plan goes ahead; nobody was surprised..."),
    ("en", "Dr. Aung's e-mail to the Ministry of Health arrived after the meeting had ended."),
    ("id", "Para peserta diminta untuk datang sebelum pukul delapan karena acara akan segera dimulai."),
    ("id", "Dia bilang bahwa harga beras naik, tetapi gajinya tidak berubah sejak tahun lalu."),
    ("ms", "Semasa mesyuarat itu, dia menjelaskan bahawa projek tersebut akan siap sebelum hujung bulan."),
    ("ms", "Kami pergi ke pasar untuk membeli sayur dan buah-buahan segar."),
    ("vi", "Nếu trời mưa thì chúng ta sẽ ở lại trong nhà và xem phim cùng nhau."),
    ("vi", "Họ đã làm việc với những người bạn của chúng tôi từ năm ngoái."),
    ("tl", "Kapag umulan bukas, hindi kami pupunta sa palengke dahil mahirap maglakad."),
    ("tl", "Sinabi ni Ana na ang mga bata ay naglalaro sa labas habang naghihintay ang nanay."),
    ("th", "วันนี้ ฝนตก หนัก มาก และ ถนน ถูก น้ำ ท่วม"),
    ("my", "ဒီနေ့ မိုးများ များ ရွာ တယ် ။"),
]


def load_relay(path: pathlib.Path):
    sys.path.insert(0, str(path))
    import linguistics  # noqa: PLC0415 - needs the path above
    return linguistics


def words_of(sentence: str) -> list[str]:
    return sentence.split()


def verdicts(linguistics, text: str, lang: str) -> dict:
    """The two answers to "is this a finished clause?": word lists alone, and lists plus the dependency parse."""
    lists = linguistics._complete(text, lang, None)
    parse = linguistics.completeness(text, lang) if linguistics.backend(lang) == "spacy" else lists
    return {"lists": list(lists), "parse": list(parse)}


def parse_of(linguistics, text: str, lang: str) -> dict:
    """English only: the dependency parse of a fragment, and what the parse ALONE says about it (the word lists are
    not consulted). Each token is [text, tag, relation, head index, is punctuation]."""
    nlp = linguistics.pipeline(lang)
    if nlp is None:
        return {}
    with linguistics._PIPELINE_LOCK:
        doc = nlp(text[:2000])
    assert not any(t.is_space for t in doc), "the head indices below assume no whitespace tokens"
    done, why = linguistics._parse_verdict(doc, [])
    return {"tree": [[t.text, t.pos_, t.dep_, t.head.i, int(t.is_punct)] for t in doc], "parseOnly": [done, why]}


def used_by_the_system(analysis) -> dict:
    """The analysis without noun chunks and grammatical features: they are computed but nothing reads them."""
    data = analysis.as_dict()
    data.pop("chunks", None)
    for token in data["tokens"]:
        token.pop("morph", None)
    return data


def gallery(linguistics) -> list[dict]:
    out = []
    for key, lang, sentence, note in EXAMPLES:
        analysis = linguistics.analyse(sentence, lang)
        words = words_of(sentence)
        cuts = []
        for k in range(1, len(words)):
            first = " ".join(words[:k])
            cuts.append({"after": k, "first": first, "rest": " ".join(words[k:]), **verdicts(linguistics, first, lang),
                         **(parse_of(linguistics, first, lang) if analysis.backend == "spacy" else {})})
        out.append({"id": key, "lang": lang, "text": sentence, "note": note, "backend": analysis.backend,
                    "analysis": used_by_the_system(analysis), "keywords": linguistics.keywords(analysis), "cuts": cuts,
                    "source": "FLEURS (CC-BY-4.0)" if key == "fleurs" else "written for this site"})
    return out


def lexicon(linguistics) -> dict:
    return {
        "spaced": list(linguistics.SPACED),
        "unspaced": list(linguistics.UNSPACED),
        "closedClass": linguistics.CLOSED_CLASS,
        "stopwords": {lang: sorted(linguistics.stopwords(lang)) for lang in linguistics.SPACED + linguistics.UNSPACED},
        "contentPos": list(linguistics.CONTENT_POS),
        "nameLabels": list(linguistics.NAME_LABELS),
        "describe": linguistics.describe()["languages"],
    }


def golden(linguistics) -> list[dict]:
    """Rule-layer answers (the spaCy pipeline switched off), the reference for the JavaScript port."""
    cases: list[tuple[str, str]] = [(lang, text) for _, lang, text, _ in EXAMPLES]
    for _, lang, sentence, _ in EXAMPLES:
        words = words_of(sentence)
        cases += [(lang, " ".join(words[:k])) for k in range(1, len(words))]
    for lang, sentence in EXTRA_SENTENCES:
        words = words_of(sentence)
        cases += [(lang, " ".join(words[:k])) for k in range(1, len(words) + 1)]
    cases += EXTRA_FRAGMENTS
    out = []
    with mock.patch.object(linguistics, "pipeline", return_value=None):
        for lang, text in cases:
            analysis = linguistics.analyse(text, lang)
            done, why = linguistics._complete(text, lang, None)
            out.append({"lang": lang, "text": text, "tokens": linguistics.tokenize(text, lang),
                        "complete": done, "reason": why,
                        "analysis": [[t.text, t.pos, t.stop, t.start, t.end] for t in analysis.tokens],
                        "keywords": linguistics.keywords(analysis)})
    return out


def results(relay: pathlib.Path) -> dict:
    completeness = json.loads((relay / "results" / "syntax_completeness.json").read_text(encoding="utf-8"))
    return {
        "split": completeness["split"],
        "completeness": {lang: {"sentences": row["sentences"],
                                "detectors": {name: {"falseAlarm": d["false_alarm_percent_of_full_sentences"],
                                                     "flaggedCuts": d["flagged_percent_of_random_cuts"],
                                                     "why": d["why_flagged"]}
                                              for name, d in row["detectors"].items()},
                                "falseAlarmWithPunctuation": row["false_alarm_percent_with_final_punctuation"]}
                         for lang, row in completeness["languages"].items()},
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--relay", type=pathlib.Path, required=True, help="the Polyglot Relay project folder")
    args = parser.parse_args()
    relay = args.relay.resolve()
    linguistics = load_relay(relay)
    if linguistics.backend("en") != "spacy":
        sys.exit("spaCy and en_core_web_sm are needed: the English examples must be parsed by the real parser")

    def write(path: pathlib.Path, data) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        print(f"wrote {path.relative_to(ROOT)}  ({path.stat().st_size // 1024} KB)")

    write(ROOT / "site/data/lexicon.json", lexicon(linguistics))
    write(ROOT / "site/data/gallery.json", gallery(linguistics))
    write(ROOT / "site/data/results.json", results(relay))
    write(ROOT / "tests/golden.json", golden(linguistics))


if __name__ == "__main__":
    main()
