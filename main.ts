// Rubik's Cube two-phase solver (Kociemba method), implemented from scratch.
// Node 22, zero dependencies. Deterministic: every budget is a node count.
// No clock, no randomness, no I/O except reading cube inputs / writing solutions.
import * as fs from "node:fs";
import * as path from "node:path";

// ---------- moves ----------
const FACE_NAMES = ["U", "R", "F", "D", "L", "B"];
const MOVE_NAMES: string[] = [];
for (let f = 0; f < 6; f++) MOVE_NAMES.push(FACE_NAMES[f], FACE_NAMES[f] + "2", FACE_NAMES[f] + "'");
const OPP_FACE = [3, 4, 5, 0, 1, 2];
// G1 moves (phase 2): U,U2,U',D,D2,D',R2,L2,F2,B2
const G1 = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16];

// Base clockwise quarter turns. Tables map destination position -> source position.
// Corners: URF=0 UFL=1 ULB=2 UBR=3 DFR=4 DLF=5 DBL=6 DRB=7
// Edges: UR=0 UF=1 UL=2 UB=3 DR=4 DF=5 DL=6 DB=7 FR=8 FL=9 BL=10 BR=11
const BASE_CP: number[][] = [
  [3, 0, 1, 2, 4, 5, 6, 7], // U
  [4, 1, 2, 0, 7, 5, 6, 3], // R
  [1, 5, 2, 3, 0, 4, 6, 7], // F
  [0, 1, 2, 3, 5, 6, 7, 4], // D
  [0, 2, 6, 3, 4, 1, 5, 7], // L
  [0, 1, 3, 7, 4, 5, 2, 6], // B
];
const BASE_CO: number[][] = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [2, 0, 0, 1, 1, 0, 0, 2],
  [1, 2, 0, 0, 2, 1, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0],
  [0, 1, 2, 0, 0, 2, 1, 0],
  [0, 0, 1, 2, 0, 0, 2, 1],
];
const BASE_EP: number[][] = [
  [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], // U
  [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], // R
  [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], // F
  [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], // D
  [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], // L
  [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], // B
];
const BASE_EO: number[][] = [
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1],
];

// Compose "apply a, then b": c.cp[i] = a.cp[b.cp[i]], etc.
function compCp(a: number[], b: number[]): number[] {
  const c = new Array<number>(8);
  for (let i = 0; i < 8; i++) c[i] = a[b[i]];
  return c;
}
function compCo(aCp: number[], aCo: number[], bCp: number[], bCo: number[]): number[] {
  const c = new Array<number>(8);
  for (let i = 0; i < 8; i++) c[i] = (aCo[bCp[i]] + bCo[i]) % 3;
  return c;
}
function compEp(a: number[], b: number[]): number[] {
  const c = new Array<number>(12);
  for (let i = 0; i < 12; i++) c[i] = a[b[i]];
  return c;
}
function compEo(aEp: number[], aEo: number[], bEp: number[], bEo: number[]): number[] {
  const c = new Array<number>(12);
  for (let i = 0; i < 12; i++) c[i] = aEo[bEp[i]] ^ bEo[i];
  return c;
}

// 18 moves, index = face*3 + power (0 = 90 deg cw, 1 = 180, 2 = 270 cw).
const MCP: number[][] = [];
const MCO: number[][] = [];
const MEP: number[][] = [];
const MEO: number[][] = [];
for (let f = 0; f < 6; f++) {
  let cp = BASE_CP[f].slice();
  let co = BASE_CO[f].slice();
  let ep = BASE_EP[f].slice();
  let eo = BASE_EO[f].slice();
  for (let p = 0; p < 3; p++) {
    MCP.push(cp);
    MCO.push(co);
    MEP.push(ep);
    MEO.push(eo);
    const ncp = compCp(cp, BASE_CP[f]);
    const nco = compCo(cp, co, BASE_CP[f], BASE_CO[f]);
    const nep = compEp(ep, BASE_EP[f]);
    const neo = compEo(ep, eo, BASE_EP[f], BASE_EO[f]);
    cp = ncp;
    co = nco;
    ep = nep;
    eo = neo;
  }
}

type Cube = [number[], number[], number[], number[]];
const ID_CP = [0, 1, 2, 3, 4, 5, 6, 7];
const ID_EP = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const ZERO_CO = [0, 0, 0, 0, 0, 0, 0, 0];
const ZERO_EO = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

