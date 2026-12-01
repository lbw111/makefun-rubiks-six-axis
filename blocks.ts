import { Cube } from './cube.mjs';
import { NEXT1, initTables, COORD, T, cornerParity } from './twophase.mjs';
import { patterns, cornerMove, cornerDistance } from './pattern.ts';
import { inverse } from './views.ts';

// FRONT-LEFT and FRONT-RIGHT upper corners, with the three edges between and
// below them. A whole-cube rotation carries the same pattern to eleven other places.
const cornerNames = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const edgeNames = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];
const faces = 'URFDLB',
  turns = Array.from({ length: 18 }, (_, i) => new Cube().turn(i));
function pieces(
  names: string[],
  used: number[],
  kind: 'cp' | 'ep',
  ori: 'co' | 'eo',
  radix: number,
) {
  const count = names.length,
    k = used.length,
    orientations = radix ** k;
  const indices = new Int16Array(count ** k).fill(-1);
  const locations: number[][] = [];
  function enumerate(pos: number[], key: number) {
    if (pos.length === k) {
      indices[key] = locations.length;
      locations.push(pos);
      return;
    }
    for (let i = 0; i < count; i++) if (!pos.includes(i)) enumerate([...pos, i], key * count + i);
  }
  enumerate([], 0);
  function get(c: Cube) {
    let position = 0,
      orientation = 0;
    for (const p of used) {
      const i = c[kind].indexOf(p);
      position = position * count + i;
      orientation = orientation * radix + c[ori][i];
    }
    return indices[position] * orientations + orientation;
  }
  const size = locations.length * orientations,
    move = new Uint16Array(size * 18);
  for (let i = 0; i < size; i++) {
    for (let m = 0; m < 18; m++) {
      let p = 0,
        o = 0,
        div = orientations;
      for (const at of locations[(i / orientations) | 0]) {
        div /= radix;
        const dst = turns[m][kind].indexOf(at);
        p = p * count + dst;
        o = o * radix + (((((i / div) | 0) % radix) + turns[m][ori][dst]) % radix);
      }
      move[i * 18 + m] = indices[p] * orientations + o;
    }
  }
  return { get, move, size };
}
const corners = pieces(cornerNames, [0, 1], 'cp', 'co', 3),
  edges = pieces(edgeNames, [1, 8, 9], 'ep', 'eo', 2);
const size = corners.size * edges.size;
let distances: Uint8Array;
function table() {
  if (distances) return;
  distances = new Uint8Array(size).fill(255);
  const queue = new Uint32Array(size);
  const root = corners.get(new Cube()) * edges.size + edges.get(new Cube());
  queue[0] = root;
  distances[root] = 0;
  let end = 1;
  for (let head = 0; head < end; head++) {
    const x = queue[head],
      c = (x / edges.size) | 0,
      e = x - c * edges.size,
      depth = distances[x] + 1;
    for (let m = 0; m < 18; m++) {
      const y = corners.move[c * 18 + m] * edges.size + edges.move[e * 18 + m];
      if (distances[y] === 255) {
        distances[y] = depth;
        queue[end++] = y;
      }
    }
  }
  if (end !== size) throw Error('incomplete block graph');
}
const directions = [
  [0, 1, 0],
  [1, 0, 0],
  [0, 0, 1],
  [0, -1, 0],
  [-1, 0, 0],
  [0, 0, -1],
];
const stickerRight = [
  [1, 0, 0],
  [0, 0, -1],
  [1, 0, 0],
  [1, 0, 0],
  [0, 0, 1],
  [-1, 0, 0],
];
const stickerDown = [
  [0, 0, 1],
  [0, -1, 0],
  [0, -1, 0],
  [0, 0, -1],
  [0, -1, 0],
  [0, -1, 0],
];
const dot = (a: number[], b: number[]) => a.reduce((s, x, j) => s + x * b[j], 0);
const cross = (a: number[], b: number[]) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const frames: { map: number[]; permutation: number[]; moves: number[] }[] = [];
for (const up of directions)
  for (const front of directions) {
    if (dot(up, front)) continue;
    const right = cross(up, front);
    const rotate = (x: number[]) =>
      x.map((_, j) => x[0] * right[j] + x[1] * up[j] + x[2] * front[j]);
    const map = directions.map((v) => directions.findIndex((n) => dot(rotate(v), n) === 1));
    const permutation = Array.from({ length: 54 }, (_, i) => {
      const face = (i / 9) | 0,
        dest = map[face],
        row = (((i % 9) / 3) | 0) - 1,
        col = (i % 3) - 1;
      const p = rotate(
        directions[face].map(
          (x, j) => x + row * stickerDown[face][j] + col * stickerRight[face][j],
        ),
      );
      return dest * 9 + (dot(p, stickerDown[dest]) + 1) * 3 + dot(p, stickerRight[dest]) + 1;
    });
    frames.push({
      map,
      permutation,
      moves: Array.from({ length: 18 }, (_, m) => 3 * map[(m / 3) | 0] + (m % 3)),
    });
  }
