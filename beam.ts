import { Cube } from './cube.mjs';
import { COORD, T, initTables, NEXT1, cornerParity } from './twophase.mjs';
import { makeViews } from './views.ts';
import { buildJoint, jointDistance } from './tables.ts';
import { patterns, cornerMove, cornerDistance, edgeDistance, edgeTurns } from './pattern.ts';
import { frame, priority } from './ranking.ts';

let initialized = false;
const sliceMove = new Uint16Array(495 * 18);
function prepare() {
  if (initialized) return;
  initTables();
  for (let s = 0; s < 495; s++) for(let m = 0; m < 18; m++) {
    sliceMove[s * 18 + m] = (T.FRtoBR[s * 432 + m] / 24) | 0;
  }
  buildJoint(sliceMove);
  patterns();
  initialized = true;
}

const stride = 10;
const maxScore = 4096;
function beam(cube: Cube, bound: number, width: number): number[] | null {
  prepare();
  const views = makeViews(cube).filter((_, i) => i % 2 === 0);
  const moves = views.map(({restore}) => {
    const map = new Uint8Array(18);
    for (let m = 0; m < 18; m++) map[restore([m])[0]] = m;
    return map;
  });
  frame(moves);
  const cur = new Uint16Array(width * stride);
  for (let i = 0; i < 3; i++) {
    const c = views[i].cube;
    cur[i * 3] = COORD.twist.get(c);
    cur[i * 3 + 1] = COORD.flip.get(c);
    cur[i * 3 + 2] = COORD.FRtoBR.get(c);
  }
  cur[9] = COORD.URFtoDLF.get(cube) * 2 + cornerParity(cube);
  const buffer = new Uint16Array(width * 18 * stride);
  const parent = Array.from({length: bound + 1}, () => new Uint32Array(width));
  const pending = new Uint32Array(width * 18), order = new Int32Array(width * 18);
  const first = new Int32Array(maxScore), tail = new Int32Array(maxScore);
  const tmp = new Uint16Array(stride);
  const last = new Uint8Array(width);
  let currentSize = 1;
  last[0] = 6;
  for (let depth = 1; depth <= bound; depth++) {
    const left = bound - depth;
    first.fill(-1);
    let count = 0;
    for (let i = 0; i < currentSize; i++) {
      const p = stride * i;
      for (const m of NEXT1[last[i]]) {
        const cp = cornerMove[cur[p+9] * 18 + m];
        const t0 = T.twist[cur[p] * 18 + m];
        const cd = cornerDistance(cp, t0);
        if (cd > left) continue;
        let max = cd, smaller = 99;
        let edges = 0, joints = 0, m0 = 0, m1 = 0, m2 = 0;
        for (let a = 0; a < 3; a++) {
          const q = a * 3, move = moves[a][m];
          const t = T.twist[cur[p+q] * 18 + move], f = T.flip[cur[p+q+1] * 18 + move];
          const fr = T.FRtoBR[cur[p+q+2] * 18 + move], s = (fr / 24) | 0;
          tmp[q] = t; tmp[q+1] = f; tmp[q+2] = fr;
          const ed = edgeDistance(fr, f, s);
          const em = edgeTurns(fr, f, s);
          if (a === 0) m0 = em; else if (a === 1) m1 = em; else m2 = em;
          if (ed > left) {max = 100; break;}
          const h = jointDistance(t, f, s);
          if (h > left) {max = 100; break;}
          edges = edges * 16 + ed; joints = joints * 16 + h;
          max = Math.max(max, ed, h); smaller = Math.min(smaller, h);
        }
        if (max > left || (smaller === left && left !== 0)) continue;
        if (max === 0) {
          const answer = [m];
          let pos = i;
          for (let j = depth-1; j >= 1; j--) {
            const item = parent[j][pos];
            answer.push(item % 18); pos = (item / 18) | 0;
          }
          answer.reverse();
          if (!cube.clone().apply(answer).isSolved()) throw Error('beam coordinates inconsistent');
          return answer;
        }
        const score = priority(cd, edges, joints, m0, m1, m2);
        pending[count] = i*18+m;
        tmp[9] = cp;
        buffer.set(tmp, count * stride);
        if (first[score] < 0) first[score] = count;
        else order[tail[score]] = count;
        tail[score] = count;
        order[count++] = -1;
      }
    }
    currentSize = 0;
    const seen = new Set<number>();
    for (let score = 0; score < maxScore && currentSize < width; score++) {
      for (let j=first[score]; j !== -1 && currentSize < width; j=order[j]) {
        const p=j*stride;
        const permHash = (Math.imul(buffer[p+2], 0x07654321) ^ Math.imul(buffer[p+5], 0x7feb352d) ^ Math.imul(buffer[p+8], 0x846ca68b)) >>> 0;
        const key = permHash * 0x100000 + ((buffer[p+9]*2187 + buffer[p]) & 0xfffff);
        if (seen.has(key)) continue;
        seen.add(key);
        cur.set(buffer.subarray(p,p+stride), currentSize*stride);
        const word = pending[j];
        parent[depth][currentSize] = word;
        last[currentSize++] = ((word % 18) / 3) | 0;
      }
    }
    if (currentSize === 0) return null;
  }
  return null;
}

export function improveLongSolution(cube: Cube, original: number[]) {
  if (original.length < 17) return original;
  let best = original;
  for (const view of makeViews(cube).slice(0,2)) {
    const path = beam(view.cube, best.length - 1, 4096);
    if (path) best = view.restore(path);
  }
  return best;
}