function applyMove(c: Cube, m: number): Cube {
  const cp = c[0];
  const co = c[1];
  const ep = c[2];
  const eo = c[3];
  const mcp = MCP[m];
  const mco = MCO[m];
  const mep = MEP[m];
  const meo = MEO[m];
  const ncp = new Array<number>(8);
  const nco = new Array<number>(8);
  const nep = new Array<number>(12);
  const neo = new Array<number>(12);
  for (let i = 0; i < 8; i++) {
    ncp[i] = cp[mcp[i]];
    nco[i] = (co[mcp[i]] + mco[i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    nep[i] = ep[mep[i]];
    neo[i] = eo[mep[i]] ^ meo[i];
  }
  return [ncp, nco, nep, neo];
}

// ---------- facelet <-> cubie ----------
// Facelet order: U 0-8, R 9-17, F 18-26, D 27-35, L 36-44, B 45-53.
const CORNER_FACELET: number[][] = [
  [8, 9, 20], // URF
  [6, 18, 38], // UFL
  [0, 36, 47], // ULB
  [2, 45, 11], // UBR
  [29, 26, 15], // DFR
  [27, 44, 24], // DLF
  [33, 53, 42], // DBL
  [35, 17, 51], // DRB
];
const EDGE_FACELET: number[][] = [
  [5, 10], // UR
  [7, 19], // UF
  [3, 37], // UL
  [1, 46], // UB
  [32, 16], // DR
  [28, 25], // DF
  [30, 43], // DL
  [34, 52], // DB
  [23, 12], // FR
  [21, 41], // FL
  [50, 39], // BL
  [48, 14], // BR
];
const CORNER_COLOR = ["URF", "UFL", "ULB", "UBR", "DFR", "DLF", "DBL", "DRB"];
const EDGE_COLOR = ["UR", "UF", "UL", "UB", "DR", "DF", "DL", "DB", "FR", "FL", "BL", "BR"];

function parseFacelet(s: string): Cube {
  const cp = new Array<number>(8);
  const co = new Array<number>(8);
  const ep = new Array<number>(12);
  const eo = new Array<number>(12);
  for (let i = 0; i < 8; i++) {
    const f0 = s[CORNER_FACELET[i][0]];
    const f1 = s[CORNER_FACELET[i][1]];
    const f2 = s[CORNER_FACELET[i][2]];
    let j = 0;
    for (; j < 8; j++) {
      const cc = CORNER_COLOR[j];
      if (
        (cc[0] === f0 || cc[0] === f1 || cc[0] === f2) &&
        (cc[1] === f0 || cc[1] === f1 || cc[1] === f2) &&
        (cc[2] === f0 || cc[2] === f1 || cc[2] === f2)
      )
        break;
    }
    cp[i] = j;
    co[i] = f0 === "U" || f0 === "D" ? 0 : f1 === "U" || f1 === "D" ? 1 : 2;
  }
  for (let i = 0; i < 12; i++) {
    const f0 = s[EDGE_FACELET[i][0]];
    const f1 = s[EDGE_FACELET[i][1]];
    let j = 0;
    for (; j < 12; j++) {
      const ec = EDGE_COLOR[j];
      if ((ec[0] === f0 && ec[1] === f1) || (ec[0] === f1 && ec[1] === f0)) break;
    }
    ep[i] = j;
    eo[i] = f0 === EDGE_COLOR[j][0] ? 0 : 1;
  }
  return [cp, co, ep, eo];
}

// ---------- coordinates ----------
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
const COMB: number[][] = [];
for (let n = 0; n <= 12; n++) {
  COMB.push([]);
  for (let k = 0; k <= 12; k++) COMB[n].push(0);
  COMB[n][0] = 1;
  for (let k = 1; k <= n; k++) COMB[n][k] = COMB[n - 1][k - 1] + COMB[n - 1][k];
}
function Cnk(n: number, k: number): number {
  if (k < 0 || k > n || n < 0) return 0;
  return COMB[n][k];
}
function permRank(p: number[]): number {
  let r = 0;
  const n = p.length;
  for (let i = 0; i < n; i++) {
    let c = 0;
    for (let j = i + 1; j < n; j++) if (p[j] < p[i]) c++;
    r += c * FACT[n - 1 - i];
  }
  return r;
}
function permUnrank(r: number, n: number): number[] {
  const avail: number[] = [];
  for (let i = 0; i < n; i++) avail.push(i);
  const p = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const idx = Math.floor(r / f);
    r -= idx * f;
    p[i] = avail.splice(idx, 1)[0];
  }
  return p;
}
function twistOf(co: number[]): number {
  let t = 0;
  for (let i = 6; i >= 0; i--) t = t * 3 + co[i];
  return t;
}
function coFromTwist(t: number): number[] {
  const co = new Array<number>(8).fill(0);
  let s = 0;
  for (let i = 0; i < 7; i++) {
    co[i] = t % 3;
    t = Math.floor(t / 3);
    s += co[i];
  }
  co[7] = (3 - (s % 3)) % 3;
  return co;
}
function flipOf(eo: number[]): number {
  let f = 0;
  for (let i = 10; i >= 0; i--) f = f * 2 + eo[i];
  return f;
}
function eoFromFlip(f: number): number[] {
  const eo = new Array<number>(12).fill(0);
  let s = 0;
  for (let i = 0; i < 11; i++) {
    eo[i] = f % 2;
    f = Math.floor(f / 2);
    s += eo[i];
  }
  eo[11] = s % 2;
  return eo;
}
function sliceCombOf(ep: number[]): number {
  const pos: number[] = [];
  for (let i = 0; i < 12; i++) if (ep[i] >= 8) pos.push(i);
  // Solved state (slice edges at positions 8..11) must be coordinate 0.
  return 494 - (Cnk(pos[0], 1) + Cnk(pos[1], 2) + Cnk(pos[2], 3) + Cnk(pos[3], 4));
}
function epFromSliceComb(c: number): number[] {
  const pos = new Array<number>(4);
  let rem = 494 - c;
  for (let k = 3; k >= 0; k--) {
    let x = k;
    while (Cnk(x + 1, k + 1) <= rem) x++;
    pos[k] = x;
    rem -= Cnk(x, k + 1);
  }
  const ep = new Array<number>(12);
  let ud = 0;
  for (let i = 0; i < 12; i++) {
    const si = pos.indexOf(i);
    ep[i] = si >= 0 ? 8 + si : ud++;
  }
  return ep;
}
function slicePermOf(ep: number[]): number {
  const arr: number[] = [];
  for (let i = 0; i < 12; i++) if (ep[i] >= 8) arr.push(ep[i] - 8);
  return permRank(arr);
}
function epFromSlicePerm(s: number): number[] {
  const perm = permUnrank(s, 4);
  const ep = ID_EP.slice();
  for (let k = 0; k < 4; k++) ep[8 + k] = 8 + perm[k];
  return ep;
}
function cornerPermOf(cp: number[]): number {
  return permRank(cp);
}
function edgePermUDOf(ep: number[]): number {
  const arr: number[] = [];
  for (let i = 0; i < 8; i++) arr.push(ep[i]);
  return permRank(arr);
}
function epFromEdgePermUD(p: number): number[] {
  const perm = permUnrank(p, 8);
  const ep = ID_EP.slice();
  for (let i = 0; i < 8; i++) ep[i] = perm[i];
  return ep;
}

// ---------- coordinate move tables (generated at startup) ----------
const TWIST_MOVE = new Uint16Array(18 * 2187);
const FLIP_MOVE = new Uint16Array(18 * 2048);
const SLICE_MOVE = new Uint16Array(18 * 495);
const SLICEPERM_MOVE = new Uint8Array(18 * 24);
const CP_MOVE = new Uint32Array(18 * 40320);
const EP_MOVE = new Uint32Array(18 * 40320);

function buildMoveTables(): void {
  for (let m = 0; m < 18; m++) {
    for (let t = 0; t < 2187; t++) {
      const r = applyMove([ID_CP.slice(), coFromTwist(t), ID_EP.slice(), ZERO_EO.slice()], m);
      TWIST_MOVE[m * 2187 + t] = twistOf(r[1]);
    }
    for (let f = 0; f < 2048; f++) {
      const r = applyMove([ID_CP.slice(), ZERO_CO.slice(), ID_EP.slice(), eoFromFlip(f)], m);
      FLIP_MOVE[m * 2048 + f] = flipOf(r[3]);
    }
    for (let c = 0; c < 495; c++) {
      const r = applyMove([ID_CP.slice(), ZERO_CO.slice(), epFromSliceComb(c), ZERO_EO.slice()], m);
      SLICE_MOVE[m * 495 + c] = sliceCombOf(r[2]);
    }
    for (let p = 0; p < 40320; p++) {
      const r = applyMove([permUnrank(p, 8), ZERO_CO.slice(), ID_EP.slice(), ZERO_EO.slice()], m);
      CP_MOVE[m * 40320 + p] = cornerPermOf(r[0]);
    }
    if (G1.indexOf(m) >= 0) {
      for (let s = 0; s < 24; s++) {
        const r = applyMove([ID_CP.slice(), ZERO_CO.slice(), epFromSlicePerm(s), ZERO_EO.slice()], m);
        SLICEPERM_MOVE[m * 24 + s] = slicePermOf(r[2]);
      }
      for (let p = 0; p < 40320; p++) {
        const r = applyMove([ID_CP.slice(), ZERO_CO.slice(), epFromEdgePermUD(p), ZERO_EO.slice()], m);
        EP_MOVE[m * 40320 + p] = edgePermUDOf(r[2]);
      }
    }
  }
}

// ---------- pruning tables (BFS at startup) ----------
const P1_TWIST = new Int8Array(495 * 2187).fill(-1);
const P1_FLIP = new Int8Array(495 * 2048).fill(-1);
const P2_CP = new Int8Array(24 * 40320).fill(-1);
const P2_EP = new Int8Array(24 * 40320).fill(-1);

function buildPruningTables(): void {
  let q: Int32Array;
  let qh: number;
  let qt: number;
  // Phase 1: (slice x twist)
  q = new Int32Array(495 * 2187);
  qh = 0;
  qt = 0;
  P1_TWIST[0] = 0;
  q[qt++] = 0;
  while (qh < qt) {
    const s = q[qh++];
    const sl = (s / 2187) | 0;
    const tw = s % 2187;
    const d = P1_TWIST[s];
    for (let m = 0; m < 18; m++) {
      const ns = SLICE_MOVE[m * 495 + sl] * 2187 + TWIST_MOVE[m * 2187 + tw];
      if (P1_TWIST[ns] < 0) {
        P1_TWIST[ns] = d + 1;
        q[qt++] = ns;
      }
    }
  }
  // Phase 1: (slice x flip)
  q = new Int32Array(495 * 2048);
  qh = 0;
  qt = 0;
  P1_FLIP[0] = 0;
  q[qt++] = 0;
  while (qh < qt) {
    const s = q[qh++];
    const sl = (s / 2048) | 0;
    const fl = s % 2048;
    const d = P1_FLIP[s];
    for (let m = 0; m < 18; m++) {
      const ns = SLICE_MOVE[m * 495 + sl] * 2048 + FLIP_MOVE[m * 2048 + fl];
      if (P1_FLIP[ns] < 0) {
        P1_FLIP[ns] = d + 1;
        q[qt++] = ns;
      }
    }
  }
  // Phase 2: (slicePerm x cornerPerm), G1 moves only
  q = new Int32Array(24 * 40320);
  qh = 0;
  qt = 0;
  P2_CP[0] = 0;
  q[qt++] = 0;
  while (qh < qt) {
    const s = q[qh++];
    const sp = (s / 40320) | 0;
    const cp = s % 40320;
    const d = P2_CP[s];
    for (let gi = 0; gi < 10; gi++) {
      const m = G1[gi];
      const ns = SLICEPERM_MOVE[m * 24 + sp] * 40320 + CP_MOVE[m * 40320 + cp];
      if (P2_CP[ns] < 0) {
        P2_CP[ns] = d + 1;
        q[qt++] = ns;
      }
    }
  }
  // Phase 2: (slicePerm x edgePermUD), G1 moves only
  q = new Int32Array(24 * 40320);
  qh = 0;
  qt = 0;
  P2_EP[0] = 0;
  q[qt++] = 0;
  while (qh < qt) {
    const s = q[qh++];
    const sp = (s / 40320) | 0;
    const ep = s % 40320;
    const d = P2_EP[s];
    for (let gi = 0; gi < 10; gi++) {
      const m = G1[gi];
      const ns = SLICEPERM_MOVE[m * 24 + sp] * 40320 + EP_MOVE[m * 40320 + ep];
      if (P2_EP[ns] < 0) {
        P2_EP[ns] = d + 1;
        q[qt++] = ns;
      }
    }
  }
}

function h1(tw: number, fl: number, sl: number): number {
  const a = P1_TWIST[sl * 2187 + tw];
  const b = P1_FLIP[sl * 2048 + fl];
  return a > b ? a : b;
}
function h2(sp: number, cp: number, ep: number): number {
  const a = P2_CP[sp * 40320 + cp];
  const b = P2_EP[sp * 40320 + ep];
  return a > b ? a : b;
}

// ---------- IDA* search (node-count budgets only; deterministic) ----------
let nodes = 0;
let nodeLimit = 150000000;
let aborted = false;
// Diagnostic: p1/p2 split of the best solution found by the last solveCube.
let dbgP1Len = 0;
let dbgP2Len = 0;
// Move iteration order for DFS (rotated between collection passes so the
// phase-1 solutions found come from different first-move families).
let MOVE_ORDER: number[] = [];
for (let i = 0; i < 18; i++) MOVE_ORDER.push(i);
function setMoveOrder(rot: number): void {
  MOVE_ORDER = [];
  for (let i = 0; i < 18; i++) MOVE_ORDER.push((i + rot) % 18);
}

// Phase 1 DFS: collect up to maxSols solutions of length in [minDepth, maxDepth].
function dfs1(
  tw: number,
  fl: number,
  sl: number,
  depth: number,
  minDepth: number,
  maxDepth: number,
  lastFace: number,
  prevFace: number,
  path: number[],
  sols: number[][],
  maxSols: number
): void {
  if (aborted || sols.length >= maxSols) return;
  nodes++;
  if (nodes > nodeLimit) {
    aborted = true;
    return;
  }
  if (tw === 0 && fl === 0 && sl === 0) {
    if (depth >= minDepth) sols.push(path.slice());
    return;
  }
  if (depth === maxDepth) return;
  if (depth + h1(tw, fl, sl) > maxDepth) return;
  for (let mi = 0; mi < 18; mi++) {
    const m = MOVE_ORDER[mi];
    const f = (m / 3) | 0;
    if (f === lastFace) continue;
    if (f === prevFace && OPP_FACE[f] === lastFace) continue;
    path.push(m);
    dfs1(
      TWIST_MOVE[m * 2187 + tw],
      FLIP_MOVE[m * 2048 + fl],
      SLICE_MOVE[m * 495 + sl],
      depth + 1,
      minDepth,
      maxDepth,
      f,
      lastFace,
      path,
      sols,
      maxSols
    );
    path.pop();
    if (aborted || sols.length >= maxSols) return;
  }
}

// Phase 2 DFS with G1 moves only; stops at first solution within maxDepth.
function dfs2(
  sp: number,
  cp: number,
  ep: number,
  depth: number,
  maxDepth: number,
  lastFace: number,
  prevFace: number,
  path: number[],
  out: { found: boolean; moves: number[] }
): void {
  if (aborted || out.found) return;
  nodes++;
  if (nodes > nodeLimit) {
    aborted = true;
    return;
  }
  if (sp === 0 && cp === 0 && ep === 0) {
    out.found = true;
    out.moves = path.slice();
    return;
  }
  if (depth === maxDepth) return;
  if (depth + h2(sp, cp, ep) > maxDepth) return;
  for (let gi = 0; gi < 10; gi++) {
    const m = G1[gi];
    const f = (m / 3) | 0;
    if (f === lastFace) continue;
    if (f === prevFace && OPP_FACE[f] === lastFace) continue;
    path.push(m);
    dfs2(
      SLICEPERM_MOVE[m * 24 + sp],
      CP_MOVE[m * 40320 + cp],
      EP_MOVE[m * 40320 + ep],
      depth + 1,
      maxDepth,
      f,
      lastFace,
      path,
      out
    );
    path.pop();
    if (aborted || out.found) return;
  }
}

// Key of the phase-2 (G1) state reached by applying p1 moves to (cp0, ep0).
// Two p1 sequences reaching the same G1 state are redundant (same optimal p2),
// so dedup by this key keeps the sample diverse.
function p1G1Key(p1: number[], cp0: number[], ep0: number[]): number {
  let cp = cp0.slice();
  let ep = ep0.slice();
  for (const m of p1) {
    const mcp = MCP[m];
    const mep = MEP[m];
    const ncp = new Array<number>(8);
    const nep = new Array<number>(12);
    for (let i = 0; i < 8; i++) ncp[i] = cp[mcp[i]];
    for (let i = 0; i < 12; i++) nep[i] = ep[mep[i]];
    cp = ncp;
    ep = nep;
  }
  return (slicePermOf(ep) * 40320 + cornerPermOf(cp)) * 40320 + edgePermUDOf(ep);
}

// Collect phase-1 solutions at exactly [minDepth, maxDepth], rotating the
// DFS move order across passes so solutions come from different families.
// Deduplicates by the reached G1 state (not by move sequence) so every
// returned solution leads to a distinct phase-2 state.
function collectP1(
  tw: number,
  fl: number,
  sl: number,
  minDepth: number,
  maxDepth: number,
  maxSols: number,
  cp0: number[],
  ep0: number[]
): number[][] {
  const sols: number[][] = [];
  const seen = new Set<number>();
  const rots = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17];
  // Collect ~2x to survive G1-state dedup.
  const perPass = Math.max(1, Math.ceil((maxSols * 2) / rots.length));
  for (const rot of rots) {
    if (aborted || sols.length >= maxSols) break;
    setMoveOrder(rot);
    const tmp: number[][] = [];
    dfs1(tw, fl, sl, 0, minDepth, maxDepth, -1, -1, [], tmp, perPass);
    for (const s of tmp) {
      const key = p1G1Key(s, cp0, ep0);
      if (!seen.has(key)) {
        seen.add(key);
        sols.push(s);
      }
    }
  }
  setMoveOrder(0);
  return sols;
}

