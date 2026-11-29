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
const CAP = 13;

// per instance: the original cube plus one per rotation axis
const cubes = ids.map((id) => {
  const s = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
  const cube = Cube.fromFacelets(s);
  return [cube, ...ROTATIONS.map((r) => Cube.fromFacelets(rotateFacelets(s, r)))];
});

// best solution per instance, in original-cube move numbers; per axis, the next phase-1 depth to search
const best = ids.map(() => ({ len: Infinity, moves: null }));
const nextD1 = ids.map(() => [0, 0, 0]);
const write = (id, moves) => {
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), (moves ?? []).map(moveName).join(' ') + '\n');
};

const TOTAL = 1_200_000_000;
let spent = 0;

// runPair: continue axis (i, a) from where it stopped, only hunting solutions shorter than the current best
const runPair = (i, a, budget) => {
  if (nextD1[i][a] > CAP) return;
  const r = solveAxis(cubes[i][a], Math.min(budget, TOTAL - spent), CAP, best[i].len + 1, nextD1[i][a]);
  spent += r.nodes;
  if (r.moves && r.moves.length < best[i].len) {
    const moves = a === 0 ? r.moves : mapMovesBack(r.moves, ROTATIONS[a - 1]);
    best[i] = { len: r.moves.length, moves };
    write(ids[i], moves);
  }
  nextD1[i][a] = r.nodes === 0 ? CAP + 1 : r.d1done + 1;
};

// quick first pass: a safe answer for every instance at once
for (let i = 0; i < N; i++) {
  for (let a = 0; a < 3 && !best[i].moves; a++) {
    const r = solveAxis(cubes[i][a], 2_000_000, CAP, 23, 0);
    spent += r.nodes;
    if (r.moves) {
      best[i] = { len: r.moves.length, moves: a === 0 ? r.moves : mapMovesBack(r.moves, ROTATIONS[a - 1]) };
      write(ids[i], best[i].moves);
    }
    nextD1[i][a] = r.d1done + 1;
  }
}

// improving rounds: a modest even slice first, then big concentrated chunks weakest-instance-first so single
// axes reach the deep phase-1 levels; rounds re-sort as answers improve
for (let a = 0; a < 3; a++) for (let i = 0; i < N; i++) runPair(i, a, 10_000_000);
const order = [];
for (let i = 0; i < N; i++) order.push(i);
for (let round = 0; round < 100 && spent < TOTAL; round++) {
  order.sort((x, y) => best[y].len - best[x].len || (x < y ? -1 : 1));
  let idle = true;
  for (const i of order) {
    for (let a = 0; a < 3; a++) {
      if (nextD1[i][a] <= CAP && spent < TOTAL) { runPair(i, a, Math.min(250_000_000, TOTAL - spent)); idle = false; }
    }
    if (best[i].len <= 17) break; // good enough; the rest of the budget goes to weaker instances
  }
  if (idle) break;
}
// final sweep: any budget left goes to whichever axis still has unexplored depths, weakest instance first
for (const i of order) for (let a = 0; a < 3; a++) {
  while (nextD1[i][a] <= CAP && spent < TOTAL) runPair(i, a, TOTAL - spent);
}

for (let i = 0; i < N; i++) write(ids[i], best[i].moves);
