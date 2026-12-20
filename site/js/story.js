// "Follow one sentence": six steps from microphone to caption, for the sentence and cut chosen on the page.
// The explanation is plain language; the picture on the right is built from the real data for that cut.
import { h, s, clear } from "./dom.js";
import { ladder, plainReason, tagName } from "./plain.js";
import { mulberry32 } from "./quiz-model.js";

const TARGETS = [["id", "Indonesian"], ["ms", "Malay"], ["vi", "Vietnamese"], ["tl", "Filipino"], ["th", "Thai"], ["my", "Burmese"], ["km", "Khmer"], ["lo", "Lao"]];
const AUTOPLAY_MS = 4200;

const STEPS = [
  { id: "hear", short: "Hear", title: "The browser listens, and cuts at pauses",
    text: "The microphone is recorded in the browser. When the speaker pauses for about a third of a second, the audio is cut into a slice 2–8 seconds long.",
    why: "People pause to breathe or think, not only at the end of a sentence, so a cut can land in the middle of a clause.", code: "ui/live_slicer.js" },
  { id: "transcribe", short: "Transcribe", title: "Each slice becomes text",
    text: "Every slice is sent to speech-to-text (Whisper, or Gemini for some languages) and comes back as plain text.",
    why: "From here on the system only has words: it cannot hear that the speaker is about to carry on.", code: "web_ui.py · live slice" },
  { id: "analyse", short: "Analyse", title: "Has the speaker finished the clause?",
    text: "Before translating, the system looks for evidence, cheapest first: the end punctuation, then the last word, then (English only) the grammar parse. It stops at the first evidence it finds.",
    why: "This is where the NLP methods earn their place. The last word is usually enough: nothing can end on “the”.", code: "linguistics.completeness()" },
  { id: "hold", short: "Hold", title: "An unfinished clause waits",
    text: "Instead of being translated, the text goes to a waiting room, until the next slice arrives or the wait runs out.",
    why: "If the speaker really stopped there, waiting only delays the caption a little. That is why the wait is limited.", code: "web_ui.py · _after_hold" },
  { id: "merge", short: "Merge", title: "The next slice joins the front of the line",
    text: "When the next slice has been transcribed, the held text is put in front of it, and the two are treated as one piece of speech.",
    why: "The translators now see the whole clause, so “at the” and “old station” are no longer in different requests.", code: "web_ui.py · _after_hold" },
  { id: "translate", short: "Translate", title: "One clause, translated once per language",
    text: "The finished clause goes to the worker pool of every target language, and the captions appear on every screen.",
    why: "A fragment translated alone is a guess about what is missing; a whole clause is not.", code: "per-language worker pools" },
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
    const held = ctx.held;
    clear(pipe, STEPS.map((st, i) => {
      const skipped = !held && (st.id === "hold" || st.id === "merge");
      return h("li", null, h("button", { type: "button", class: `st-node${i === step ? " active" : ""}${i < step ? " done" : ""}${skipped ? " skipped" : ""}`,
        "aria-current": i === step ? "step" : "false", onclick: () => go(i) },
        h("span", { class: "st-dot" }, skipped ? "–" : String(i + 1)), h("span", { class: "st-name" }, st.short)));
    }));
    pipe.style.setProperty("--p", String(step / (STEPS.length - 1)));
    const st = STEPS[step];
    const skipNote = !held && (st.id === "hold" || st.id === "merge")
      ? h("p", { class: "note warn" }, "Skipped for this cut: the first part is a finished clause, so it is translated at once. Pick an amber gap in “Where it cuts” to see a hold.") : null;
    clear(copy,
      h("p", { class: "eyebrow" }, `Step ${step + 1} of ${STEPS.length}`),
      h("h3", null, st.title), h("p", null, st.text),
      h("p", { class: "st-why" }, h("b", null, "Why it matters: "), st.why),
      skipNote,
      h("p", { class: "note" }, "In the code: ", h("code", null, st.code)));
    clear(visual, VISUALS[st.id](ctx));
    back.disabled = step === 0;
    next.disabled = step === STEPS.length - 1;
  }

  return { render };
}

/* ---------- the pictures ---------- */
const box = (cls, label, text) => h("div", { class: `slice ${cls}` }, h("small", null, label), text);

function hashOf(text) {
  let x = 2166136261;
  for (const c of text) x = Math.imul(x ^ c.codePointAt(0), 16777619);
  return x >>> 0;
}

