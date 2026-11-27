// A faster drop-in for makefun-diff 1.0.0 (see RULES.txt in the kit).
//
// The reference keeps, for every (depth, diagonal) pair it visits, a whole
// linked list of edit components. This file keeps the same search -- the
// same diagonals, the same furthest-x rule, the same deletion-wins-ties
// choice, the same no-pruning bounds -- but remembers only one integer per
// pair (the x reached after the snake) in a flat Int32Array, and rebuilds
// the one winning path afterwards by walking those layers backwards.
//
// Two things keep the hot loop cheap. Lines are reduced to small integer
// ids once, in a single shared Map keyed on the split piece itself, so
// every comparison inside the search is one integer compare; and the
// layer reads and writes walk forward with running indexes instead of
// recomputing an offset per diagonal. No line string is ever rebuilt:
// a line that ends its text without a newline keeps a negative id, so it
// can never match a newline-terminated line with the same text, and the
// patch writer adds the "\n" (or "\n%\n") back when it prints a line.
//
// The flat store: layer d starts at index d*d and holds 2d+1 entries, one
// x per diagonal k in [-d, d], or -1 when that diagonal has no path.
// Layer 0 holds the snake from (0, 0). The buffer is kept between calls
// as scratch (it never carries answers across cases) so the four cases of
// a set pay the allocation once.

const KEEP = 0;
const DEL = 1;
const INS = 2;

/** Scratch store for the search layers, reused across run() calls. */
let scratch = null;

/** A buffer holding at least `need` entries, grown by doubling. */
function grown(buf, need) {
  let size = buf.length;
  while (size < need) size *= 2;
  const next = new Int32Array(size);
  next.set(buf);
  return next;
}

/**
 * Turn a text's split pieces into line ids. Pieces before the last all
 * end in "\n" and share one id space (non-negative); a last piece that is
 * not empty is a line with no newline and takes a negative id from a
 * second map, so "foo" can never equal "foo\n". Returns the line count.
 */
function encodeLines(parts, ids, bareIds, out) {
  const last = parts.length - 1;
  let n = 0;
  for (let i = 0; i < last; i++) {
    const s = parts[i];
    let id = ids.get(s);
    if (id === undefined) {
      id = ids.size;
      ids.set(s, id);
    }
    out[n++] = id;
  }
  if (parts[last] !== '') {
    const s = parts[last];
    let id = bareIds.get(s);
    if (id === undefined) {
      id = -(bareIds.size + 1);
      bareIds.set(s, id);
    }
    out[n++] = id;
  }
  return n;
}

/**
 * The greedy search on the middle slices A (old) and B (new), as integer
 * line ids. Returns { D, K, flat }: D the edit distance, K the winning
 * diagonal, flat the stored layers.
 */
function searchMiddle(A, B) {
  const N = A.length;
  const M = B.length;
  let flat = scratch !== null ? scratch : new Int32Array(1 << 22);
  if (flat.length < 1) flat = new Int32Array(1 << 22);

  let x = 0;
  let y = 0;
  while (x < N && y < M && A[x] === B[y]) {
    x++;
    y++;
  }
  flat[0] = x;
  if (x === N && y === M) {
    scratch = flat;
    return { D: 0, K: 0, flat };
  }

  const nm = N - M;
  for (let d = 1; ; d++) {
    const base = d * d;
    if (base + 2 * d + 1 > flat.length) flat = grown(flat, base + 2 * d + 1);
    const prevBase = (d - 1) * (d - 1);
    // rp walks V_{d-1} from diagonal k+1, wp walks V_d from diagonal k.
    // carry holds V_{d-1}[k-1] for the current k: it was read as the
    // insertion pick of diagonal k-2, so each layer entry is read once.
    // The edge diagonals are done outside the loop: k = -d can only insert,
    // k = d can only delete, so the loop body needs no edge tests.
    let rp = prevBase;
    let wp = base;
    let carry = -1;
    {
      // k = -d: insertion only, from V_{d-1}[-d+1].
      const ins = flat[rp];
      carry = ins;
      if (ins >= 0 && ins + d - 1 < M) {
        x = ins;
        y = x + d;
        while (x < N && y < M && A[x] === B[y]) {
          x++;
          y++;
        }
        flat[wp] = x;
      } else {
        flat[wp] = -1;
      }
      rp += 2;
      wp += 2;
    }
    for (let k = -d + 2; k <= d - 2; k += 2, rp += 2, wp += 2) {
      const byDel = carry >= 0 && carry < N ? carry + 1 : -2;
      const ins = flat[rp];
      const byIns = ins >= 0 && ins - k - 1 < M ? ins : -2;
      carry = ins;
      if (byDel === -2 && byIns === -2) {
        flat[wp] = -1;
        continue;
      }
      x = byDel >= byIns ? byDel : byIns;
      y = x - k;
      while (x < N && y < M && A[x] === B[y]) {
        x++;
        y++;
      }
      flat[wp] = x;
    }
    {
      // k = d: deletion only, from V_{d-1}[d-1] (held in carry).
      if (carry >= 0 && carry < N) {
        x = carry + 1;
        y = x - d;
        while (x < N && y < M && A[x] === B[y]) {
          x++;
          y++;
        }
        flat[wp] = x;
      } else {
        flat[wp] = -1;
      }
    }
    // Only diagonal nm can have reached both ends; checking once per
    // depth is the same test, since no other diagonal can be (N, M).
    // The range/parity guard matters: outside it the slot is not this
    // layer's and may hold a stale value from an earlier case.
    if (nm >= -d && nm <= d && ((d - nm) & 1) === 0 && flat[base + nm + d] === N) {
      scratch = flat;
      return { D: d, K: nm, flat };
    }
  }
}