function inFrame(cube: Cube, f: (typeof frames)[number]) {
  const colors = cube.toFacelets();
  const mapped = new Array(54);
  for (let i = 0; i < 54; i++) mapped[f.permutation[i]] = faces[f.map[faces.indexOf(colors[i])]];
  return Cube.fromFacelets(mapped.join(''));
}
function search(cube: Cube, bound: number, width: number) {
  table();
  initTables();
  patterns();
  const used = frames;
  const n = used.length,
    stride = n * 2 + 2;
  const cur = new Uint16Array(stride * width),
    tmp = new Uint16Array(stride);
  const expanded = new Uint16Array(stride * width * 18);
  const last = new Uint8Array(width);
  const parents = Array.from({ length: bound + 1 }, () => new Uint32Array(width));
  const words = new Uint32Array(width * 18),
    links = new Int32Array(width * 18);
  const buckets = new Int32Array(16384),
    tails = new Int32Array(16384);
  for (let i = 0; i < n; i++) {
    const c = inFrame(cube, used[i]);
    cur[2 * i] = corners.get(c);
    cur[2 * i + 1] = edges.get(c);
  }
  cur[n * 2] = COORD.URFtoDLF.get(cube) * 2 + cornerParity(cube);
  cur[n * 2 + 1] = COORD.twist.get(cube);
  let frontier = 1;
  last[0] = 6;
  for (let depth = 1; depth <= bound; depth++) {
    const left = bound - depth;
    buckets.fill(-1);
    let count = 0;
    for (let j = 0; j < frontier; j++)
      for (const m of NEXT1[last[j]]) {
        const cp = cornerMove[cur[j * stride + 2 * n] * 18 + m],
          tw = T.twist[cur[j * stride + 2 * n + 1] * 18 + m];
        const cd = cornerDistance(cp, tw);
        if (cd > left) continue;
        tmp[n * 2] = cp;
        tmp[n * 2 + 1] = tw;
        let sum = 0,
          high = cd,
          low = 15,
          squares = 0;
        for (let i = 0; i < n; i++) {
          const mm = used[i].moves[m],
            p = j * stride + i * 2;
          const c = corners.move[cur[p] * 18 + mm],
            e = edges.move[cur[p + 1] * 18 + mm];
          tmp[2 * i] = c;
          tmp[2 * i + 1] = e;
          const d = distances[c * edges.size + e];
          high = Math.max(high, d);
          low = Math.min(low, d);
          if (high > left) break;
          sum += d;
          squares += d * d;
        }
        if (high > left) continue;
        if (high === 0) {
          let k = j;
          const path = [m];
          for (let d = depth - 1; d > 0; d--) {
            const w = parents[d][k];
            path.push(w % 18);
            k = (w / 18) | 0;
          }
          path.reverse();
          if (cube.clone().apply(path).isSolved()) return path;
        }
        const score = 6 * sum + squares + 32 * high + 8 * low + 42 * cd;
        words[count] = 18 * j + m;
        expanded.set(tmp, count * stride);
        if (buckets[score] === -1) buckets[score] = count;
        else links[tails[score]] = count;
        tails[score] = count;
        links[count++] = -1;
      }
    frontier = 0;
    const seen = new Set<number>();
    for (let score = 0; score < buckets.length && frontier < width; score++)
      for (let j = buckets[score]; j >= 0 && frontier < width; j = links[j]) {
        const p = j * stride;
        let h = 17,
          g = 39;
        for (let i = 0; i < stride; i += 2) {
          h = Math.imul(h, 1000003) ^ expanded[p + i];
          g = Math.imul(g, 1000033) ^ expanded[p + i + 1];
        }
        const key = (h >>> 0) * 1048576 + (g & 1048575);
        if (seen.has(key)) continue;
        seen.add(key);
        cur.set(expanded.subarray(p, p + stride), frontier * stride);
        const w = words[j];
        last[frontier] = ((w % 18) / 3) | 0;
        parents[depth][frontier++] = w;
      }
    if (!frontier) return null;
  }
  return null;
}

export function improveBlocks(cube: Cube, incumbent: number[]) {
  if (incumbent.length < 17) return incumbent;
  const width = 8192;
  const forward = search(cube, incumbent.length - 1, width);
  if (forward) return forward;
  const backward = search(inverse(cube), incumbent.length - 1, width);
  return backward ? backward.reverse().map((m) => m + 2 - 2 * (m % 3)) : incumbent;
}
