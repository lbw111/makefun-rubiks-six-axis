import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cube, moveName } from './cube.mjs';
import { improveLongSolution } from './beam.ts';
import { improveBlocks } from './blocks.ts';
import { improveNiss } from './niss.ts';
import { solveViews } from './search.ts';
import { makeViews } from './views.ts';

const input = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const output = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const answers = readdirSync(input).sort().map(id => {
  const facelets = readFileSync(join(input, id, 'cube.txt'), 'utf8').trim();
  const cube = Cube.fromFacelets(facelets);
  const moves = cube.isSolved()
    ? []
    : improveBlocks(cube, improveLongSolution(cube, solveViews(makeViews(cube))));
  return { id, facelets, cube, moves };
});
let longest: (typeof answers)[number] | undefined;
for (const item of answers) {
  if (!longest || item.moves.length > longest.moves.length ||
      (item.moves.length === longest.moves.length && item.facelets < longest.facelets)) longest = item;
}
if (longest && longest.moves.length >= 17) longest.moves = improveNiss(longest.cube, longest.moves);
for (const { id, moves } of answers) {
  mkdirSync(join(output, id), { recursive: true });
  writeFileSync(join(output, id, 'solution.txt'), moves.map(moveName).join(' ') + '\n');
}