/**
 * Rebuild the winning edit script from the stored layers, as runs of
 * [kind, count] in order. Walking backwards, the predecessor of (d, k) is
 * decided from the layer d-1 values with the same rule as the forward
 * search, so the rebuilt path is the one the search actually took -- the
 * values, not a walk back over equal lines, decide each step.
 */
function rebuildRuns(A, B, D, K, flat) {
  const N = A.length;
  const M = B.length;
  const rev = [];
  let x = N;
  let y = M;
  let k = K;
  for (let d = D; d >= 1; d--) {
    const prevBase = (d - 1) * (d - 1);
    let byDel = -2;
    let byIns = -2;
    if (k > -d) {
      const xd = flat[prevBase + k + d - 2];
      if (xd >= 0 && xd < N) byDel = xd + 1;
    }
    if (k < d) {
      const xi = flat[prevBase + k + d];
      if (xi >= 0 && xi - k - 1 < M) byIns = xi;
    }
    const isDel = byDel >= byIns;
    const pk = isDel ? k - 1 : k + 1;
    const xp = flat[prevBase + pk + (d - 1)];
    if (xp < 0) throw new Error('diff-speed: lost path while rebuilding');
    const yp = xp - pk;
    const keep = x - (isDel ? xp + 1 : xp);
    if (keep > 0) rev.push([KEEP, keep]);
    rev.push([isDel ? DEL : INS, 1]);
    x = xp;
    y = yp;
    k = pk;
  }
  if (x > 0) rev.push([KEEP, x]);
  rev.reverse();
  const runs = [];
  for (const [kind, count] of rev) {
    const last = runs[runs.length - 1];
    if (last !== undefined && last[0] === kind) last[1] += count;
    else runs.push([kind, count]);
  }
  return runs;
}

/**
 * One patch line, as pieces, so the join concatenates everything once.
 * `bareAt` is the index of the text's bare last line (parts.length - 1):
 * lines before it end in "\n", the line at it does not and is followed
 * by a "%" line of its own.
 */
function emit(out, op, parts, at, bareAt) {
  if (at < bareAt) {
    out.push(op, parts[at], '\n');
  } else {
    out.push(op, parts[at], '\n%\n');
  }
}

/** makefun-diff 1.0.0's answer for one case's input { old, new }. */
export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('diff-speed: the input is { old, new }, two strings');
  }
  const aParts = input.old.split('\n');
  const bParts = input.new.split('\n');

  // One shared id per distinct line, so equality is an integer compare.
  const ids = new Map();
  const bareIds = new Map();
  const aCount = aParts.length - 1 + (aParts[aParts.length - 1] !== '' ? 1 : 0);
  const bCount = bParts.length - 1 + (bParts[bParts.length - 1] !== '' ? 1 : 0);
  const aIds = new Int32Array(aCount);
  const bIds = new Int32Array(bCount);
  const n = encodeLines(aParts, ids, bareIds, aIds);
  const m = encodeLines(bParts, ids, bareIds, bIds);

  // The common prefix, then the common suffix of what is left.
  let prefix = 0;
  while (prefix < n && prefix < m && aIds[prefix] === bIds[prefix]) prefix++;
  let suffix = 0;
  while (suffix < n - prefix && suffix < m - prefix && aIds[n - 1 - suffix] === bIds[m - 1 - suffix]) suffix++;

  const A = aIds.subarray(prefix, n - suffix);
  const B = bIds.subarray(prefix, m - suffix);
  const { D, K, flat } = searchMiddle(A, B);
  const mid = rebuildRuns(A, B, D, K, flat);

  const runs = [];
  if (prefix > 0) runs.push([KEEP, prefix]);
  for (const r of mid) runs.push(r);
  if (suffix > 0) runs.push([KEEP, suffix]);

  // The change runs: each a stretch of deletions and insertions between two
  // kept lines, at old line o and new line p.
  const changes = [];
  let o = 0;
  let p = 0;
  let deleted = 0;
  let inserted = 0;
  for (const [kind, count] of runs) {
    if (kind === KEEP) {
      o += count;
      p += count;
      continue;
    }
    let c = changes[changes.length - 1];
    if (c === undefined || c.o + c.dels !== o || c.p + c.ins !== p) {
      c = { o, p, dels: 0, ins: 0 };
      changes.push(c);
    }
    if (kind === DEL) {
      c.dels += count;
      o += count;
      deleted += count;
    } else {
      c.ins += count;
      p += count;
      inserted += count;
    }
  }

  // The hunks: change runs at most 6 kept lines apart share one.
  const hunks = [];
  for (const c of changes) {
    const h = hunks[hunks.length - 1];
    const prev = h !== undefined ? h[h.length - 1] : undefined;
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 6) h.push(c);
    else hunks.push([c]);
  }

  const aBareAt = aParts.length - 1;
  const bBareAt = bParts.length - 1;
  const out = [`makefun-diff/1 old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  for (const h of hunks) {
    const first = h[0];
    const last = h[h.length - 1];
    const oldStart = Math.max(0, first.o - 3);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(3, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (const c of h) {
      for (; at < c.o; at++) emit(out, '=', aParts, at, aBareAt);
      for (let i = 0; i < c.dels; i++) emit(out, '-', aParts, c.o + i, aBareAt);
      for (let i = 0; i < c.ins; i++) emit(out, '+', bParts, c.p + i, bBareAt);
      at = c.o + c.dels;
    }
    for (; at < oldEnd; at++) emit(out, '=', aParts, at, aBareAt);
  }
  return out.join('');
}