function solveCube(facelet: string): number[] {
  const start = parseFacelet(facelet);
  const cp0 = start[0];
  const co0 = start[1];
  const ep0 = start[2];
  const eo0 = start[3];
  const tw0 = twistOf(co0);
  const fl0 = flipOf(eo0);
  const sl0 = sliceCombOf(ep0);
  nodes = 0;
  aborted = false;
  nodeLimit = 100000000;

  // Phase 1: find minimal depth, then collect diverse solutions there.
  let p1Depth = h1(tw0, fl0, sl0);
  let found = false;
  for (let d = p1Depth; d <= p1Depth + 4 && !found && !aborted; d++) {
    setMoveOrder(0);
    const probe: number[][] = [];
    dfs1(tw0, fl0, sl0, 0, 0, d, -1, -1, [], probe, 1);
    if (probe.length > 0) {
      p1Depth = d;
      found = true;
    }
  }
  // Pool phase-1 candidates across depths d0..d0+5 (collection is cheap),
  // then try phase 2 only on the most promising by predicted total.
  const pool: number[][] = [];
  if (found) {
    pool.push(...collectP1(tw0, fl0, sl0, 0, p1Depth, 5000, cp0, ep0));
    pool.push(...collectP1(tw0, fl0, sl0, p1Depth + 1, p1Depth + 1, 2500, cp0, ep0));
    pool.push(...collectP1(tw0, fl0, sl0, p1Depth + 2, p1Depth + 2, 1700, cp0, ep0));
    pool.push(...collectP1(tw0, fl0, sl0, p1Depth + 3, p1Depth + 3, 1200, cp0, ep0));
    pool.push(...collectP1(tw0, fl0, sl0, p1Depth + 4, p1Depth + 4, 700, cp0, ep0));
    pool.push(...collectP1(tw0, fl0, sl0, p1Depth + 5, p1Depth + 5, 500, cp0, ep0));
  }

  let best: number[] | null = null;
  let bestLen = 99;

  const tryP2 = (p1: number[]): void => {
    if (aborted) return;
    let c: Cube = [cp0.slice(), co0.slice(), ep0.slice(), eo0.slice()];
    for (const m of p1) c = applyMove(c, m);
    const sp = slicePermOf(c[2]);
    const cp2 = cornerPermOf(c[0]);
    const ep2 = edgePermUDOf(c[2]);
    const maxD = Math.min(20, bestLen - p1.length - 1);
    if (maxD < 0) return;
    const h = h2(sp, cp2, ep2);
    for (let dd = h; dd <= maxD && !aborted; dd++) {
      const out = { found: false, moves: [] as number[] };
      dfs2(sp, cp2, ep2, 0, dd, -1, -1, [], out);
      if (out.found) {
        const total = p1.concat(out.moves);
        if (total.length < bestLen) {
          best = total;
          bestLen = total.length;
          dbgP1Len = p1.length;
          dbgP2Len = out.moves.length;
        }
        break;
      }
    }
  };

  // Order phase-1 candidates by their phase-2 heuristic (ascending) so the
  // shortest totals are found first; stable sort keeps it deterministic.
  const p2h = (p1: number[]): number => {
    let c: Cube = [cp0.slice(), co0.slice(), ep0.slice(), eo0.slice()];
    for (const m of p1) c = applyMove(c, m);
    return h2(slicePermOf(c[2]), cornerPermOf(c[0]), edgePermUDOf(c[2]));
  };
  // Rank the whole pool by predicted total (p1 length + h2) ascending and
  // try phase 2 only on the top 3500 most promising candidates. Stable
  // sort keeps it deterministic.
  const ranked = pool
    .map((p1, i) => ({ p1, pred: p1.length + p2h(p1), i }))
    .sort((a, b) => a.pred - b.pred || a.i - b.i)
    .slice(0, 3500)
    .map((x) => x.p1);
  for (const p1 of ranked) {
    tryP2(p1);
    if (aborted || bestLen <= 18) break;
  }

  // Last-resort retry with a bigger budget if nothing was found.
  if (best === null && !aborted) {
    nodeLimit = 30000000;
    aborted = false;
    const retry: number[][] = [];
    for (let d = p1Depth; d <= p1Depth + 4 && retry.length === 0; d++) {
      dfs1(tw0, fl0, sl0, 0, 0, d, -1, -1, [], retry, 6);
    }
    for (const p1 of retry) {
      tryP2(p1);
      if (aborted || best !== null) break;
    }
  }
  return best === null ? [] : best;
}

