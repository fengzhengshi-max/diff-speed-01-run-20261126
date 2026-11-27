// Local verification for diff-speed-01: runs this workdir's solve.js on the
// kit practice cases and on a table of edge cases, comparing byte-for-byte
// against the kit's expected answers (practice) and the house baseline
// oracle (edge cases). Usage: node verify.mjs [--bench]
import { readFileSync } from 'node:fs';

const KIT = '/home/hatch/workspace/make-fun/diff-speed-01-run-20261126-kit';
const { run } = await import('./solve.js');
const { run: oracle } = await import(`${KIT}/baselines/makefun-diff/solve.js`);

const cases = JSON.parse(readFileSync(`${KIT}/practice/input/cases.json`, 'utf8'));
const expected = JSON.parse(readFileSync(`${KIT}/practice/reference/expected.json`, 'utf8'));

let fail = 0;
const times = [];
for (let i = 0; i < cases.length; i++) {
  const t0 = process.hrtime.bigint();
  const got = run(cases[i].input);
  const t1 = process.hrtime.bigint();
  const ms = Number(t1 - t0) / 1e6;
  times.push(ms);
  const want = expected.cases[i].output;
  const ok = got === want;
  if (!ok) {
    fail++;
    console.log(`${cases[i].id}: MISMATCH got ${got.length} want ${want.length}`);
    for (let j = 0; j < Math.min(got.length, want.length); j++) {
      if (got[j] !== want[j]) {
        console.log(`  first diff at char ${j}: got ${JSON.stringify(got.slice(j, j + 120))} want ${JSON.stringify(want.slice(j, j + 120))}`);
        break;
      }
    }
  } else {
    console.log(`${cases[i].id}: OK ${ms.toFixed(1)}ms outLen=${got.length} header=${got.split('\n')[0]}`);
  }
}

// Edge cases, oracle = house baseline.
const edges = [
  ['empty/empty', { old: '', new: '' }],
  ['empty/one-line', { old: '', new: 'hello\n' }],
  ['one-line/empty', { old: 'hello\n', new: '' }],
  ['identical', { old: 'a\nb\nc\n', new: 'a\nb\nc\n' }],
  ['identical-bare', { old: 'a\nb', new: 'a\nb' }],
  ['bare-vs-newline', { old: 'a\nb', new: 'a\nb\n' }],
  ['newline-vs-bare', { old: 'a\nb\n', new: 'a\nb' }],
  ['single-newline', { old: '\n', new: '' }],
  ['only-insert', { old: 'a\n', new: 'a\nx\ny\nz\n' }],
  ['only-delete', { old: 'a\nx\ny\nz\n', new: 'a\n' }],
  ['swap', { old: 'a\nb\n', new: 'b\na\n' }],
  ['crlf', { old: 'a\r\nb\r\n', new: 'a\r\nc\r\n' }],
  ['crlf-loses-cr', { old: 'a\r\nb\r\n', new: 'a\nb\r\n' }],
  ['cr-only', { old: 'a\rb\n', new: 'a\rb\nc\n' }],
  ['repeated-run-grow', { old: '}\n}\n}\n}\nx\n', new: '}\n}\n}\n}\n}\n}\nx\n' }],
  ['repeated-run-shrink', { old: '}\n}\n}\n}\n}\n}\nx\n', new: '}\n}\n}\nx\n' }],
  ['blank-lines', { old: '\n\n\n', new: '\n\n' }],
  ['move-block', { old: '1\n2\n3\n4\n5\n6\n7\n8\n', new: '5\n6\n7\n8\n1\n2\n3\n4\n' }],
  ['tie-del-vs-ins', { old: 'x\na\n', new: 'a\nx\n' }],
  ['long-same-prefix', { old: 'p\n'.repeat(500) + 'a\n', new: 'p\n'.repeat(500) + 'b\n' }],
  ['all-different', { old: 'a\nb\nc\nd\n', new: 'w\nx\ny\nz\n' }],
  ['unicode', { old: 'héllo\nwörld\n', new: 'héllo\nwörld!\n' }],
  ['empty-line-middle', { old: 'a\n\nb\n', new: 'a\n\n\nb\n' }],
];
for (const [name, input] of edges) {
  let got, want;
  try { got = run(input); } catch (e) { console.log(`edge ${name}: MY ERROR ${e.message}`); fail++; continue; }
  try { want = oracle(input); } catch (e) { console.log(`edge ${name}: ORACLE ERROR ${e.message}`); fail++; continue; }
  if (got === want) console.log(`edge ${name}: OK`);
  else {
    fail++;
    console.log(`edge ${name}: MISMATCH\ngot:  ${JSON.stringify(got)}\nwant: ${JSON.stringify(want)}`);
  }
}

console.log(`\npractice total ${times.reduce((a, b) => a + b, 0).toFixed(1)}ms, fails=${fail}`);
process.exit(fail === 0 ? 0 : 1);
