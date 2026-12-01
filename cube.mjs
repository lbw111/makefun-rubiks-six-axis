// Cubie order and orientation follow cubejs (MIT). See NOTICE.
export const FACES = 'URFDLB';
export const corners = 'URF UFL ULB UBR DFR DLF DBL DRB'.split(' ');
export const edges = 'UR UF UL UB DR DF DL DB FR FL BL BR'.split(' ');
const normals = [[0,1,0], [1,0,0], [0,0,1], [0,-1,0], [-1,0,0], [0,0,-1]];
const right = [[1,0,0], [0,0,-1], [1,0,0], [1,0,0], [0,0,1], [-1,0,0]];
const down = [[0,0,1], [0,-1,0], [0,-1,0], [0,0,-1], [0,-1,0], [0,-1,0]];
const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const faceOf = vector => normals.findIndex(axis => dot(axis, vector) === 1);
const indices = names => names.map((_, i) => i);

function stickerSlots(names) {
  return names.map(name => {
    const faces = [...name].map(ch => FACES.indexOf(ch));
    const point = [0,1,2].map(i => faces.reduce((sum, f) => sum + normals[f][i], 0));
    return faces.map(f => f*9 + 4 + 3*dot(point, down[f]) + dot(point, right[f]));
  });
}
const cornerSlots = stickerSlots(corners), edgeSlots = stickerSlots(edges);

function pieceMap(names, faces) {
  return names.map(name => {
    const mapped = [...name].map(ch => FACES[faces[FACES.indexOf(ch)]]);
    const dest = names.findIndex(slot => mapped.every(ch => slot.includes(ch)));
    return [dest, names[dest].indexOf(mapped[0])];
  });
}

export class Cube {
  constructor(copy) {
    this.cp = copy ? copy.cp.slice() : indices(corners);
    this.co = copy ? copy.co.slice() : Array(8).fill(0);
    this.ep = copy ? copy.ep.slice() : indices(edges);
    this.eo = copy ? copy.eo.slice() : Array(12).fill(0);
  }

  clone() { return new Cube(this); }

  cornerMultiply(turn) {
    const cp = new Array(8), co = new Array(8);
    for (let i = 0; i < 8; i++) {
      const at = turn.cp[i];
      cp[i] = this.cp[at];
      co[i] = (this.co[at] + turn.co[i]) % 3;
    }
    this.cp = cp;
    this.co = co;
    return this;
  }

  edgeMultiply(turn) {
    const ep = new Array(12), eo = new Array(12);
    for (let i = 0; i < 12; i++) {
      const at = turn.ep[i];
      ep[i] = this.ep[at];
      eo[i] = this.eo[at] ^ turn.eo[i];
    }
    this.ep = ep;
    this.eo = eo;
    return this;
  }

  turn(m) {
    const move = BASIC[Math.floor(m/3)];
    for (let i = 0; i <= m%3; i++) this.cornerMultiply(move).edgeMultiply(move);
    return this;
  }

  apply(moves) {
    for (const m of moves) this.turn(m);
    return this;
  }

  isSolved() {
    return this.cp.every((p,i) => p === i && !this.co[i]) &&
      this.ep.every((p,i) => p === i && !this.eo[i]);
  }

  static fromFacelets(text) {
    const cube = new Cube();
    function read(names, slots, perm, ori) {
      for (let i = 0; i < slots.length; i++) {
        const colors = slots[i].map(s => text[s]).join('');
        const id = names.findIndex(name => (name+name).includes(colors));
        if (id < 0) throw Error('invalid cubie');
        perm[i] = id;
        ori[i] = colors.indexOf(names[id][0]);
      }
    }
    read(corners, cornerSlots, cube.cp, cube.co);
    read(edges, edgeSlots, cube.ep, cube.eo);
    return cube;
  }
}

export const BASIC = normals.map((axis, face) => {
  const faces = normals.map(v => dot(v,axis) ? faceOf(v) : faceOf(cross(v,axis)));
  const turn = new Cube();
  function turnLayer(names, perm, ori) {
    pieceMap(names, faces).forEach(([dest, rotation], i) => {
      if (names[i].includes(FACES[face])) {
        perm[dest] = i;
        ori[dest] = rotation;
      }
    });
  }
  turnLayer(corners, turn.cp, turn.co);
  turnLayer(edges, turn.ep, turn.eo);
  return turn;
});

export const frames = [];
for (const up of normals) for (const front of normals) {
  if (dot(up,front)) continue;
  const side = cross(up,front);
  const faces = normals.map(v => faceOf(v.map((_,i) => v[0]*side[i]+v[1]*up[i]+v[2]*front[i])));
  const moves = Array.from({length:18}, (_,m) => faces[Math.floor(m/3)]*3 + m%3);
  frames.push({faces, moves, corners:pieceMap(corners,faces), edges:pieceMap(edges,faces)});
}

export function inFrame(cube, frame) {
  const result = new Cube();
  function orient(map, perm, ori, destPerm, destOri, radix) {
    for (let i = 0; i < perm.length; i++) {
      const [slot, slotRotation] = map[i], [piece, pieceRotation] = map[perm[i]];
      destPerm[slot] = piece;
      destOri[slot] = (ori[i]+slotRotation-pieceRotation+radix)%radix;
    }
  }
  orient(frame.corners,cube.cp,cube.co,result.cp,result.co,3);
  orient(frame.edges,cube.ep,cube.eo,result.ep,result.eo,2);
  return result;
}

export const moveName = m => FACES[Math.floor(m/3)] + ['', '2', "'"][m%3];
