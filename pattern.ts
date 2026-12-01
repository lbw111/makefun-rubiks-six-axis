import { Cube } from './cube.mjs';
import { COORD, T } from './twophase.mjs';
import { symmetries, orbit, inverseSym } from './tables.ts';

const N = 2187;
const cornerClass = new Uint32Array(40320);
const cornerSym = new Uint16Array(40320);
const map = new Uint16Array(N * 16);
export const cornerMove = new Uint16Array(40320 * 18);
export const edgeMask = new Uint8Array(495 * 2048);
const edgeDistances = new Uint8Array(11880 * 16);
const reducingTurns = new Uint32Array(11880 * 16);
let cornerDistances: Uint8Array;

export function patterns() {
  if (cornerDistances) return;
  for (let cp = 0; cp < 40320; cp++) for (let m = 0; m < 18; m++) {
    cornerMove[cp * 18 + m] = T.URFtoDLF[(cp >> 1) * 18 + m] * 2 + ((cp & 1) ^ +(m % 3 !== 1));
  }
  const cMaps = symmetries(40320, (x, m) => cornerMove[x * 18 + m]);
  const tMaps = symmetries(N, (x, m) => T.twist[x * 18 + m]);
  const aliases = new Uint32Array(16);
  for (let t = 0; t < N; t++) {
    orbit(t, tMaps, aliases);
    for (let s = 0; s < 16; s++) map[s * N + t] = aliases[s];
  }
  const reps = [], stabilizers = [];
  cornerClass.fill(0xffffffff);
  for (let cp = 0; cp < 40320; cp++) {
    if (cornerClass[cp] !== 0xffffffff) continue;
    orbit(cp, cMaps, aliases);
    let fixed = 0;
    for (let s = 0; s < 16; s++) {
      cornerClass[aliases[s]] = reps.length * N;
      cornerSym[aliases[s]] = inverseSym[s] * N;
      if (aliases[s] === cp) fixed |= 1 << s;
    }
    reps.push(cp);
    stabilizers.push(fixed);
  }
  cornerDistances = new Uint8Array(reps.length * N);
  cornerDistances.fill(255);
  cornerDistances[0] = 0;
  const queue = new Uint32Array(cornerDistances.length);
  queue[0] = 0;
  let count = 1;
  for (let front = 0; front < count; front++) {
    const key = queue[front], cl = (key / N) | 0, cp = reps[cl], twist = key - cl * N;
    const depth = cornerDistances[key] + 1;
    for (let m = 0; m < 18; m++) {
      const dest = cornerMove[cp * 18 + m];
      const base = cornerClass[dest];
      const orientation = map[cornerSym[dest] + T.twist[twist * 18 + m]];
      const address = base + orientation;
      if (cornerDistances[address] !== 255) continue;
      queue[count++] = address;
      for (let bits = stabilizers[base / N]; bits; bits &= bits - 1) {
        const s = 31 - Math.clz32(bits & -bits);
        cornerDistances[base + map[s * N + orientation]] = depth;
      }
    }
  }
  const c = new Cube();
  const flipCode = new Uint16Array(495 * 16);
  for (let slice = 0; slice < 495; slice++) {
    COORD.FRtoBR.set(c, slice * 24);
    const pos = c.ep.map((v,i) => v >= 8 ? i : -1).filter(i => i >= 0);
    for (let f = 0; f < 2048; f++) {
      COORD.flip.set(c, f);
      let mask = 0;
      for (const i of pos) mask = (mask << 1) + c.eo[i];
      edgeMask[slice * 2048 + f] = mask;
      flipCode[slice * 16 + mask] = f;
    }
  }
  edgeDistances.fill(255);
  edgeDistances[0] = 0;
  count = 1;
  queue[0] = 0;
  for (let front = 0; front < count; front++) {
    const key = queue[front], fr = key >> 4;
    const f = flipCode[((fr / 24) | 0) * 16 + (key & 15)];
    const depth = edgeDistances[key] + 1;
    for (let m = 0; m < 18; m++) {
      const dest = T.FRtoBR[fr * 18 + m], nf = T.flip[f * 18 + m];
      const addr = dest * 16 + edgeMask[((dest / 24) | 0) * 2048 + nf];
      if (edgeDistances[addr] + 1 === edgeDistances[key]) reducingTurns[key] |= 1 << m;
      if (edgeDistances[addr] !== 255) continue;
      edgeDistances[addr] = depth;
      queue[count++] = addr;
    }
  }
}

export function cornerDistance(cp: number, t: number) {
  return cornerDistances[cornerClass[cp] + map[cornerSym[cp] + t]];
}

export function edgeDistance(fr: number, f: number, slice: number) {
  return edgeDistances[fr * 16 + edgeMask[slice * 2048 + f]];
}

export function edgeTurns(fr: number, f: number, slice: number) {
  return reducingTurns[fr * 16 + edgeMask[slice * 2048 + f]];
}
