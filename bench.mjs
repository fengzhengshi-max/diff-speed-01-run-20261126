// Benchmark: runs this workdir's solve.js and the house baseline over the
// kit practice cases several times, reports median per-case times and the
// speedup, and checks the answers are byte-identical across two full runs
// (determinism). Usage: node bench.mjs [rounds]
import { readFileSync } from 'node:fs';

const KIT = '/home/hatch/workspace/make-fun/diff-speed-01-run-20261126-kit';
const ROUNDS = Number(process.argv[2] ?? 5);
const cases = JSON.parse(readFileSync(`${KIT}/practice/input/cases.json`, 'utf8'));
const expected = JSON.parse(readFileSync(`${KIT}/practice/reference/expected.json`, 'utf8'));
const { run } = await import('./solve.js');
const { run: base } = await import(`${KIT}/baselines/makefun-diff/solve.js`);

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

async function timeAll(fn, rounds) {
  const perCase = cases.map(() => []);
  const totals = [];
  for (let r = 0; r < rounds; r++) {
    const t0 = process.hrtime.bigint();
    for (let i = 0; i < cases.length; i++) {
      const a = process.hrtime.bigint();
      fn(cases[i].input);
      const b = process.hrtime.bigint();
      perCase[i].push(Number(b - a) / 1e6);
    }
    totals.push(Number(process.hrtime.bigint() - t0) / 1e6);
  }
  return { perCase: perCase.map(median), total: median(totals) };
}

console.log(`rounds=${ROUNDS} (median)`);
const mine = await timeAll(run, ROUNDS);
const theirs = await timeAll(base, 3);
let allOk = true;
for (let i = 0; i < cases.length; i++) {
  const ok = run(cases[i].input) === expected.cases[i].output;
  if (!ok) allOk = false;
  console.log(`${cases[i].id}: mine ${mine.perCase[i].toFixed(1)}ms  baseline ${theirs.perCase[i].toFixed(1)}ms  speedup ${(theirs.perCase[i] / mine.perCase[i]).toFixed(2)}x  match=${ok}`);
}
console.log(`total: mine ${mine.total.toFixed(1)}ms  baseline ${theirs.total.toFixed(1)}ms  speedup ${(theirs.total / mine.total).toFixed(2)}x`);
console.log(`all match expected: ${allOk}`);

// Determinism: two full runs, byte-identical answers.
const first = cases.map((c) => run(c.input));
const second = cases.map((c) => run(c.input));
console.log(`deterministic across two full runs: ${first.every((a, i) => a === second[i])}`);
