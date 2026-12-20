// The timeline of the hero replay: a speaker says a sentence, pauses mid-clause, and carries on. Two columns show
// what the translators receive with and without the hold. Pure data, so it can be tested; replay.js draws it.

export const WORD_MS = 330;       // time between spoken words
export const PAUSE_MS = 1100;     // the pause that makes the microphone cut

/** @returns stages in time order: { t, spoken, mic, old:{pieces,note}, hold:{pieces,note} }
 *  A piece is { text, state } where state is "sent" | "fragment" | "held" | "joined" | "waiting". */
export function buildStages(sentence, pauseAfter) {
  const words = sentence.split(/\s+/).filter(Boolean);
  if (pauseAfter < 1 || pauseAfter >= words.length) throw new RangeError("the pause must fall inside the sentence");
  const first = words.slice(0, pauseAfter).join(" ");
  const rest = words.slice(pauseAfter).join(" ");
  const whole = words.join(" ");
  const stages = [];
  let t = 0;
  const add = (spoken, mic, old, hold) => stages.push({ t, spoken, mic, old, hold });

  add(0, "listening", { pieces: [], note: "" }, { pieces: [], note: "" });
  for (let i = 1; i <= pauseAfter; i++) { t += WORD_MS; add(i, "speaking", { pieces: [], note: "" }, { pieces: [], note: "" }); }
  t += PAUSE_MS * 0.5;
  add(pauseAfter, "pause", { pieces: [], note: "" }, { pieces: [], note: "" });
  t += PAUSE_MS * 0.5;
  add(pauseAfter, "cut", { pieces: [{ text: first, state: "fragment" }], note: "Sent to translation on its own" },
    { pieces: [{ text: first, state: "held" }], note: "Ends mid-clause: held, waiting for the next slice" });
  for (let i = pauseAfter + 1; i <= words.length; i++) {
    t += WORD_MS;
    add(i, "speaking", { pieces: [{ text: first, state: "fragment" }], note: "Sent to translation on its own" },
      { pieces: [{ text: first, state: "held" }], note: "Ends mid-clause: held, waiting for the next slice" });
  }
  t += 700;
  add(words.length, "cut", { pieces: [{ text: first, state: "fragment" }, { text: rest, state: "fragment" }], note: "Two fragments translated separately" },
    { pieces: [{ text: first, state: "waiting" }, { text: rest, state: "waiting" }], note: "The next slice arrived: joining" });
  t += 900;
  add(words.length, "done", { pieces: [{ text: first, state: "fragment" }, { text: rest, state: "fragment" }], note: "Two fragments translated separately" },
    { pieces: [{ text: whole, state: "joined" }], note: "Translated once, as one clause" });
  return stages;
}

export const REST_MS = 3200;
