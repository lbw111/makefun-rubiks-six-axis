import { COORD, T, NEXT1, NEXT2, IN_MOVES2, cornerParity } from './twophase.mjs';
import { Cube } from './cube.mjs';
import {buildJoint, jointDistance, sliceMoves} from './tables.ts';
import {makeViews, reduceTurns} from './views.ts';

type View = { cube: Cube, restore: (moves: number[]) => number[] };
let ready = false;
const legal = NEXT1.map((moves: Int8Array) => moves.reduce((mask,m) => mask | (1 << m), 0));
let twistMasks: Uint32Array, flipMasks: Uint32Array;
// A single turn changes a pruning distance by -1, 0 or +1. The three
// 18-bit masks encode those thresholds without visiting each neighbor.
function moveMasks(size: number, move: Int32Array, distances: Uint8Array) {
  const masks = new Uint32Array(size * 495 * 3);
  for (let v = 0; v < size; v++) {
    for (let s = 0; s < 495; s++) {
      const k = v * 495 + s, d = distances[k];
      let descent = 0, level = 0;
      for (let m = 0; m < 18; m++) {
        const next = distances[move[v*18+m]*495+sliceMoves[s*18+m]];
        if (next < d) descent |= 1 << m;
        if (next <= d) level |= 1 << m;
      }
      masks[k*3] = d;
      masks[k*3+1] = descent;
      masks[k*3+2] = level;
    }
  }
  return masks;
}

function prepare() {
  if (ready) return;
  buildJoint();
  twistMasks = moveMasks(2187, T.twist, T.sliceTwist);
  flipMasks = moveMasks(2048, T.flip, T.sliceFlip);
  ready = true;
}

function searchView(view: View, maxLength: number, expansions: number, fallback = false, tail?: number[]): number[] | null {
  const {cube} = view;
  const root = {
    twist: COORD.twist.get(cube), flip: COORD.flip.get(cube),
    corners: COORD.URFtoDLF.get(cube), slice: COORD.FRtoBR.get(cube),
    firstEdges: COORD.URtoUL.get(cube), nextEdges: COORD.UBtoDF.get(cube),
    parity: cornerParity(cube)
  };
  const path = new Uint8Array(32);
  let best: number[] | null = null;
  let bound = maxLength + 1;
  let remaining = expansions;
  const suffixAllowance = tail ? 2 : 0;
  const phaseTwoLimit = tail ? 6 : 18;
  const phaseOneLimit = fallback ? 12 : tail ? 14 : Infinity;

  // A transition either preserves permutation parity (half turn) or toggles it.
  const toggle = [1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1];
  function phaseTwo(depth: number, left: number, corners: number, edges: number, slice: number, parity: number, last: number): boolean {
    if (left === 0) return true; // Both distances were checked by our caller.
    if (--remaining < 0) return false;
    const next = NEXT2[last];
    const cornerBase = corners * 18, edgeBase = edges * 18, sliceBase = slice * 18;
    for (let i = 0; i < next.length; i++) {
      const m = next[i];
      const s = T.FRtoBR[sliceBase + m], p = parity ^ toggle[m];
      const suffix = s * 2 + p;
      const c = T.URFtoDLF[cornerBase + m];
      if (T.sliceURFtoDLFParity[c * 48 + suffix] >= left) continue;
      const e = T.URtoDF[edgeBase + m];
      if (T.sliceURtoDFParity[e * 48 + suffix] >= left) continue;
      path[depth] = m;
      if (phaseTwo(depth + 1, left - 1, c, e, s, p, (m / 3) | 0)) return true;
      if (remaining <= 0) break;
    }
    return false;
  }

  function enterSubgroup(depth: number, last: number) {
    let {corners, firstEdges, nextEdges, slice, parity} = root;
    for (let i = 0; i < depth; i++) {
      const m = path[i];
      corners = T.URFtoDLF[corners * 18 + m];
      slice = T.FRtoBR[slice * 18 + m];
      parity ^= toggle[m];
      firstEdges = T.URtoUL[firstEdges * 18 + m];
      nextEdges = T.UBtoDF[nextEdges * 18 + m];
    }
    const edges = T.merge[firstEdges * 336 + nextEdges];
    const suffix = slice * 2 + parity;
    const min = Math.max(T.sliceURFtoDLFParity[corners * 48 + suffix], T.sliceURtoDFParity[edges * 48 + suffix]);
    for (let length = min; length <= phaseTwoLimit && depth + length < bound && remaining > 0; length++) {
      if (phaseTwo(depth, length, corners, edges, slice, parity, fallback || tail ? 6 : last)) {
        if (tail) {
          const joined = reduceTurns([...path.subarray(0, depth + length), ...tail]);
          if (joined.length < bound + tail.length - suffixAllowance) {
            best = joined;
            bound = joined.length + suffixAllowance - tail.length;
          }
          return;
        }
        bound = depth + length;
        best = Array.from(path.subarray(0, bound));
        if (fallback) remaining = 0;
        return;
      }
    }
  }

  function phaseOne(depth: number, left: number, twist: number, flip: number, slice: number, last: number) {
    if (left === 0) {
      if (depth === 0 || !IN_MOVES2[path[depth - 1]]) enterSubgroup(depth, last);
      return;
    }
    // Every prefix ending in the subgroup with at most four moves left
    // would have to leave and return, or finish with a phase-two move.
    // The former needs at least five moves to reach a new boundary.
    if (left < 5 && twist === 0 && flip === 0 && slice === 0) return;
    if (--remaining < 0) return;
    // The child must have distance < left. All nodes except some roots
    // already have distance <= left by construction.
    const kt = (twist * 495 + slice) * 3, kf = (flip * 495 + slice) * 3;
    const dt = left - twistMasks[kt], df = left - flipMasks[kf];
    let permitted = legal[last];
    if (dt <= 1) permitted &= dt < 0 ? 0 : twistMasks[kt+dt+1];
    if (df <= 1) permitted &= df < 0 ? 0 : flipMasks[kf+df+1];
    const twistBase = twist * 18, flipBase = flip * 18, sliceBase = slice * 18;
    while (permitted) {
      const m = 31 - Math.clz32(permitted & -permitted);
      permitted &= permitted-1;
      const t = T.twist[twistBase + m], s = sliceMoves[sliceBase + m];
      const f = T.flip[flipBase + m];
      if (left <= 9) {
        const d = jointDistance(t, f, s);
        if (d > left) { permitted &= ~(7 << (m - m % 3)); continue; }
        if (d === left) continue;
      }
      path[depth] = m;
      phaseOne(depth + 1, left - 1, t, f, s, (m / 3) | 0);
      if (remaining <= 0) break;
    }
  }

  const slice = Math.floor(root.slice / 24);
  const firstDepth = jointDistance(root.twist, root.flip, slice);
  for (let length = firstDepth; length + suffixAllowance < bound && length <= phaseOneLimit && remaining > 0; length++) {
    phaseOne(0, length, root.twist, root.flip, slice, 6);
  }
  return best === null ? null : view.restore(best);
}

