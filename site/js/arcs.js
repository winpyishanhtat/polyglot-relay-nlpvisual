// Dependency parse as an arc diagram: one arc from each word to the word it depends on, labelled with the
// relation. Arcs that enclose other arcs sit higher, so nothing crosses a label.
import { s } from "./dom.js";

const LEVEL = 26;          // vertical room per nesting level
const GAP = 8;

export function arcDiagram(tokens, { punct = false } = {}) {
  const widths = tokens.map((t) => Math.max(52, Array.from(t.text).length * 9 + 22));
  const centers = [];
  let x = 14;
  widths.forEach((w) => { centers.push(x + w / 2); x += w + GAP; });
  const width = x + 6;

  const arcs = tokens
    .map((t, i) => ({ i, head: t.head, dep: t.dep }))
    .filter((a) => a.head !== a.i && a.head >= 0 && (punct || a.dep !== "punct"))
    .map((a) => ({ ...a, lo: Math.min(a.i, a.head), hi: Math.max(a.i, a.head) }))
    .sort((a, b) => (a.hi - a.lo) - (b.hi - b.lo));
  arcs.forEach((a, idx) => {
    let level = 1;
    for (const b of arcs.slice(0, idx)) if (b.lo >= a.lo && b.hi <= a.hi) level = Math.max(level, b.level + 1);
    a.level = level;
  });
  const maxLevel = Math.max(1, ...arcs.map((a) => a.level));
  const top = 34;
  const base = top + maxLevel * LEVEL + 12;
  const height = base + 44;

  const svg = s("svg", { width, height, viewBox: `0 0 ${width} ${height}`, role: "img",
    "aria-label": "Dependency parse: " + arcs.map((a) => `${tokens[a.i].text} ${a.dep} ${tokens[a.head].text}`).join("; ") });

  // Where each arc lands on its head. Along a head, left to right: the arcs from the left (shortest first), then
  // the arcs from the right (longest first), so that nested arcs never cross each other's feet.
  const foot = new Map();
  tokens.forEach((_, head) => {
    const left = arcs.filter((a) => a.head === head && a.i < head).sort((a, b) => a.hi - a.lo - (b.hi - b.lo));
    const right = arcs.filter((a) => a.head === head && a.i > head).sort((a, b) => (b.hi - b.lo) - (a.hi - a.lo));
    const all = [...left, ...right];
    all.forEach((a, k) => foot.set(a, (k - (all.length - 1) / 2) * 7));
  });

  // arcs
  for (const a of arcs) {
    const toX = centers[a.head] + foot.get(a);
    const h = a.level * LEVEL * 1.3;
    const startX = centers[a.i];
    svg.append(s("path", { class: "arc", d: `M${startX},${base} C${startX},${base - h} ${toX},${base - h} ${toX},${base}` }));
    // arrow head on the dependent
    svg.append(s("path", { class: "head", d: `M${startX},${base + 1} l-4,-8 l8,0 z` }));
    svg.append(s("text", { class: "dep", x: (startX + toX) / 2, y: base - a.level * LEVEL * 0.975 - 3, "text-anchor": "middle" }, a.dep));
  }
  // root marker
  tokens.forEach((t, i) => {
    if (t.dep === "ROOT" || t.head === i) {
      svg.append(s("path", { class: "root", d: `M${centers[i]},${base} v-${maxLevel * LEVEL + 6}` }));
      svg.append(s("text", { class: "dep", x: centers[i], y: base - maxLevel * LEVEL - 10, "text-anchor": "middle" }, "ROOT"));
    }
  });
  // words and tags
  tokens.forEach((t, i) => {
    svg.append(s("text", { x: centers[i], y: base + 22, "text-anchor": "middle", "font-size": 15, "font-weight": 600 }, t.text));
    svg.append(s("text", { class: "pos", x: centers[i], y: base + 38, "text-anchor": "middle" }, t.pos));
  });
  return svg;
}
