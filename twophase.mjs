// Kociemba's two-phase coordinates, using the cubejs indexing convention.
// Adapted from the MIT-licensed house baseline and cubejs. See NOTICE.
import { BASIC, Cube } from './cube.mjs';

const allMoves = Array.from({length: 18}, (_, m) => m);
export const MOVES2 = [0,1,2,4,7,9,10,11,13,16];
export const IN_MOVES2 = Uint8Array.from(allMoves, m => +MOVES2.includes(m));
function successors(moves) {
  return Array.from({length: 7}, (_, last) => Int8Array.from(moves.filter(m => {
    const face = (m / 3) | 0;
    return last === 6 || (face !== last && face !== last - 3);
  })));
}
export const NEXT1 = successors(allMoves), NEXT2 = successors(MOVES2);

const choose = Array.from({length: 12}, () => new Uint16Array(13));
for (let n = 0; n < 12; n++) {
  choose[n][0] = choose[n][n] = 1;
  for (let k = 1; k < n; k++) choose[n][k] = choose[n-1][k] + choose[n-1][k-1];
}

function orientation(key, radix, count) {
  return {
    get(cube) {
      const pieces = cube[key];
      let value = 0;
      for (let i = 0; i < count; i++) value = value * radix + pieces[i];
      return value;
    },
    set(cube, value) {
      const pieces = cube[key];
      let sum = 0;
      for (let i = count - 1; i >= 0; i--) {
        pieces[i] = value % radix;
        sum += pieces[i];
        value = (value / radix) | 0;
      }
      pieces[count] = (radix - sum % radix) % radix;
      return cube;
    }
  };
}

// Select positions by their combinatorial rank, then rank the permutation by
// rotating successively shorter prefixes. The slice uses reversed slot order.
function permutation(key, start, count, reverse = false) {
  const length = key === 'cp' ? 8 : 12;
  const slot = Array.from({length}, (_, i) => reverse ? length-1-i : i);
  const order = Array.from({length: count}, (_, i) => reverse ? count-1-i : i);
  const pieces = new Int8Array(count);
  let span = 1;
  for (let i = 2; i <= count; i++) span *= i;
  return {
    get(cube) {
      let subset = 0, used = 0, rank = 0;
      for (let p = 0; p < length; p++) {
        const piece = cube[key][slot[p]];
        if (piece < start || piece >= start + count) continue;
        pieces[order[used++]] = piece;
        subset += choose[p][used];
      }
      for (let j = count - 1; j > 0; j--) {
        let shifts = 0;
        while (pieces[j] !== start + j) {
          const first = pieces[0];
          for (let i = 0; i < j; i++) pieces[i] = pieces[i+1];
          pieces[j] = first;
          shifts++;
        }
        rank = (j+1)*rank + shifts;
      }
      return subset * span + rank;
    },
    set(cube, index) {
      const dest = cube[key];
      dest.fill(-1);
      for (let i = 0; i < count; i++) pieces[i] = start+i;
      let rank = index % span, subset = (index / span) | 0;
      for (let j = 1; j < count; j++) {
        for (let k = rank % (j+1); k > 0; k--) {
          const last = pieces[j];
          for (let i = j; i > 0; i--) pieces[i] = pieces[i-1];
          pieces[0] = last;
        }
        rank = (rank / (j+1)) | 0;
      }
      let used = count;
      for (let p = length-1; used && p >= 0; p--) {
        const skip = choose[p][used];
        if (subset < skip) continue;
        subset -= skip;
        dest[slot[p]] = pieces[order[--used]];
      }
      return cube;
    }
  };
}

export const COORD = {
  twist: orientation('co', 3, 7), flip: orientation('eo', 2, 11),
  URFtoDLF: permutation('cp', 0, 6), URtoUL: permutation('ep', 0, 3),
  UBtoDF: permutation('ep', 3, 3), URtoDF: permutation('ep', 0, 6),
  FRtoBR: permutation('ep', 8, 4, true)
};
export function cornerParity(cube) {
  let parity = 0;
  for (let i = 1; i < 8; i++) for (let j = 0; j < i; j++) parity ^= +(cube.cp[j] > cube.cp[i]);
  return parity;
}

export const T = {};
function moveTable(key, size, corners) {
  const coord = COORD[key], cube = new Cube(), table = new Int32Array(size * 18);
  const apply = corners ? 'cornerMultiply' : 'edgeMultiply';
  for (let x = 0; x < size; x++) {
    coord.set(cube, x);
    for (let i = 0; i < 6; i++) {
      for (let k = 0; k < 3; k++) {
        cube[apply](BASIC[i]);
        table[x*18 + i*3 + k] = coord.get(cube);
      }
      cube[apply](BASIC[i]);
    }
  }
  return table;
}
function pruning(size, moves, next) {
  const distance = new Uint8Array(size).fill(255);
  distance[0] = 0;
  let count = 1;
  for (let depth = 0; count < size; depth++) {
    for (let i = 0; i < size; i++) {
      if (distance[i] !== depth) continue;
      for (const m of moves) {
        const j = next(i, m);
        if (distance[j] !== 255) continue;
        distance[j] = depth+1;
        count++;
      }
    }
  }
  return distance;
}
export function initTables() {
  if (T.ready) return;
  const sizes = {twist: 2187, flip: 2048, FRtoBR: 11880, URFtoDLF: 20160, URtoDF: 20160, URtoUL: 1320, UBtoDF: 1320};
  for (const [key, size] of Object.entries(sizes)) {
    T[key] = moveTable(key, size, key === 'twist' || key === 'URFtoDLF');
  }
  const a = new Cube(), b = new Cube();
  T.merge = new Int32Array(336 * 336).fill(-1);
  for (let x = 0; x < 336; x++) {
    COORD.URtoUL.set(a, x);
    for (let y = 0; y < 336; y++) {
      COORD.UBtoDF.set(b, y);
      let overlap = false;
      for (let i = 0; i < 8; i++) {
        if (a.ep[i] === -1) continue;
        if (b.ep[i] !== -1) { overlap = true; break; }
        b.ep[i] = a.ep[i];
      }
      if (!overlap) T.merge[x*336 + y] = COORD.URtoDF.get(b);
    }
  }
  for (const [key, name] of [['twist','sliceTwist'], ['flip','sliceFlip']]) {
    const move = T[key];
    T[name] = pruning(sizes[key] * 495, allMoves, (i,m) =>
      move[((i/495)|0)*18 + m] * 495 + ((T.FRtoBR[(i%495) * 432 + m] / 24) | 0));
  }
  for (const key of ['URFtoDLF', 'URtoDF']) {
    const move = T[key];
    T['slice'+key+'Parity'] = pruning(sizes[key] * 48, MOVES2, (i,m) =>
      move[((i/48)|0)*18 + m] * 48 + T.FRtoBR[((i>>1)%24)*18 + m] * 2 + ((i&1) ^ +(m%3 !== 1)));
  }
  T.ready = true;
}
