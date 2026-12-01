// A truncated exact distance to the phase-two subgroup. Its sixteen
// symmetries let us store twist against an orbit of (edge flip, slice).
// All information is generated from legal turns, starting at the identity.
import { T, initTables } from './twophase.mjs';

const N_SLICE = 495;
const N_TWIST = 2187;
const N_FLIP_SLICE = 2048 * N_SLICE;
const MAX_DEPTH = 8;
const classOf = new Uint32Array(N_FLIP_SLICE);
const toCanonical = new Uint8Array(N_FLIP_SLICE);
export const twistMap = new Uint16Array(N_TWIST * 16);
let distances: Uint8Array;

// Three generators: rotate about U, mirror R/L and mirror U/D.
const faceMaps = [[0,2,4,3,5,1], [0,4,2,3,1,5], [3,1,2,0,4,5]];
const moveMaps = faceMaps.map((faces, i) => Array.from({length: 18}, (_, m) =>
  faces[Math.floor(m / 3)] * 3 + (i === 0 ? m % 3 : 2 - m % 3)));

// The conjugate of a path is the path of conjugate moves. One spanning
// tree supplies a word for every coordinate, shared by all three maps.
export function symmetries(size: number, next: (code: number, move: number) => number) {
  const maps = moveMaps.map(() => new Uint32Array(size));
  const seen = new Uint8Array(size);
  const queue = new Uint32Array(size);
  seen[0] = 1;
  let count = 1;
  for (let i = 0; i < count; i++) {
    const value = queue[i];
    for (let m = 0; m < 18; m++) {
      const dest = next(value, m);
      if (seen[dest]) continue;
      seen[dest] = 1;
      queue[count++] = dest;
      for (let g = 0; g < 3; g++) maps[g][dest] = next(maps[g][value], moveMaps[g][m]);
    }
  }
  return maps;
}

// Index = (horizontal mirror, vertical mirror, quarter turns). Invert in
// reverse order when converting a raw coordinate back to its representative.
export function orbit(code: number, maps: Uint32Array[], output: Uint32Array) {
  for (let h = 0; h < 2; h++) {
    for (let v = 0; v < 2; v++) {
      let x = h ? maps[2][code] : code;
      if (v) x = maps[1][x];
      for (let r = 0; r < 4; r++) {
        output[h * 8 + v * 4 + r] = x;
        x = maps[0][x];
      }
    }
  }
}

export const inverseSym = Array.from({length: 16}, (_, s) =>
  (s & 12) + ((s & 4) ? s & 3 : (-s) & 3));

export function classes(classOf: Uint32Array, toCanonical: Uint8Array | Uint16Array, move: (x:number,m:number)=>number, scale: number) {
  const maps = symmetries(classOf.length, move), aliases = new Uint32Array(16);
  if (!twistMap[1]) {
    const orientations = symmetries(N_TWIST, (t, m) => T.twist[t * 18 + m]);
    for (let t = 0; t < N_TWIST; t++) {
      orbit(t, orientations, aliases);
      for (let s = 0; s < 16; s++) twistMap[s * N_TWIST + t] = aliases[s];
    }
  }
  const representatives: number[] = [], stabilizers: number[] = [];
  classOf.fill(0xffffffff);
  for (let raw = 0; raw < classOf.length; raw++) {
    if (classOf[raw] !== 0xffffffff) continue;
    orbit(raw, maps, aliases);
    let fixed = 0;
    for (let s = 0; s < 16; s++) {
      classOf[aliases[s]] = representatives.length * N_TWIST;
      toCanonical[aliases[s]] = inverseSym[s] * scale;
      if (aliases[s] === raw) fixed |= 1 << s;
    }
    representatives.push(raw);
    stabilizers.push(fixed);
  }
  return {representatives, stabilizers};
}

export const sliceMoves = new Uint16Array(495 * 18);
export function buildJoint() {
  if (distances) return;
  initTables();
  for (let s = 0; s < 495; s++) for (let m = 0; m < 18; m++) {
    sliceMoves[s * 18 + m] = Math.floor(T.FRtoBR[s * 432 + m] / 24);
  }
  const flipSliceMove = (x: number, m: number) =>
    T.flip[Math.floor(x / N_SLICE) * 18 + m] * N_SLICE + sliceMoves[(x % N_SLICE) * 18 + m];
  const {representatives, stabilizers} = classes(classOf, toCanonical, flipSliceMove, 1);

  const orbitMove = new Uint32Array(representatives.length * 18);
  const align = new Uint16Array(orbitMove.length);
  for (let i = 0; i < representatives.length; i++) {
    for (let m = 0; m < 18; m++) {
      const dest = flipSliceMove(representatives[i], m);
      orbitMove[i * 18 + m] = classOf[dest];
      align[i * 18 + m] = toCanonical[dest] * N_TWIST;
    }
  }

  distances = new Uint8Array(representatives.length * N_TWIST);
  distances[0] = 1;
  let frontier = new Uint32Array([0]);
  // Mark the last layer without saving it: it will never be expanded.
  for (let depth = 1; depth <= MAX_DEPTH; depth++) {
    let next = new Uint32Array(depth < MAX_DEPTH ? Math.max(32, frontier.length * 8) : 0);
    let count = 0;
    for (const key of frontier) {
      const id = Math.floor(key / N_TWIST);
      const twistBase = (key % N_TWIST) * 18;
      for (let m = 0; m < 18; m++) {
        const slot = id * 18 + m;
        const base = orbitMove[slot];
        const twist = twistMap[align[slot] + T.twist[twistBase + m]];
        if (distances[base + twist]) continue;
        const fixed = stabilizers[base / N_TWIST];
        for (let bits = fixed; bits; bits &= bits - 1) {
          const sym = 31 - Math.clz32(bits & -bits);
          distances[base + twistMap[sym * N_TWIST + twist]] = depth + 1;
        }
        if (depth < MAX_DEPTH) {
          if (count === next.length) {
            const larger = new Uint32Array(next.length * 2);
            larger.set(next);
            next = larger;
          }
          next[count++] = base + twist;
        }
      }
    }
    frontier = next.subarray(0, count);
  }
}

export function jointDistance(twist: number, flip: number, slice: number) {
  const code = flip * N_SLICE + slice;
  const d = distances[classOf[code] + twistMap[toCanonical[code] * N_TWIST + twist]];
  return d ? d - 1 : MAX_DEPTH + 1;
}
