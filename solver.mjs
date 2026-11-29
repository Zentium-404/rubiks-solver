// Two-phase Rubik's Cube solver core for rubiks-cube-solver-01: Herbert Kociemba's algorithm as cubejs 1.3.2
// implements it (MIT, NOTICE), extended with: phase-2 depth cap, a per-search phase-1 depth cap, and whole-cube
// rotations (x, z): every instance is solved on three axes and the best solution is conjugated back.
// Deterministic: it counts search nodes, never the clock.
import { BASIC, Cube } from './cube.mjs';

// ---------------------------------------------------------------- coordinates (cubejs's Include)

const Cnk = (n, k) => {
  if (n < k) return 0;
  if (k > n / 2) k = n - k;
  let s = 1;
  for (let i = n, j = 1; i !== n - k; i--, j++) {
    s *= i;
    s /= j;
  }
  return s;
};
const factorial = (n) => {
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
};
const rotateLeft = (a, l, r) => {
  const t = a[l];
  for (let i = l; i < r; i++) a[i] = a[i + 1];
  a[r] = t;
};
const rotateRight = (a, l, r) => {
  const t = a[r];
  for (let r2 = r; r2 > l; r2--) a[r2] = a[r2 - 1];
  a[l] = t;
};

function permutationIndex(corners, start, end, fromEnd = false) {
  const maxOur = end - start;
  const maxB = factorial(maxOur + 1);
  const maxAll = corners ? 7 : 11;
  const name = corners ? 'cp' : 'ep';
  const our = new Array(maxOur + 1).fill(0);
  return {
    set(cube, index) {
      for (let i = 0; i <= maxOur; i++) our[i] = i + start;
      let b = index % maxB;
      let a = (index / maxB) | 0;
      const perm = cube[name];
      for (let i = 0; i <= maxAll; i++) perm[i] = -1;
      for (let j = 1; j <= maxOur; j++) {
        let k = b % (j + 1);
        b = (b / (j + 1)) | 0;
        while (k > 0) {
          rotateRight(our, 0, j);
          k--;
        }
      }
      let x = maxOur;
      if (fromEnd) {
        for (let j = 0; j <= maxAll; j++) {
          const c = Cnk(maxAll - j, x + 1);
          if (a - c >= 0) {
            perm[j] = our[maxOur - x];
            a -= c;
            x--;
          }
        }
      } else {
        for (let j = maxAll; j >= 0; j--) {
          const c = Cnk(j, x + 1);
          if (a - c >= 0) {
            perm[j] = our[x];
            a -= c;
            x--;
          }
        }
      }
      return cube;
    },
    get(cube) {
      const perm = cube[name];
      for (let i = 0; i <= maxOur; i++) our[i] = -1;
      let a = 0;
      let b = 0;
      let x = 0;
      if (fromEnd) {
        for (let j = maxAll; j >= 0; j--) {
          if (start <= perm[j] && perm[j] <= end) {
            a += Cnk(maxAll - j, x + 1);
            our[maxOur - x] = perm[j];
            x++;
          }
        }
      } else {
        for (let j = 0; j <= maxAll; j++) {
          if (start <= perm[j] && perm[j] <= end) {
            a += Cnk(j, x + 1);
            our[x] = perm[j];
            x++;
          }
        }
      }
      for (let j = maxOur; j >= 0; j--) {
        let k = 0;
        while (our[j] !== start + j) {
          rotateLeft(our, 0, j);
          k++;
        }
        b = (j + 1) * b + k;
      }
      return a * maxB + b;
    },
  };
}

const COORD = {
  twist: {
    set(cube, twist) {
      let parity = 0;
      for (let i = 6; i >= 0; i--) {
        const ori = twist % 3;
        twist = (twist / 3) | 0;
        cube.co[i] = ori;
        parity += ori;
      }
      cube.co[7] = (3 - (parity % 3)) % 3;
      return cube;
    },
    get(cube) {
      let v = 0;
      for (let i = 0; i <= 6; i++) v = 3 * v + cube.co[i];
      return v;
    },
  },
  flip: {
    set(cube, flip) {
      let parity = 0;
      for (let i = 10; i >= 0; i--) {
        const ori = flip % 2;
        flip = (flip / 2) | 0;
        cube.eo[i] = ori;
        parity += ori;
      }
      cube.eo[11] = (2 - (parity % 2)) % 2;
      return cube;
    },
    get(cube) {
      let v = 0;
      for (let i = 0; i <= 10; i++) v = 2 * v + cube.eo[i];
      return v;
    },
  },
  URFtoDLF: permutationIndex(true, 0, 5),
  URtoUL: permutationIndex(false, 0, 2),
  UBtoDF: permutationIndex(false, 3, 5),
  URtoDF: permutationIndex(false, 0, 5),
  FRtoBR: permutationIndex(false, 8, 11, true),
};

