import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cube, moveName } from './cube.mjs';
import { improveLongSolution } from './beam.ts';
import { improveBlocks } from './blocks.ts';
import { solveViews } from './search.ts';
import { makeViews } from './views.ts';

const input = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const output = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
for (const id of readdirSync(input).sort()) {
  const cube = Cube.fromFacelets(readFileSync(join(input, id, 'cube.txt'), 'utf8').trim());
  const moves = cube.isSolved() ? [] : improveBlocks(cube, improveLongSolution(cube, solveViews(makeViews(cube))));
  mkdirSync(join(output, id), { recursive: true });
  writeFileSync(join(output, id, 'solution.txt'), moves.map(moveName).join(' ') + '\n');
}