function hearVisual({ ex, cut }) {
  const words = ex.text.split(/\s+/);
  const k = cut.after;
  const rng = mulberry32(hashOf(ex.text));
  const bars = [];
  words.forEach((w, i) => {
    const n = Math.max(3, Math.min(11, Math.round(Array.from(w).length * 1.1)));
    for (let j = 0; j < n; j++) bars.push({ h: 10 + Math.round(rng() * 40), slice: i < k ? "a" : "b" });
    if (i === k - 1) for (let j = 0; j < 7; j++) bars.push({ h: 3, slice: "pause" });
    else if (i < words.length - 1) bars.push({ h: 4, slice: i < k ? "a" : "b" });
  });
  const W = 560, H = 120, mid = 52;
  const bw = Math.min(5, (W - 24) / bars.length);
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", class: "wave",
    "aria-label": `Illustration of speech: slice A is “${cut.first}”, then a pause, then slice B is “${cut.rest}”.` });
  const firstPause = bars.findIndex((b) => b.slice === "pause");
  bars.forEach((b, i) => svg.append(s("rect", { class: `bar-${b.slice}`, x: 12 + i * bw, y: mid - b.h / 2, width: Math.max(1, bw - 1.2), height: b.h, rx: 1 })));
  const aEnd = firstPause >= 0 ? firstPause : bars.length;
  const pauseEnd = firstPause >= 0 ? firstPause + 7 : bars.length;
  svg.append(s("text", { class: "lbl a", x: 12 + (aEnd * bw) / 2, y: 104, "text-anchor": "middle" }, "slice A"));
  if (firstPause >= 0) {
    svg.append(s("line", { class: "cutline", x1: 12 + (firstPause + 3.5) * bw, x2: 12 + (firstPause + 3.5) * bw, y1: 8, y2: 92 }));
    svg.append(s("text", { class: "lbl", x: 12 + (firstPause + 3.5) * bw, y: 14, "text-anchor": "middle" }, "pause → cut"));
    svg.append(s("text", { class: "lbl b", x: 12 + ((pauseEnd + bars.length) * bw) / 2, y: 104, "text-anchor": "middle" }, "slice B"));
  }
  return h("div", null, svg, h("p", { class: "note" }, "Illustration: bar heights are not real audio. The cut position is the one you selected."));
}

function transcribeVisual({ cut }) {
  return h("div", { class: "st-flow" },
    box("a", "Slice A · audio → speech-to-text", cut.first),
    h("div", { class: "st-arrow", "aria-hidden": "true" }, "…and a moment later"),
    box("b dim", "Slice B · the speaker is still talking", cut.rest));
}

function analyseVisual({ ex, cut, rules }) {
  const l = ladder(cut.lists, cut.parse, ex.lang);
  const a = rules.analyse(cut.first, ex.lang);
  const last = a.tokens.filter((t) => t.pos !== "PUNCT").at(-1);
  const icon = { hold: "⏸", send: "✓", no: "·", skipped: "–", unavailable: "n/a" };
  return h("div", null,
    h("p", { class: "note" }, "What was said before the pause, with the last word marked:"),
    h("div", { class: "chips" }, a.tokens.map((t) => h("span", { class: "chip" + (t === last ? " lastword" : "") + (t.pos === "X" || t.pos === "PUNCT" ? "" : " pos-func"), title: t.pos },
      h("b", null, t.text), h("small", null, t === last ? "last word" : t.pos === "X" || t.pos === "PUNCT" ? "" : tagName(t.pos))))),
    h("ol", { class: "ladder" }, l.rows.map((r) => h("li", { class: `rung ${r.outcome}` },
      h("span", { class: "rung-i", "aria-hidden": "true" }, icon[r.outcome]),
      h("span", null, h("b", null, r.q), r.detail && h("span", { class: "note" }, " ", r.detail))))),
    h("p", { class: "verdict-line" }, l.decision === "hold"
      ? h("span", { class: "verdict hold" }, "⏸ Hold it")
      : h("span", { class: "verdict send" }, "✓ Send it on"),
    " ", h("span", { class: "note" }, plainReason((ex.lang === "en" ? cut.parse : cut.lists)[1]))));
}

function holdVisual({ cut, held, hold }) {
  if (!held) return h("div", { class: "st-flow" }, box("ab", "Not held", cut.first), h("p", { class: "note" }, "A finished clause goes straight to translation."));
  const R = 38, C = 2 * Math.PI * R;
  const ring = s("svg", { viewBox: "0 0 100 100", class: "ring", role: "img", "aria-label": `Countdown ring: up to ${hold} seconds` },
    s("circle", { cx: 50, cy: 50, r: R, class: "ring-bg" }),
    s("circle", { cx: 50, cy: 50, r: R, class: "ring-fg", "stroke-dasharray": C, style: `--len:${C}` }),
    s("text", { x: 50, y: 48, "text-anchor": "middle", class: "ring-n" }, String(hold)),
    s("text", { x: 50, y: 64, "text-anchor": "middle", class: "ring-u" }, "s max"));
  return h("div", { class: "st-hold" }, ring,
    h("div", null, box("a", "Waiting room", cut.first),
      h("ul", { class: "st-list" },
        h("li", null, "The wait counts from when the audio arrived, not from when its text came back."),
        h("li", null, "It never ends while the next slice is still being transcribed."),
        h("li", null, "If the speaker really stopped, it is sent as it is after the limit."))));
}

function mergeVisual({ ex, cut, held }) {
  if (!held) return h("p", { class: "unavailable" }, "Nothing to join: the first part was finished and has already been sent.");
  return h("div", { class: "st-merge" },
    box("a", "Held", cut.first), h("span", { class: "st-op", "aria-hidden": "true" }, "+"),
    box("b", "Next slice", cut.rest), h("span", { class: "st-op", "aria-hidden": "true" }, "="),
    box("ab joined", "One clause", ex.text));
}

function translateVisual({ ex, cut, held }) {
  const text = held ? ex.text : cut.first;
  return h("div", null,
    box("ab", held ? "Whole clause" : "Finished first part", text),
    h("div", { class: "st-fan", "aria-label": "Target languages" }, TARGETS.map(([code, name]) => h("span", { class: "st-lang" }, h("b", null, code), name))),
    h("p", { class: "note" }, "One request per language, each with the full clause. The “A real example” section below shows a real Indonesian result."));
}

const VISUALS = { hear: hearVisual, transcribe: transcribeVisual, analyse: analyseVisual, hold: holdVisual, merge: mergeVisual, translate: translateVisual };
