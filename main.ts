import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cube, moveName } from './cube.mjs';
import { improveLongSolution } from './beam.ts';
import { improveBlocks } from './blocks.ts';
import { improveNiss } from './niss.ts';
import { solveViews, improveShortSubgroup } from './search.ts';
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
const hardestFirst = (a: (typeof answers)[number], b: (typeof answers)[number]) =>
  b.moves.length - a.moves.length || (a.facelets < b.facelets ? -1 : +(a.facelets > b.facelets));
const longest = answers.sort(hardestFirst)[0];
if (longest && longest.moves.length >= 17) longest.moves = improveNiss(longest.cube, longest.moves);
const ranked = answers.sort(hardestFirst);
for (const item of ranked.slice(0, 2)) item.moves = improveShortSubgroup(item.cube, item.moves);
for (const item of ranked.slice(0, 5)) {
  item.moves = improveBlocks(item.cube, item.moves, 'adjacent');
  item.moves = improveBlocks(item.cube, item.moves, 'axes');
}
for (const { id, moves } of answers) {
  mkdirSync(join(output, id), { recursive: true });
  writeFileSync(join(output, id, 'solution.txt'), moves.map(moveName).join(' ') + '\n');
}