// ---------- entry point ----------
// Usage: node main.ts [inputDir] [outputDir]
// Defaults: /input and /output. Input layout: <inputDir>/<id>/cube.txt
// (54-char facelet string, Kociemba order U,R,F,D,L,B). Output:
// <outputDir>/<id>/solution.txt with space-separated moves.
function main(): void {
  buildMoveTables();
  buildPruningTables();
  const inputDir = process.env.MAKEFUN_INPUT_DIR || process.argv[2] || process.env.INPUT_DIR || "/input";
  const outputDir = process.env.MAKEFUN_OUTPUT_DIR || process.argv[3] || process.env.OUTPUT_DIR || "/output";
  let ids: string[] = [];
  try {
    ids = fs
      .readdirSync(inputDir)
      .filter((n) => {
        try {
          return fs.statSync(path.join(inputDir, n)).isDirectory();
        } catch {
          return false;
        }
      })
      .filter((n) => /^i\d+$/.test(n))
      .sort();
  } catch {
    ids = [];
  }
  if (ids.length === 0) {
    if (fs.existsSync(path.join(inputDir, "cube.txt"))) {
      ids = ["i001"];
    } else {
      for (let k = 1; k <= 10; k++) {
        const id = "i" + String(k).padStart(3, "0");
        if (fs.existsSync(path.join(inputDir, id, "cube.txt"))) ids.push(id);
      }
    }
  }
  for (const id of ids) {
    let inFile = path.join(inputDir, id, "cube.txt");
    if (!fs.existsSync(inFile)) inFile = path.join(inputDir, "cube.txt");
    let raw = "";
    try {
      raw = fs.readFileSync(inFile, "utf8");
    } catch {
      continue;
    }
    const m = raw.match(/[URFDLB]{54}/);
    if (!m) {
      console.error("[solver] " + id + ": bad input");
      continue;
    }
    const moves = solveCube(m[0]);
    const outDir = path.join(outputDir, id);
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, "solution.txt"), moves.map((x) => MOVE_NAMES[x]).join(" "));
    console.error("[solver] " + id + ": " + moves.length + " moves (p1=" + dbgP1Len + " p2=" + dbgP2Len + "), nodes=" + nodes);
  }
}

main();
