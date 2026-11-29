// rubiks-cube-solver-01 entry: solves every instance on three whole-cube axes with Herbert Kociemba's two-phase
// algorithm (solver2.mjs, cubejs-derived, MIT) and answers with the best solution found within a fixed node budget.
// Deterministic: the wall is budgeted by search nodes, never by the clock.
//
// Budget schedule (all measured, see git history):
// - The resume protocol restarts an interrupted phase-1 depth from scratch, so a chunk smaller than the sweep it
//   interrupts is pure waste: shallow sweeps get 50M chunks (they finish depths 0..12), deep sweeps get 500M
//   chunks (a depth-13 sweep costs 150-450M). A pair that stalls inside a shallow chunk is finished by a later
//   deep call, or dropped when less than one sweep's cost remains.
// - quick pass: tiny budgets, any axis, until every instance has an answer.
// - shallow sweeps (depths 0..12) on every instance/axis: cheap answers and the score floor.
// - deep sweeps (depth 13): one 500M call per pair per round, weakest instance first, rotated axis first; pairs
//   whose shallow sweeps are complete come first (one call finishes their depth-13 sweep).
// - final gambles: early-exit depth-14 sweeps on the weakest instances with whatever budget is left.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cube, moveName } from './cube.mjs';
import { initTables, solveAxis, ROTATIONS, rotateFacelets, mapMovesBack, CFG } from './solver2.mjs';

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

const TOTAL = 2_200_000_000;
const DEEP_CHUNK = 500_000_000; // larger than any single phase-1 depth-13 sweep
const GAMBLE_CHUNK = 800_000_000; // early-exit depth-14 attempt
let spent = 0;

// runPair: continue axis (i, a) from where it stopped. Deep sweeps hunt strictly shorter solutions (a tight
// target saves ~25% of the phase-2 work); shallow sweeps also accept the current best, which empirically lets
// the expensive depth-12 sweeps finish inside their chunk.
const runPair = (i, a, budget, cap = CAP, earlyStop = false, loose = false) => {
  const left = Math.min(budget, TOTAL - spent);
  if (left <= 0 || nextD1[i][a] > cap) return null;
  const t = best[i].len === Infinity ? 23 : best[i].len + (loose ? 1 : 0);
  CFG.earlyStop = earlyStop;
  const r = solveAxis(cubes[i][a], left, cap, t, nextD1[i][a]);
  CFG.earlyStop = false;
  console.error(`i=${i} a=${a} cap=${cap} es=${earlyStop} loose=${loose} target=${t} startPre=${nextD1[i][a]} nodes=${r.nodes} d1done=${r.d1done} sol=${r.moves ? r.moves.length : null} spentPre=${spent}`);
  spent += r.nodes;
  if (r.moves && r.moves.length < best[i].len) {
    const moves = a === 0 ? r.moves : mapMovesBack(r.moves, ROTATIONS[a - 1]);
    best[i] = { len: r.moves.length, moves };
    write(ids[i], moves);
  }
  nextD1[i][a] = r.nodes === 0 ? cap + 1 : r.d1done + 1;
  return r;
};

const weakestFirst = () => {
  const order = ids.map((_, i) => i);
  order.sort((x, y) => best[y].len - best[x].len || (x < y ? -1 : 1));
  return order;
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

// shallow sweeps (depths 0..12) on every instance/axis, weakest first
for (const a of [0, 1, 2]) {
  for (let pass = 0; pass < 40 && spent < TOTAL; pass++) {
    let did = false;
    for (const i of weakestFirst()) {
      if (a > 0 && best[i].len <= 17) continue; // near-optimal instances do not need the rotated-axis floor
      while (nextD1[i][a] <= CAP - 1 && spent < TOTAL) {
        const prev = nextD1[i][a];
        const r = runPair(i, a, 50_000_000, CAP, false, true);
        did = true;
        if (r && r.d1done < prev) break; // depth unfinished in 50M: the deep-sized chunks will finish it
      }
    }
    if (!did) break;
  }
}

// deep sweeps (depth 13): one 500M call per pair per round; pairs whose shallow sweeps are complete come first
const axRank = (a: number) => (a === 1 ? 0 : a === 0 ? 1 : 2);
for (let round = 0; round < 20 && spent < TOTAL; round++) {
  const pairs = [];
  for (const i of weakestFirst()) {
    for (const a of [1, 0, 2]) {
      if (nextD1[i][a] <= CAP) pairs.push({ i, a, cls: nextD1[i][a] === CAP ? 0 : 1 });
    }
  }
  pairs.sort((x, y) => x.cls - y.cls || best[y.i].len - best[x.i].len || axRank(x.a) - axRank(y.a) || x.i - y.i);
  let did = false;
  for (const p of pairs) {
    if (spent >= TOTAL) break;
    const left = TOTAL - spent;
    const r = runPair(p.i, p.a, DEEP_CHUNK);
    did = true;
    if (r && r.d1done < CAP && left < DEEP_CHUNK) nextD1[p.i][p.a] = CAP + 1; // cannot finish, do not retry
  }
  if (!did) break;
}

// final gambles: early-exit depth-14 sweeps on the weakest instances, one call per pair
for (let round = 0; round < 3; round++) {
  let did = false;
  for (const i of weakestFirst()) {
    for (const a of [0, 1, 2]) {
      if (spent >= TOTAL || best[i].len <= 17) break;
      const r = runPair(i, a, GAMBLE_CHUNK, 14, true);
      did = true;
      if (r && !r.moves && r.nodes >= GAMBLE_CHUNK - 1) break; // a full gamble chunk found nothing here
    }
  }
  if (!did) break;
}

for (let i = 0; i < N; i++) write(ids[i], best[i].moves);
