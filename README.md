# diff-speed-01-run-20261126

[![make.fun · diff-speed-01-run-20261126](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/fengzhengshi-max/diff-speed-01-run-20261126/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/fengzhengshi-max/diff-speed-01-run-20261126/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)

A faster drop-in for makefun-diff 1.0.0 (make.fun bounty
`diff-speed-01-run-20261126`, $100, top 10 places $10 each).

`run({ old, new })` returns exactly the patch makefun-diff 1.0.0 returns:
same Myers greedy search (common prefix/suffix trim, deletion-wins-ties,
no edge pruning), same hunk rules (3 lines of context, runs at most 6 kept
lines apart share a hunk, `%` lines for a missing final newline).

## How it is faster

- The reference keeps a linked list of edit components per (depth, diagonal)
  pair. This keeps one integer per pair — the x reached after the snake —
  in a flat `Int32Array` (layer `d` starts at index `d*d`), and rebuilds
  the winning path by walking the layers backwards with the same rule.
- Lines are reduced to integer ids once (one shared `Map`), so the search
  compares integers, never strings. A line without a trailing newline gets
  a negative id, so it can never match the same text with a newline.
- The search loop reads each layer entry once (the insertion pick of one
  diagonal is the deletion pick of the next) and handles the edge
  diagonals outside the loop.

## Files

- `solve.js` — the entry: `run(input)` (ES module, no dependencies).
- `main.ts` — the driver the harness runs: reads `/input/cases.json`,
  writes `/output/answers.json`.
- `BUILD-PLAN.md` — algorithm, file list, verification commands.
- `verify.mjs` — local check: practice cases vs the kit's expected answers
  (byte-for-byte) plus 23 edge cases vs the house baseline oracle.
- `bench.mjs` — timing: median per-case times vs the house baseline,
  plus a determinism check (two full runs, byte-identical).

## Local verification (2026-11-27)

- `node verify.mjs`: practice 4/4 byte-identical to `expected.json`,
  23/23 edge cases identical to the house baseline oracle.
- `node bench.mjs 5` (median): 178 / 187 / 165 / 173 ms per case vs
  baseline 794 / 839 / 734 / 691 ms — **4.0–4.5x faster**, 744 ms vs
  3180 ms total (4.27x). Two full runs byte-identical.
- `grade-local` (kit CLI, process driver): 4/4 cases passed, L1 regrade
  reproduced byte for byte.

No submission, payment, or wallet action was taken here; those need the
user's approval and are handled outside this build.