const eligibleTails: number[][] = [];
for (const a of [3,5,6,8,12,14,15,17]) {
  for (const b of NEXT1[Math.floor(a / 3)]) {
    eligibleTails.push([a, b]);
    for (const c of NEXT1[Math.floor(b / 3)]) eligibleTails.push([a, b, c]);
  }
}

export function improveShortSubgroup(cube: Cube, prior: number[]) {
  if (prior.length < 16) return prior;
  prepare();
  let best = prior;
  const views = makeViews(cube);
  for (let i = 1; i < views.length; i += 2) {
    const view = views[i];
    for (const tail of eligibleTails) {
      const state = new Cube().apply(tail).cornerMultiply(view.cube).edgeMultiply(view.cube);
      // Allow two extra turns before joining; opposite faces commute, and
      // adjacent powers of a face may cancel on either side of the boundary.
      const maxLength = best.length + 1 - tail.length;
      const answer = searchView({cube: state, restore: view.restore}, maxLength,
        tail.length === 2 ? 2400 : 380, false, tail);
      if (answer) best = answer;
    }
  }
  return best;
}

// Enumerate terminal turns with a shallow beam. Each beam node extends on the
// right, so its word is exactly the suffix appended to a solution of prefix*q.
function exploreSuffixes(view: View, incumbent: number[]) {
  let best = incumbent;
  const start = new Cube();
  let beam = [{word: [] as number[], prefix: start, cube: view.cube, merit: 0}];
  const quotas = [0,8,75,90,65,40,24,16];
  const probes = [0,0,0,1200,1200,800,600,400];
  for (let length = 1; length < quotas.length; length++) {
    const candidates = [];
    for (const node of beam) {
      const last = length > 1 ? Math.floor(node.word[length - 2] / 3) : 6;
      const next = length === 1 ? [3,5,6,8,12,14,15,17] : NEXT1[last];
      for (const m of next) {
        const prefix = node.prefix.clone().turn(m);
        const cube = prefix.clone().cornerMultiply(view.cube).edgeMultiply(view.cube);
        const t = COORD.twist.get(cube), f = COORD.flip.get(cube), s = Math.floor(COORD.FRtoBR.get(cube) / 24);
        let merit = jointDistance(t, f, s) * 160;
        for (let m = 0; m < 18; m++) {
          const d = jointDistance(T.twist[t * 18 + m], T.flip[f * 18 + m], sliceMoves[s * 18 + m]);
          merit -= Math.max(0, 9 - d) * 2;
        }
        for (let i = 0; i < 8; i++) if (cube.cp[i] === i && cube.co[i] === 0) merit -= 6;
        for (let i = 0; i < 12; i++) if (cube.ep[i] === i && cube.eo[i] === 0) merit -= 3;
        candidates.push({word: [...node.word,m], prefix, cube, merit});
      }
    }
    candidates.sort((a,b) => a.merit - b.merit);
    beam = candidates.slice(0, quotas[length]);
    if (!probes[length]) continue;
    for (const {word, cube} of beam) {
      if (best.length <= 14) return best;
      const restore = (moves: number[]) => view.restore([...moves, ...word]);
      const answer = searchView({cube, restore}, best.length - length - 1, probes[length]);
      if (answer !== null) best = answer;
    }
  }
  return best;
}

