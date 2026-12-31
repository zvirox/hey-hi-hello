// Rendering is deterministic. CI checks the committed measurements without timing the runner.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";

const read = (file) => fs.readFileSync(file, "utf8");
const data = "tests/benchmarks/results";
const run = JSON.parse(read(`${data}/curated-v1.json`));
const scores = JSON.parse(read(`${data}/evaluation-v1.json`));
assert.equal(run.schema, 1);
assert.equal(scores.schema, 1);
assert.equal(
  run.promptsSha256,
  createHash("sha256").update(read("tests/benchmarks/prompts.json")).digest("hex"),
);
assert(read("tests/eval/FIXTURES.sha256").includes(run.skillsSha256));
assert(run.host.cpu && run.host.node && run.method.cold);
assert(run.p95Ms > 0 && run.coldMedianMs > 0);
const ratio = ({ hits, total }) => {
  assert(
    Number.isInteger(hits) && Number.isInteger(total) && hits >= 0 && hits <= total && total > 0,
  );
  return `${hits}/${total}`;
};
const p95 = `${run.p95Ms.toFixed(2)} ms`;
const cold = `${run.coldMedianMs.toFixed(1)} ms`;
const curated = ratio({ hits: run.hit3, total: run.total });
const chart = read(".github/assets/evaluation.svg");
for (const score of [
  curated,
  ...[scores.tuning, scores.historical, scores.baseline, scores.enhanced, scores.hybrid].map(ratio),
]) {
  assert(chart.includes(`>${score} (`), `Update evaluation.svg to show ${score}`);
}
const link = "https://github.com/zvirox/hey-hi-hello/blob/main/";
const timing = `  <strong>${p95}</strong> lexical p95 · <strong>${cold}</strong> cold CLI median · <strong>5 agents</strong> (4 auto hooks + manual) · <strong>0 network calls</strong> during routing`;
const evaluation = `The [recorded run](${link}${data}/curated-v1.json) measured lexical ranking on ${run.skills} synthetic skills. The in-sample curated benchmark reached ${curated} Hit@3 at a zero score floor. At the production floor, ${run.empties} prompts returned no matches. In-sample tuning reached ${ratio(scores.tuning)} Hit@3 (${scores.tuning.empty} empty) and historical validation reached ${ratio(scores.historical)} (${scores.historical.empty} empty).

On V2-P2 validation, default \`baseline\` reached ${ratio(scores.baseline)} Hit@3 and opt-in \`enhanced\` reached ${ratio(scores.enhanced)}. Experimental \`hybrid\` reached ${ratio(scores.hybrid)} and left ${scores.hybrid.negativeEmpty}/${scores.hybrid.negativeTotal} supplemental negatives empty. It missed the selection and false activation targets. See [methodology and historical results](${link}${scores.source}).`;
function render(file, replacements) {
  const original = read(file);
  let updated = original;
  for (const [pattern, value] of replacements) {
    assert(pattern.test(updated), `Missing metric in ${file}: ${pattern}`);
    updated = updated.replace(pattern, value);
  }
  if (updated === original) return;
  if (!process.argv.includes("--write"))
    throw new Error(`${file} metrics are stale. Run npm run metrics:write.`);
  fs.writeFileSync(file, updated);
}
render("README.md", [
  [
    /<!-- timing:start -->[\s\S]*?<!-- timing:end -->/,
    `<!-- timing:start -->\n${timing}\n<!-- timing:end -->`,
  ],
  [
    /<!-- evaluation:start -->[\s\S]*?<!-- evaluation:end -->/,
    `<!-- evaluation:start -->\n${evaluation}\n<!-- evaluation:end -->`,
  ],
  [
    /(hero\.svg" alt=")[^"]+/,
    `$1Example routing 163 installed skills to 2 matches. Separate benchmark on ${run.skills} skills measured ${p95} lexical p95.`,
  ],
  [
    /(evaluation\.svg" alt=")[^"]+/,
    `$1Hit@3 across curated (${curated}), tuning (${ratio(scores.tuning)}), historical validation (${ratio(scores.historical)}), baseline (${ratio(scores.baseline)}), enhanced (${ratio(scores.enhanced)}) and experimental hybrid (${ratio(scores.hybrid)})`,
  ],
]);
render(".github/assets/hero.svg", [
  [
    /(<desc id="hhh-hero-desc">)[^<]+/,
    `$1Example routing 163 installed skills to 2 matches offline. Separate benchmark on ${run.skills} skills measured ${p95} lexical p95 and ${cold} median cold startup.`,
  ],
  [/(x="40" y="238"[^>]+>)[\d.]+ ms/, `$1${p95}`],
  [/(x="262" y="238"[^>]+>)[\d.]+ ms/, `$1${cold}`],
]);
