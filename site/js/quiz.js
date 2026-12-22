// "Think like the detector": eight real stopping points; the visitor guesses finished or unfinished, then sees the system's real
// verdict and the reason in plain words. Rounds come from quiz-model.js.
import { h, clear } from "./dom.js";
import { buildRounds, score, verdictLine } from "./quiz-model.js";
import { plainReason } from "./plain.js";

const LANG = { en: "English", id: "Indonesian", ms: "Malay", vi: "Vietnamese", tl: "Filipino" };
const N = 8;

export function mountQuiz(root, gallery) {
  let seed = (Date.now() % 1000000) + 1;
  let rounds = buildRounds(gallery, seed, N);
  let answers = [];
  let i = 0;

  function restart() {
    seed += 7919;
    rounds = buildRounds(gallery, seed, N);
    answers = [];
    i = 0;
    draw();
  }

  function dots() {
    return h("ol", { class: "qz-dots", "aria-label": "Progress" }, rounds.map((r, k) => {
      const state = answers[k] === undefined ? (k === i ? "now" : "todo") : answers[k] === r.held ? "right" : "wrong";
      return h("li", { class: `qz-dot ${state}`, "aria-label": `Round ${k + 1}: ${state}` }, String(k + 1));
    }));
  }

  function answer(guessHold) {
    if (answers[i] !== undefined) return;
    answers[i] = guessHold;
    draw();
    root.querySelector(".qz-next")?.focus();
  }

  function draw() {
    if (i >= rounds.length) return summary();
    const r = rounds[i];
    const done = answers[i] !== undefined;
    const right = done && answers[i] === r.held;
    const choice = (label, hold, hint) => h("button", { type: "button", class: "btn qz-choice", disabled: done, onclick: () => answer(hold) },
      h("b", null, label), h("small", null, hint));
    clear(root,
      dots(),
      h("div", { class: "qz-card" },
        h("p", { class: "note" }, `Round ${i + 1} of ${rounds.length} · ${LANG[r.lang]}. A speaker says…`),
        h("p", { class: "qz-said" }, "“", r.first, "”", h("span", { class: "qz-pause" }, " … ⏸ the text stops")),
        h("p", null, "Does the detector judge this clause ", h("b", null, "unfinished"), " (more is still to come) or ", h("b", null, "finished"), "?"),
        h("div", { class: "qz-choices" }, choice("⏸ Unfinished", true, "the rest is still to come"), choice("✓ Finished", false, "it could be complete"))),
      done && h("div", { class: `qz-result ${right ? "right" : "wrong"}`, role: "status" },
        h("p", null, h("b", null, right ? "✓ You matched the detector. " : "✗ Not what the detector did. "),
          "It judges this ", h("b", null, r.held ? "unfinished" : "finished"), "."),
        h("p", null, plainReason(r.reason)),
        h("p", { class: "note" }, "What the speaker said next: “", r.rest, "”"),
        h("button", { type: "button", class: "btn primary qz-next", onclick: () => { i++; draw(); } }, i === rounds.length - 1 ? "See my score" : "Next round →")));
  }

  function summary() {
    const sc = score(rounds, answers);
    clear(root, dots(),
      h("div", { class: "qz-card" },
        h("p", { class: "eyebrow" }, "Your result"),
        h("p", { class: "qz-score" }, `${sc.correct} / ${sc.total}`),
        h("p", null, verdictLine(sc)),
        sc.missed.length > 0 && h("div", null, h("b", null, "The ones you missed"),
          h("ul", { class: "st-list" }, sc.missed.map((k) => h("li", null, "“", rounds[k].first, "”: ", plainReason(rounds[k].reason))))),
        h("button", { type: "button", class: "btn primary", onclick: restart }, "Play again with new cuts")));
  }

  draw();
}
