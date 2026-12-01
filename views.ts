import { Cube, FACES } from './cube.mjs';

// Project each face's row and column into a right-handed frame (R, U, F).
const normals = [[0,1,0], [1,0,0], [0,0,1], [0,-1,0], [-1,0,0], [0,0,-1]];
const right = [[1,0,0], [0,0,-1], [1,0,0], [1,0,0], [0,0,1], [-1,0,0]];
const down = [[0,0,1], [0,-1,0], [0,-1,0], [0,0,-1], [0,-1,0], [0,-1,0]];
const nextFace = [1, 2, 0, 4, 5, 3];
const dot = (a: number[], b: number[]) => a.reduce((sum, n, i) => sum + n * b[i], 0);
const rotation = Array.from({ length: 54 }, (_, i) => {
  const face = Math.floor(i / 9);
  const x = i % 3 - 1;
  const y = Math.floor(i % 9 / 3) - 1;
  const [r, u, f] = normals[face].map((n, j) => n + right[face][j]*x + down[face][j]*y);
  const dest = nextFace[face];
  const position = [u, f, r];
  return dest*9 + (1 + dot(position, down[dest]))*3 + 1 + dot(position, right[dest]);
});

function rotate(cube: Cube) {
  const stickers = cube.toFacelets();
  const out = new Array(54);
  for (let i = 0; i < 54; ++i) {
    out[rotation[i]] = FACES[nextFace[FACES.indexOf(stickers[i])]];
  }
  return Cube.fromFacelets(out.join(''));
}

export function inverse(cube: Cube) {
  const result = new Cube();
  for (let i = 0; i < 8; ++i) {
    result.cp[cube.cp[i]] = i;
    result.co[cube.cp[i]] = (3 - cube.co[i]) % 3;
  }
  for (let i = 0; i < 12; ++i) {
    result.ep[cube.ep[i]] = i;
    result.eo[cube.ep[i]] = cube.eo[i];
  }
  return result;
}

export function makeViews(cube: Cube) {
  const views = [];
  let faces = [0, 1, 2, 3, 4, 5];
  for (let axis = 0; axis < 3; ++axis) {
    const original = faces;
    const restore = (moves: number[]) => moves.map(m => original[Math.floor(m/3)]*3 + m%3);
    const restoreInverse = (moves: number[]) =>
      restore(moves).reverse().map(m => m + 2 - 2*(m%3));
    views.push({ cube, restore }, { cube: inverse(cube), restore: restoreInverse });
    if (axis < 2) {
      cube = rotate(cube);
      faces = faces.map((_, i) => original[nextFace.indexOf(i)]);
    }
  }
  return views;
}
