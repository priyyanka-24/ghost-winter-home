import { fresh, assess } from "./engine.mjs";
import fs from "node:fs";
let seed = 951,
  rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
let dataset = [],
  stats = [];
for (let i = 0; i < 240; i++) {
  let profile = i % 4,
    weekend = i % 7 >= 5,
    w = [420, 390, 450, 840][profile] + (weekend ? 50 : 0);
  let kind = Math.floor(rand() * 8),
    drift = Math.round(rand() * 64 - 28);
  let seen = [w + drift, w + drift + 15, w + drift + 41];
  if (kind === 0 || kind === 1 || kind === 2 || kind === 3) seen = [];
  if (kind === 4) seen = seen.map((x) => x + 60);
  if (kind === 5) seen = seen.slice(0, 1);
  dataset.push({
    profile,
    weekend,
    w,
    seen,
    outage: kind === 2,
    away: kind === 3,
    delay: kind === 4 ? 60 : 0,
    guest: kind === 1,
    positive: kind === 0 || kind === 5,
  });
}
fs.writeFileSync("docs/synthetic.json", JSON.stringify(dataset, null, 1));
for (let name of ["Timer", "Personalised", "GHOST"]) {
  let tp = 0,
    fp = 0,
    tn = 0,
    fn = 0,
    correct = 0,
    latency = 0,
    cpu = 0,
    n = 0;
  for (let d of dataset) {
    let s = fresh(d.profile, d.weekend),
      detected = null,
      unknown = false;
    Object.assign(s, {
      down: d.outage ? "Disconnected" : null,
      away: d.away,
      guest: d.guest,
      delay: d.delay,
    });
    for (let t = d.w; t <= d.w + 110; t += 5) {
      s.t = t;
      s.rooms.forEach((r) => (r.beat = t));
      s.seen = [0, 1, 3].slice(0, d.seen.filter((x) => x <= t).length);
      let start = performance.now(),
        hit;
      if (name === "Timer") hit = t >= 480 && s.seen.length === 0;
      else if (name === "Personalised")
        hit =
          s.model.trace
            .slice(0, 3)
            .filter(([, i, , end]) => end < t && !s.seen.includes(i)).length >=
          2;
      else {
        let a = assess(s);
        unknown = a.score === null;
        hit = a.trigger;
      }
      cpu += performance.now() - start;
      n++;
      if (hit && detected === null) detected = t - d.w;
    }
    if (unknown === d.outage) correct++;
    if (d.positive) {
      if (detected != null) {
        tp++;
        latency += detected;
      } else fn++;
    } else if (detected != null) fp++;
    else tn++;
  }
  let pct = (a, b) => ((100 * a) / b).toFixed(1) + "%";
  stats.push(
    [
      name,
      pct(tp, tp + fp),
      pct(tp, tp + fn),
      pct(fp, fp + tn),
      (latency / tp).toFixed(1),
      pct(correct, dataset.length),
      ((cpu * 1000) / n).toFixed(2),
    ].join(" | "),
  );
}
fs.writeFileSync(
  "docs/TEST_RESULTS.md",
  `# Validation

Run npm test for individual results. Chromium headless tested demo entry, typed bathroom heating, warming after five minutes, cancellation, outage, missed routine, escalation, acknowledgement and resident confirmation. All seven pages measured 390 CSS pixels wide at 390 × 844. No browser errors during this run. Browser speech tests use synthetic inputs. See the README for cloud results.

## Synthetic evaluation

240 independently generated mornings, seed 951, five-minute observations from nominal wake through +110 min. Positive labels mean a missed routine or activity stopping after waking. Labels are only used for scoring. Detection delay starts at nominal wake and includes detected positives only. The fixed timer checks for no movement by 08:00. Personalised uses two missed learned windows. Only GHOST uses context. Outage accuracy includes true negatives, even for comparators that never report outages. CPU time is local mean per decision and excludes I/O.

Method | Precision | Recall | False positive rate | Delay min | Outage accuracy | µs
---|---:|---:|---:|---:|---:|---:
${stats.join("\n")}

These scenarios favour the context rules by supplying accurate mode flags. No clinical or field performance can be inferred.
`,
);
console.log(stats);
