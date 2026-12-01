import { Cube, frames, inFrame } from './cube.mjs';

const cycle = frames.find(f => f.faces[0] === 1 && f.faces[1] === 2);

export function reduceTurns(word: number[]) {
  const stack: {axis: number, powers: number[]}[] = [];
  for (const m of word) {
    const face = Math.floor(m / 3), axis = face % 3, side = Math.floor(face / 3);
    let last = stack.at(-1);
    if (!last || last.axis !== axis) {
      last = {axis, powers: [0, 0]};
      stack.push(last);
    }
    last.powers[side] = (last.powers[side] + m % 3 + 1) % 4;
    if (!last.powers[0] && !last.powers[1]) stack.pop();
  }
  return stack.flatMap(({axis, powers}) =>
    powers.flatMap((p, i) => p ? [3 * (axis + 3*i) + p-1] : []));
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
      cube = inFrame(cube,cycle);
      faces = faces.map((_, i) => original[cycle.faces.indexOf(i)]);
    }
  }
  return views;
}