function improveWindows(incumbent: number[]) {
  let best = incumbent;
  for (const outside of [4,6,2,8,5]) {
    for (let left = 0; left <= outside; left++) {
      const end = best.length - outside + left;
      const window = best.slice(left,end);
      if (window.length <= 7) continue;
      const cube = new Cube().apply(window.slice().reverse().map(m => m + 2 - 2 * (m % 3)));
      for (const view of makeViews(cube)) {
        const improvement = searchView(view, window.length - 1, 1400);
        if (improvement !== null) {
          best = [...best.slice(0,left), ...improvement, ...best.slice(end)];
          break;
        }
      }
      if (best.length <= 14) return best;
    }
  }
  return best;
}

export function solveViews(views: View[]): number[] {
  prepare();
  let best: number[] | null = null;
  for (const view of views) {
    const answer = searchView(view, best === null ? 22 : best.length - 1, 400_000);
    if (answer !== null) best = answer;
    if (best !== null && best.length <= 14) break;
  }
  // Left multiplication moves the phase-two boundary to a different coset.
  // All four side faces and both quarter turns represent distinct choices;
  // the other ten turns already belong to the phase-two subgroup.
  for (const view of views) {
    for (const m of [3, 5, 6, 8, 12, 14, 15, 17]) {
      if (best !== null && best.length <= 14) return best;
      const cube = new Cube().turn(m).cornerMultiply(view.cube).edgeMultiply(view.cube);
      const restore = (path: number[]) => view.restore([...path, m]);
      const answer = searchView({cube, restore}, best === null ? 20 : best.length - 2, 32_000);
      if (answer !== null) best = answer;
    }
  }
  for (const view of views) {
    if (best !== null && best.length <= 14) return best;
    const candidates = [];
    for (const first of [3, 5, 6, 8, 12, 14, 15, 17]) {
      for (const second of NEXT1[Math.floor(first / 3)]) {
        const cube = new Cube().turn(first).turn(second).cornerMultiply(view.cube).edgeMultiply(view.cube);
        const twist = COORD.twist.get(cube), flip = COORD.flip.get(cube), slice = Math.floor(COORD.FRtoBR.get(cube) / 24);
        let quality = jointDistance(twist, flip, slice) * 1024;
        for (let m = 0; m < 18; m++) {
          const near = jointDistance(T.twist[twist * 18 + m], T.flip[flip * 18 + m], sliceMoves[slice * 18 + m]);
          quality -= Math.max(0, 9 - near);
        }
        candidates.push({first, second, quality, cube});
      }
    }
    candidates.sort((a, b) => a.quality - b.quality);
    for (const {first, second, cube} of candidates.slice(0,20)) {
      const restore = (path: number[]) => view.restore([...path, first, second]);
      const answer = searchView({cube, restore}, best === null ? 19 : best.length - 3, 8000);
      if (answer !== null) best = answer;
    }
  }
  if (best !== null) {
    for (const view of views) {
      if (best.length > 14) best = exploreSuffixes(view, best);
    }
    return improveWindows(best);
  }
  const fallback = searchView(views[0], 30, Infinity, true);
  if (fallback === null) throw Error('No decomposition into a 12-move prefix and 18-move subgroup suffix');
  return fallback;
}
