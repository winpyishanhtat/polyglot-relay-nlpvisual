// The hero animation: one sentence, spoken word by word, cut at a pause. Left column: what happens if every slice
// is translated on its own. Right column: what happens when an unfinished slice is held and joined to the next.
// Timeline data comes from replay-model.js. Loops on its own, has a Pause button, and under "reduce motion" it
// starts on the finished picture instead of moving.
import { h, clear } from "./dom.js";
import { buildStages, REST_MS } from "./replay-model.js";

const BADGE = { fragment: "sent on its own", held: "held · waiting", waiting: "joining…", joined: "one clause" };
const MIC = { listening: "● listening", speaking: "● speaking", pause: "⏸ pause: the microphone cuts here", cut: "✂ slice cut" };

export function mountReplay(root, { sentence, pauseAfter }) {
  const stages = buildStages(sentence, pauseAfter);
  const words = sentence.split(/\s+/).filter(Boolean);
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let timers = [];
  let at = 0;
  let playing = false;
  let before = new Set();

  const speech = h("p", { class: "rp-speech", "aria-hidden": "true" });
  const mic = h("div", { class: "rp-mic", "aria-hidden": "true" });
  const lane = (title, cls) => {
    const boxes = h("div", { class: "rp-boxes" });
    const note = h("p", { class: "rp-note" });
    return { el: h("div", { class: `rp-lane ${cls}`, "aria-hidden": "true" }, h("h4", null, title), boxes, note), boxes, note };
  };
  const oldLane = lane("Translate every slice on its own", "old");
  const holdLane = lane("Hold unfinished clauses, then join", "hold");
  const button = h("button", { type: "button", class: "btn", onclick: toggle });

  clear(root,
    h("div", { class: "rp-head" }, h("b", null, "Live replay"), button),
    speech, mic,
    h("div", { class: "rp-lanes" }, oldLane.el, holdLane.el),
    h("p", { class: "note rp-caption" }, "A pause that lands inside a clause is where translation goes wrong."));
  root.setAttribute("role", "group");
  root.setAttribute("aria-label",
    `Animation. A speaker says “${sentence}” and pauses after “${words.slice(0, pauseAfter).join(" ")}”. ` +
    "Translating each slice alone gives two fragments. Holding the unfinished slice and joining it to the next gives one clause.");

  function drawLane(l, stage, key) {
    const pieces = stage[key].pieces;
    const now = new Set(pieces.map((p) => p.state + "|" + p.text));
    clear(l.boxes, pieces.map((p) => h("div", { class: `rp-box ${p.state}${before.has(key + p.state + "|" + p.text) ? "" : " fresh"}` },
      h("small", null, BADGE[p.state]), p.text)));
    l.note.textContent = stage[key].note;
    return [...now].map((k) => key + k);
  }

  function show(i) {
    at = i;
    const st = stages[i];
    clear(speech,
      words.slice(0, st.spoken).map((w, j) => h("span", { class: "rp-w" + (j === st.spoken - 1 && st.mic === "speaking" ? " new" : "") }, w, " ")),
      (st.mic === "pause" || st.mic === "cut") && st.spoken === pauseAfter && h("span", { class: "rp-cut", title: "the cut" }, "✂"),
      st.spoken === 0 && h("span", { class: "rp-hint" }, "…"));
    clear(mic, h("span", { class: `rp-state ${st.mic}` }, MIC[st.mic]));
    before = new Set([...drawLane(oldLane, st, "old"), ...drawLane(holdLane, st, "hold")]);
    label();
  }

  function label() {
    button.textContent = playing ? "Pause" : at >= stages.length - 1 ? "Replay" : "Play";
    button.setAttribute("aria-label", button.textContent + " the animation");
  }

  function stop() { timers.forEach(clearTimeout); timers = []; playing = false; }

  function play(from) {
    stop();
    playing = true;
    before = new Set();
    const base = stages[from].t;
    stages.slice(from).forEach((st, k) => timers.push(setTimeout(() => show(from + k), st.t - base)));
    timers.push(setTimeout(() => { if (reduce) { playing = false; label(); } else play(0); }, stages.at(-1).t - base + REST_MS));
    label();
  }

  function toggle() {
    if (playing) { stop(); label(); return; }
    play(at >= stages.length - 1 ? 0 : at);
  }

  if (reduce) { show(stages.length - 1); } else { play(0); }
  return { stop };
}
