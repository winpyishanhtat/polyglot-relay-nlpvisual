// "Think like the detector": rounds are real stopping points of the example sentences, with the system's real verdict.
// Pure functions (seeded, so tests are repeatable); quiz.js draws them.

const LANGS = ["en", "id", "ms", "vi", "tl"];   // the languages the system can judge unfinished

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(list, rng) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** `n` rounds, half of them stopping points the system judges unfinished and half finished, in random order. */
export function buildRounds(gallery, seed, n = 8) {
  const rng = mulberry32(seed);
  const pools = { hold: [], send: [] };
  for (const ex of gallery) {
    if (!LANGS.includes(ex.lang)) continue;
    for (const cut of ex.cuts) {
      const [done, why] = ex.lang === "en" ? cut.parse : cut.lists;
      pools[done ? "send" : "hold"].push({ exampleId: ex.id, lang: ex.lang, first: cut.first, rest: cut.rest, held: !done, reason: why });
    }
  }
  const holds = Math.ceil(n / 2);
  const picked = [...shuffle(pools.hold, rng).slice(0, holds), ...shuffle(pools.send, rng).slice(0, n - holds)];
  return shuffle(picked, rng);
}

export function score(rounds, answers) {
  let correct = 0;
  const missed = [];
  rounds.forEach((r, i) => {
    if (answers[i] === undefined) return;
    if (answers[i] === r.held) correct++;
    else missed.push(i);
  });
  return { correct, answered: answers.filter((a) => a !== undefined).length, total: rounds.length, missed };
}

export function verdictLine({ correct, total }) {
  const share = total ? correct / total : 0;
  if (share === 1) return "Perfect: you think exactly like the detector.";
  if (share >= 0.75) return "Very close. You have the idea: look at the last word.";
  if (share >= 0.5) return "Half right. The reasons below show what the detector looks for.";
  return "The detector is stricter than intuition. Look at the reasons: it mostly reads the last word.";
}
