import { COORD, T, NEXT1, NEXT2, IN_MOVES2, cornerParity, initTables } from './twophase.mjs';
import { Cube } from './cube.mjs';
import {buildJoint, jointDistance} from './tables.ts';

type View = { cube: Cube, restore: (moves: number[]) => number[] };
const sliceMoves = new Uint16Array(495 * 18);
let ready = false;

function prepare() {
  if (ready) return;
  initTables();
  for (let slice = 0; slice < 495; slice++) {
    for (let move = 0; move < 18; move++) {
      sliceMoves[slice * 18 + move] = Math.floor(T.FRtoBR[slice * 24 * 18 + move] / 24);
    }
  }
  buildJoint(sliceMoves);
  ready = true;
}

function searchView(view: View, maxLength: number, expansions: number, fallback = false): number[] | null {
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
    for (let length = min; length <= 18 && depth + length < bound && remaining > 0; length++) {
      if (phaseTwo(depth, length, corners, edges, slice, parity, fallback ? 6 : last)) {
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
    const next = NEXT1[last];
    const twistBase = twist * 18, flipBase = flip * 18, sliceBase = slice * 18;
    for (let i = 0; i < next.length; i++) {
      const m = next[i];
      const t = T.twist[twistBase + m], s = sliceMoves[sliceBase + m];
      const dt = T.sliceTwist[t * 495 + s];
      // Any two powers of one face are a single move apart. When the
      // first exceeds this limit, the whole remaining face can be skipped.
      if (dt > left) { i += 2 - m % 3; continue; }
      if (dt === left) continue;
      const f = T.flip[flipBase + m];
      const df = T.sliceFlip[f * 495 + s];
      if (df > left) { i += 2 - m % 3; continue; }
      if (df === left) continue;
      if (left <= 9) {
        const d = jointDistance(t, f, s);
        if (d > left) { i += 2 - m % 3; continue; }
        if (d === left) continue;
      }
      path[depth] = m;
      phaseOne(depth + 1, left - 1, t, f, s, (m / 3) | 0);
      if (remaining <= 0) break;
    }
  }

  const slice = Math.floor(root.slice / 24);
  const firstDepth = jointDistance(root.twist, root.flip, slice);
  for (let length = firstDepth; length < bound && (!fallback || length <= 12) && remaining > 0; length++) {
    phaseOne(0, length, root.twist, root.flip, slice, 6);
  }
  return best === null ? null : view.restore(best);
}

export function solveViews(views: View[]): number[] {
  prepare();
  let best: number[] | null = null;
  for (const view of views) {
    const answer = searchView(view, best === null ? 22 : best.length - 1, 240_000);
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
  if (best !== null) return best;
  const fallback = searchView(views[0], 30, Infinity, true);
  if (fallback === null) throw Error('No decomposition into a 12-move prefix and 18-move subgroup suffix');
  return fallback;
}