const cornerParity = (cube) => {
  let s = 0;
  for (let i = 7; i >= 1; i--) for (let j = i - 1; j >= 0; j--) if (cube.cp[j] > cube.cp[i]) s++;
  return s % 2;
};

// ---------------------------------------------------------------- tables

const N_TWIST = 2187;
const N_FLIP = 2048;
const N_FRtoBR = 11880;
const N_SLICE1 = 495;
const N_SLICE2 = 24;
const N_URFtoDLF = 20160;
const N_URtoDF = 20160;
const N_URtoUL = 1320;
const N_UBtoDF = 1320;
const N_PARITY = 2;

const PARITY_MOVE = [
  [1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1],
  [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
];

const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const IN_MOVES2 = new Uint8Array(18);
for (const m of MOVES2) IN_MOVES2[m] = 1;

const NEXT1 = Array.from({ length: 7 }, (_, last) => {
  const out = [];
  for (let face = 0; face < 6; face++) if (last === 6 || (face !== last && face !== last - 3)) for (let p = 0; p < 3; p++) out.push(face * 3 + p);
  return Int8Array.from(out);
});
const NEXT2 = Array.from({ length: 7 }, (_, last) => Int8Array.from(MOVES2.filter((m) => last === 6 || (((m / 3) | 0) !== last && ((m / 3) | 0) !== last - 3))));

const T = {};

function moveTable(corners, coord, size) {
  const table = new Int32Array(size * 18);
  const cube = new Cube();
  const apply = corners ? 'cornerMultiply' : 'edgeMultiply';
  for (let i = 0; i < size; i++) {
    COORD[coord].set(cube, i);
    for (let j = 0; j < 6; j++) {
      for (let k = 0; k < 3; k++) {
        cube[apply](BASIC[j]);
        table[i * 18 + j * 3 + k] = COORD[coord].get(cube);
      }
      cube[apply](BASIC[j]);
    }
  }
  return table;
}

function pruningTable(size, moves, next) {
  const table = new Uint8Array(size).fill(255);
  table[0] = 0;
  let done = 1;
  for (let depth = 0; done < size; depth++) {
    for (let i = 0; i < size; i++) {
      if (table[i] !== depth) continue;
      for (const m of moves) {
        const j = next(i, m);
        if (table[j] === 255) {
          table[j] = depth + 1;
          done++;
        }
      }
    }
  }
  return table;
}

export function initTables() {
  if (T.ready) return;
  T.twist = moveTable(true, 'twist', N_TWIST);
  T.flip = moveTable(false, 'flip', N_FLIP);
  T.FRtoBR = moveTable(false, 'FRtoBR', N_FRtoBR);
  T.URFtoDLF = moveTable(true, 'URFtoDLF', N_URFtoDLF);
  T.URtoDF = moveTable(false, 'URtoDF', N_URtoDF);
  T.URtoUL = moveTable(false, 'URtoUL', N_URtoUL);
  T.UBtoDF = moveTable(false, 'UBtoDF', N_UBtoDF);
  T.merge = new Int32Array(336 * 336);
  const a = new Cube();
  const b = new Cube();
  for (let x = 0; x < 336; x++) {
    for (let y = 0; y < 336; y++) {
      COORD.URtoUL.set(a, x);
      COORD.UBtoDF.set(b, y);
      let v = 0;
      for (let i = 0; i < 8; i++) {
        if (a.ep[i] !== -1) {
          if (b.ep[i] !== -1) {
            v = -1;
            break;
          }
          b.ep[i] = a.ep[i];
        }
      }
      T.merge[x * 336 + y] = v === -1 ? -1 : COORD.URtoDF.get(b);
    }
  }
  const all = Array.from({ length: 18 }, (_, m) => m);
  T.sliceTwist = pruningTable(N_SLICE1 * N_TWIST, all, (i, m) => {
    const slice = i % N_SLICE1;
    const twist = (i / N_SLICE1) | 0;
    return T.twist[twist * 18 + m] * N_SLICE1 + ((T.FRtoBR[slice * 24 * 18 + m] / 24) | 0);
  });
  T.sliceFlip = pruningTable(N_SLICE1 * N_FLIP, all, (i, m) => {
    const slice = i % N_SLICE1;
    const flip = (i / N_SLICE1) | 0;
    return T.flip[flip * 18 + m] * N_SLICE1 + ((T.FRtoBR[slice * 24 * 18 + m] / 24) | 0);
  });
  T.sliceURFtoDLFParity = pruningTable(N_SLICE2 * N_URFtoDLF * N_PARITY, MOVES2, (i, m) => {
    const parity = i % 2;
    const slice = ((i / 2) | 0) % N_SLICE2;
    const c = ((i / 2 / N_SLICE2) | 0);
    return (T.URFtoDLF[c * 18 + m] * N_SLICE2 + T.FRtoBR[slice * 18 + m]) * 2 + PARITY_MOVE[parity][m];
  });
  T.sliceURtoDFParity = pruningTable(N_SLICE2 * N_URtoDF * N_PARITY, MOVES2, (i, m) => {
    const parity = i % 2;
    const slice = ((i / 2) | 0) % N_SLICE2;
    const c = ((i / 2 / N_SLICE2) | 0);
    return (T.URtoDF[c * 18 + m] * N_SLICE2 + T.FRtoBR[slice * 18 + m]) * 2 + PARITY_MOVE[parity][m];
  });
  T.slice1 = new Int32Array(N_SLICE1 * 18);
  const c = new Cube();
  for (let i = 0; i < N_SLICE1; i++) {
    for (let m = 0; m < 18; m++) {
      COORD.FRtoBR.set(c, i * 24);
      c.edgeMultiply(BASIC[(m / 3) | 0]);
      if (m % 3 !== 0) c.edgeMultiply(BASIC[(m / 3) | 0]);
      if (m % 3 === 2) c.edgeMultiply(BASIC[(m / 3) | 0]);
      T.slice1[i * 18 + m] = (COORD.FRtoBR.get(c) / 24) | 0;
    }
  }
  T.ready = true;
}

// ---------------------------------------------------------------- whole-cube rotations (x, z)

function faceletFrame(f, n) {
  const r = ((n - 1) / 3) | 0, c = (n - 1) % 3;
  const u = c - 1, v = 1 - r;
  if (f === 0) return [[u, 1, -v], [0, 1, 0]];
  if (f === 1) return [[1, v, -u], [1, 0, 0]];
  if (f === 2) return [[u, v, 1], [0, 0, 1]];
  if (f === 3) return [[u, -1, v], [0, -1, 0]];
  if (f === 4) return [[-1, v, u], [-1, 0, 0]];
  return [[-u, v, -1], [0, 0, -1]];
}
const POSKEY = new Map();
for (let f = 0; f < 6; f++) for (let n = 1; n <= 9; n++) { const [p, nor] = faceletFrame(f, n); POSKEY.set(p.join(',') + '|' + nor.join(','), 9 * f + n - 1); }

function rotationPerm(rot) {
  const sigma = new Array(54);
  for (let f = 0; f < 6; f++) for (let n = 1; n <= 9; n++) {
    const i = 9 * f + n - 1;
    const [p, nor] = faceletFrame(f, n);
    sigma[i] = POSKEY.get(rot(p).join(',') + '|' + rot(nor).join(','));
  }
  // colour relabel that keeps the solved cube fixed
  const solved = 'UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB';
  const C = {};
  for (let f = 0; f < 6; f++) { const ctr = 9 * f + 4; C[solved[sigma[ctr]]] = solved[ctr]; }
  return { sigma, C };
}

function transform(s, sig, C) {
  let out = '';
  for (let i = 0; i < 54; i++) out += C[s[sig[i]]];
  return out;
}

function buildRotations() {
  const rx = ([x, y, z]) => [x, z, -y];
  const rz = ([x, y, z]) => [-y, x, z];
  const m18 = [];
  for (let f = 0; f < 6; f++) for (let p = 0; p < 3; p++) { const c = new Cube(); for (let k = 0; k <= p; k++) c.cornerMultiply(BASIC[f]).edgeMultiply(BASIC[f]); m18.push(c); }
  const solved = 'UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB';
  const mulMove = (cube, face) => cube.clone().cornerMultiply(BASIC[face]).edgeMultiply(BASIC[face]);
  const out = [];
  for (const rot of [rx, rz]) {
    const { sigma, C } = rotationPerm(rot);
    // move map: transform(solved * m) == solved * map[m]
    const map = [];
    for (let m = 0; m < 18; m++) {
      let c2 = new Cube();
      for (let k = 0; k <= m % 3; k++) c2 = mulMove(c2, (m / 3) | 0);
      const a = transform(c2.toFacelets(), sigma, C);
      for (let g = 0; g < 18; g++) {
        if (m18[g].toFacelets() === a) { map[g] = m; break; }
      }
    }
    if (map.length !== 18 || map.includes(undefined)) throw new Error('rotation map invalid');
    out.push({ sigma, C, map });
  }
  return out;
}
export const ROTATIONS = buildRotations();

export function rotateFacelets(s, r) {
  return transform(s, r.sigma, r.C);
}
export function mapMovesBack(moves, r) {
  // solution of the transformed cube -> solution of the original
  return moves.map((m) => r.map[m]);
}

// ---------------------------------------------------------------- the search

const dist1 = (flip, twist, slice) => Math.max(T.sliceFlip[N_SLICE1 * flip + slice], T.sliceTwist[N_SLICE1 * twist + slice]);
const dist2 = (urtodf, urftodlf, frtobr, parity) =>
  Math.max(T.sliceURtoDFParity[(N_SLICE2 * urtodf + frtobr) * 2 + parity], T.sliceURFtoDLFParity[(N_SLICE2 * urftodlf + frtobr) * 2 + parity]);

const path = new Int8Array(64);
let spent = 0;
let stop = false;
let NODES = Infinity;

function phase2(depth, togo, urtodf, urftodlf, frtobr, parity, last) {
  if (++spent > NODES) {
    stop = true;
    return false;
  }
  if (togo === 0) return dist2(urtodf, urftodlf, frtobr, parity) === 0;
  if (dist2(urtodf, urftodlf, frtobr, parity) > togo) return false;
  const next = NEXT2[last];
  for (let k = 0; k < next.length; k++) {
    const m = next[k];
    path[depth] = m;
    if (phase2(depth + 1, togo - 1, T.URtoDF[urtodf * 18 + m], T.URFtoDLF[urftodlf * 18 + m], T.FRtoBR[frtobr * 18 + m], PARITY_MOVE[parity][m], (m / 3) | 0)) return true;
    if (stop) return false;
  }
  return false;
}

function startPhase2(d1, cube, bestLenRef) {
  let urftodlf = COORD.URFtoDLF.get(cube);
  let frtobr = bestLenRef.fr0;
  let parity = bestLenRef.par0;
  let urtoul = bestLenRef.ul0;
  let ubtodf = bestLenRef.df0;
  for (let i = 0; i < d1; i++) {
    const m = path[i];
    urftodlf = T.URFtoDLF[urftodlf * 18 + m];
    frtobr = T.FRtoBR[frtobr * 18 + m];
    parity = PARITY_MOVE[parity][m];
    urtoul = T.URtoUL[urtoul * 18 + m];
    ubtodf = T.UBtoDF[ubtodf * 18 + m];
  }
  const urtodf = T.merge[urtoul * 336 + ubtodf];
  const last = d1 === 0 ? 6 : (path[d1 - 1] / 3) | 0;
  const d2min = dist2(urtodf, urftodlf, frtobr, parity);
  for (let d2 = d2min; d1 + d2 < bestLenRef.len && d2 <= 16; d2++) {
    if (phase2(d1, d2, urtodf, urftodlf, frtobr, parity, last)) {
      bestLenRef.best = Array.from(path.subarray(0, d1 + d2));
      bestLenRef.len = d1 + d2;
      return;
    }
    if (stop) return;
  }
}

function phase1(depth, togo, flip, twist, slice, last, cube, ref) {
  if (++spent > NODES) {
    stop = true;
    return;
  }
  if (togo === 0) {
    if (dist1(flip, twist, slice) === 0 && (depth === 0 || !IN_MOVES2[path[depth - 1]])) startPhase2(depth, cube, ref);
    return;
  }
  if (dist1(flip, twist, slice) > togo) return;
  const next = NEXT1[last];
  for (let k = 0; k < next.length; k++) {
    const m = next[k];
    path[depth] = m;
    phase1(depth + 1, togo - 1, T.flip[flip * 18 + m], T.twist[twist * 18 + m], T.slice1[slice * 18 + m], (m / 3) | 0, cube, ref);
    if (stop) return;
  }
}

/**
 * Best solution of `cube` the search finds within `nodes` nodes: phase-1 depths `d1start..cap`, skipping depths
 * that cannot beat `targetLen` (callers pass their current best length + 1). Returns {moves, nodes, d1done}:
 * d1done is the highest phase-1 depth fully explored before the budget ran out (caller resumes from d1done + 1);
 * exhausted is true when every depth up to the cap completed inside the budget.
 */
export function solveAxis(cube, nodes, cap, targetLen = 23, d1start = 0) {
  NODES = nodes;
  stop = false;
  spent = 0;
  const ref = { best: null, len: targetLen, fr0: COORD.FRtoBR.get(cube), par0: 0, ul0: COORD.URtoUL.get(cube), df0: COORD.UBtoDF.get(cube) };
  const cp = cube.cp;
  let par = 0;
  for (let i = 7; i >= 1; i--) for (let j = i - 1; j >= 0; j--) if (cp[j] > cp[i]) par++;
  ref.par0 = par % 2;
  const flip0 = COORD.flip.get(cube);
  const twist0 = COORD.twist.get(cube);
  const slice0 = (ref.fr0 / 24) | 0;
  let d1done = d1start - 1;
  const d1max = Math.min(cap, targetLen - 1);
  for (let d1 = d1start; d1 <= d1max && !stop; d1++) {
    phase1(0, d1, flip0, twist0, slice0, 6, cube, ref);
    if (!stop) d1done = d1;
  }
  return { moves: ref.best, nodes: spent, d1done, exhausted: d1done >= d1max };
}
