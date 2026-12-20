// A small model of what web_ui.py does with a live slice that stops mid-clause. Pure functions, no DOM, so it can
// be tested (tests/sim.test.mjs) and the page only has to draw the result.
//
// All times are seconds, counted from the moment the audio of slice A reached the server.
//
//   transcribeA   how long the transcriber needs for slice A
//   gap           when the audio of the NEXT slice reaches the server (a speaker who carries straight on sends it
//                 about one slice length later: 2-8 s)
//   transcribeB   how long the transcriber needs for slice B
//   hold          POLYGLOT_SYNTAX_HOLD_SECONDS, how long A may wait (new rule), counted from when A's audio arrived
//   mode          "new": the rule in the repository now; "old": the first version, a fixed 6 s counted from when A's
//                 TRANSCRIPT came back, which could send a fragment on while the continuation was still being
//                 transcribed
//   aComplete     false when the detector says slice A stopped mid-clause (otherwise there is nothing to hold)
//
// The live loop checks held fragments every 0.5 s, so a flush happens on a half-second tick.

export const TICK = 0.5;
export const OLD_FIXED_WAIT = 6;

const roundUpToTick = (t) => Math.ceil(t / TICK - 1e-9) * TICK;

export function simulate({ transcribeA, gap, transcribeB, hold, mode = "new", aComplete = false }) {
  const aBack = transcribeA;
  const bBack = gap + transcribeB;
  const events = [
    { t: 0, kind: "audio", label: "Audio of slice A reaches the server" },
    { t: aBack, kind: "text", label: "Transcript of A is back" },
  ];
  const result = { mode, aBack, bBack, gap, events, held: !aComplete };

  if (aComplete) {
    events.push({ t: aBack, kind: "send", label: "A is a finished clause: sent to translation at once" });
    return { ...result, outcome: "sent", sentAt: aBack, deadline: null, flushAt: null };
  }

  // The moment the wait is over.
  const deadline = mode === "old" ? aBack + OLD_FIXED_WAIT : hold;
  events.push({ t: aBack, kind: "hold", label: `A ends mid-clause: held (wait ends at ${deadline.toFixed(1)} s)` });

  // When would a lone fragment be sent? The first tick on or after the deadline (and after A's transcript exists).
  const flushAt = roundUpToTick(Math.max(deadline, aBack));

  let merged;
  if (mode === "old") {
    // No awareness of slices in flight: B only merges if its transcript is back before the flush tick.
    merged = bBack < flushAt;
  } else {
    // A fragment is never sent while a later slice of the room is received and still being transcribed, so B
    // merges as long as its audio arrived before the flush would have happened.
    merged = gap <= flushAt;
  }

  events.push({ t: gap, kind: "audio", label: "Audio of slice B reaches the server" });
  if (merged) {
    const at = Math.max(bBack, aBack);
    events.push({ t: bBack, kind: "text", label: "Transcript of B is back" });
    events.push({ t: at, kind: "merge", label: "A and B joined into one clause and sent to translation" });
    events.sort((a, b) => a.t - b.t);
    return { ...result, outcome: "merged", sentAt: at, deadline, flushAt: null };
  }
  events.push({ t: flushAt, kind: "flush", label: "Wait over: A is sent to translation on its own" });
  events.sort((a, b) => a.t - b.t);
  return { ...result, outcome: "alone", sentAt: flushAt, deadline, flushAt };
}

/** The default wait: the longest slice plus two seconds (web_ui.syntax_hold_seconds). */
export const defaultHold = (maxSliceSeconds = 8) => maxSliceSeconds + 2;
