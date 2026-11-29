// rubiks-cube-solver-01 entry: solves every instance on three whole-cube axes with Herbert Kociemba's two-phase
// algorithm (solver.mjs, cubejs-derived, MIT) and answers with the best solution found within a fixed node budget.
// Deterministic: the wall is budgeted by search nodes, never by the clock.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cube, moveName } from './cube.mjs';
import { initTables, solveAxis, ROTATIONS, rotateFacelets, mapMovesBack } from './solver.mjs';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

initTables();

const ids = readdirSync(I).sort();
const N = ids.length;

// per instance: the original cube plus one per rotation axis
const cubes = ids.map((id) => {
  const s = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
  const cube = Cube.fromFacelets(s);
  return [cube, ...ROTATIONS.map((r) => Cube.fromFacelets(rotateFacelets(s, r)))];
});

// best solution per instance, in original-cube move numbers
const best = ids.map(() => ({ len: Infinity, moves: null }));
const write = (id, moves) => {
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), (moves ?? []).map(moveName).join(' ') + '\n');
};

// quick first pass: a safe answer for every instance at once
for (let i = 0; i < N; i++) {
  for (let a = 0; a < 3 && !best[i].moves; a++) {
    const r = solveAxis(cubes[i][a], 2_000_000, 13);
    if (r.moves) {
      best[i] = { len: r.moves.length, moves: a === 0 ? r.moves : mapMovesBack(r.moves, ROTATIONS[a - 1]) };
      write(ids[i], best[i].moves);
    }
  }
}

// improving rounds on all three axes; instances whose axis search already completed skip the round,
// so their budget flows to the axes still searching
const TOTAL = 1_050_000_000;
const done = ids.map(() => [false, false, false]);
let spent = 0;
const runPair = (i, a, budget) => {
  const r = solveAxis(cubes[i][a], budget, 13);
  spent += r.nodes;
  if (r.moves && r.moves.length < best[i].len) {
    const moves = a === 0 ? r.moves : mapMovesBack(r.moves, ROTATIONS[a - 1]);
    best[i] = { len: r.moves.length, moves };
    write(ids[i], moves);
  }
  if (r.exhausted) done[i][a] = true;
};
// pass 1: even deepening for everyone
for (let round = 0; round < 1; round++) {
  for (let a = 0; a < 3; a++) for (let i = 0; i < N; i++) {
    if (done[i][a] || spent >= TOTAL) continue;
    runPair(i, a, Math.min(10_000_000, TOTAL - spent));
  }
}
// pass 2: concentrate the remaining budget on the weakest instances
const order = [];
for (let i = 0; i < N; i++) order.push(i);
order.sort((x, y) => best[y].len - best[x].len || (x < y ? -1 : 1));
for (const i of order) {
  if (spent >= TOTAL) break;
  for (let a = 0; a < 3; a++) {
    if (done[i][a] || spent >= TOTAL) continue;
    runPair(i, a, Math.min(280_000_000, TOTAL - spent));
  }
}

for (let i = 0; i < N; i++) write(ids[i], best[i].moves);
