// Connect 4 (7x6) perfect solver — bitboard negamax after Pascal Pons' design,
// with 49-bit boards split into two 32-bit words (lo = columns 0-3, hi = columns 4-6).
// Score: positive = side to move wins; win with own k-th stone gives 22 - k. 0 = draw.
'use strict';
const W = 7, H = 6, H1 = 7;
const MIN_SCORE = -(W * H) / 2 + 3, MAX_SCORE = (W * H + 1) / 2 - 3; // -18, 18
const LOM = 0x0FFFFFFF, HIM = 0x1FFFFF;
const BOT_LO = 1 | 1 << 7 | 1 << 14 | 1 << 21, BOT_HI = 1 | 1 << 7 | 1 << 14;
const BRD_LO = BOT_LO * 63, BRD_HI = BOT_HI * 63;
const COL_LO = [], COL_HI = [], TOP_LO = [], TOP_HI = [];
for (let c = 0; c < W; c++) {
  const s = (c < 4 ? c : c - 4) * 7;
  COL_LO[c] = c < 4 ? 63 << s : 0; COL_HI[c] = c < 4 ? 0 : 63 << s;
  TOP_LO[c] = c < 4 ? 32 << s : 0; TOP_HI[c] = c < 4 ? 0 : 32 << s;
}
const ORDER = [3, 2, 4, 1, 5, 0, 6];

// position state (side to move = "cur")
let cL = 0, cH = 0, mL = 0, mH = 0, moves = 0;
let nodes = 0;
// result registers for 49-bit ops
let RL = 0, RH = 0;

function popc(x) { x -= (x >>> 1) & 0x55555555; x = (x & 0x33333333) + ((x >>> 2) & 0x33333333); return (((x + (x >>> 4)) & 0x0F0F0F0F) * 0x01010101) >>> 24; }

// winning cells (empty, on board) that would complete 4 for stones (pL,pH) given mask (xL,xH)
function winCells(pL, pH, xL, xH) {
  let rL, rH, aL, aH, bL, bH, tL, tH;
  // vertical: p<<1 & p<<2 & p<<3
  rL = (pL << 1) & (pL << 2) & (pL << 3) & LOM;
  rH = (((pH << 1) | (pL >>> 27)) & ((pH << 2) | (pL >>> 26)) & ((pH << 3) | (pL >>> 25))) & HIM;
  for (let d = 6; d <= 8; d++) {
    const d2 = 2 * d, d3 = 3 * d;
    // p<<d & p<<2d
    aL = (pL << d) & (pL << d2) & LOM;
    aH = (((pH << d) | (pL >>> (28 - d))) & ((pH << d2) | (pL >>> (28 - d2)))) & HIM;
    // & p<<3d
    tL = (pL << d3) & LOM; tH = ((pH << d3) | (pL >>> (28 - d3))) & HIM;
    rL |= aL & tL; rH |= aH & tH;
    // & p>>d
    tL = ((pL >>> d) | (pH << (28 - d))) & LOM; tH = pH >>> d;
    rL |= aL & tL; rH |= aH & tH;
    // p>>d & p>>2d
    bL = ((pL >>> d) | (pH << (28 - d))) & ((pL >>> d2) | (pH << (28 - d2))) & LOM;
    bH = (pH >>> d) & (pH >>> d2);
    // & p<<d
    tL = (pL << d) & LOM; tH = ((pH << d) | (pL >>> (28 - d))) & HIM;
    rL |= bL & tL; rH |= bH & tH;
    // & p>>3d
    tL = ((pL >>> d3) | (pH << (28 - d3))) & LOM; tH = pH >>> d3;
    rL |= bL & tL; rH |= bH & tH;
  }
  RL = rL & (BRD_LO ^ xL); RH = rH & (BRD_HI ^ xH);
}

function canPlay(c) { return ((mL & TOP_LO[c]) | (mH & TOP_HI[c])) === 0; }
function playCol(c) {
  const bL = ((mL + BOT_LO) & COL_LO[c]), bH = ((mH + BOT_HI) & COL_HI[c]);
  cL ^= mL; cH ^= mH; mL |= bL; mH |= bH; moves++;
}
function isWinningCol(c) {
  winCells(cL, cH, mL, mH);
  const pL = (mL + BOT_LO) & BRD_LO, pH = (mH + BOT_HI) & BRD_HI;
  return ((RL & pL & COL_LO[c]) | (RH & pH & COL_HI[c])) !== 0;
}
function canWinNext() {
  winCells(cL, cH, mL, mH);
  return ((RL & (mL + BOT_LO) & BRD_LO) | (RH & (mH + BOT_HI) & BRD_HI)) !== 0;
}

// transposition table
function nextPrime(n) { for (;; n++) { let p = true; for (let i = 2; i * i <= n; i++) if (n % i === 0) { p = false; break; } if (p) return n; } }
const TSIZE = nextPrime(1 << 23);
const tKey = new Uint32Array(TSIZE), tVal = new Uint8Array(TSIZE);
function key() { return (cL + mL) + (cH + mH) * 268435456; }
function ttGet(k) { const i = k % TSIZE; return tKey[i] === (k >>> 0) ? tVal[i] : 0; }
function ttPut(k, v) { const i = k % TSIZE; tKey[i] = k >>> 0; tVal[i] = v; }
function ttReset() { tKey.fill(0); tVal.fill(0); }

// opening book: map from key -> score (optional)
let BOOK = null, BOOKMAX = 0;

const sortL = [], sortH = [], sortS = [];
for (let d = 0; d <= W * H; d++) { sortL.push(new Int32Array(W)); sortH.push(new Int32Array(W)); sortS.push(new Int32Array(W)); }

function negamax(alpha, beta) {
  nodes++;
  // possible non-losing moves
  let pL = (mL + BOT_LO) & BRD_LO, pH = (mH + BOT_HI) & BRD_HI;
  winCells(cL ^ mL, cH ^ mH, mL, mH);
  const oL = RL, oH = RH;
  let fL = pL & oL, fH = pH & oH;
  if (fL | fH) {
    if ((fL && fH) || (fL & (fL - 1)) || (fH & (fH - 1))) return -((W * H - moves) >> 1);
    pL = fL; pH = fH;
  }
  // avoid playing directly below an opponent's winning cell: ~(opp >> 1)
  pL &= ~(((oL >>> 1) | (oH << 27)) & LOM);
  pH &= ~(oH >>> 1);
  if ((pL | pH) === 0) return -((W * H - moves) >> 1);
  if (moves >= W * H - 2) return 0;

  let min = -((W * H - 2 - moves) >> 1);
  if (alpha < min) { alpha = min; if (alpha >= beta) return alpha; }
  let max = (W * H - 1 - moves) >> 1;
  const k = key();
  const v = ttGet(k);
  if (v) {
    if (v > MAX_SCORE - MIN_SCORE + 1) {
      min = v + 2 * MIN_SCORE - MAX_SCORE - 2;
      if (alpha < min) { alpha = min; if (alpha >= beta) return alpha; }
    } else {
      max = v + MIN_SCORE - 1;
      if (beta > max) { beta = max; if (alpha >= beta) return beta; }
    }
  }
  if (BOOK !== null && moves <= BOOKMAX) { const b = BOOK.get(k); if (b !== undefined) return b; }

  // sort moves by number of winning cells they create
  const SL = sortL[moves], SH = sortH[moves], SS = sortS[moves];
  let n = 0;
  for (let i = W - 1; i >= 0; i--) {
    const c = ORDER[i];
    const vL = pL & COL_LO[c], vH = pH & COL_HI[c];
    if (vL | vH) {
      winCells(cL | vL, cH | vH, mL, mH);
      const s = popc(RL) + popc(RH);
      let j = n++;
      for (; j && SS[j - 1] > s; j--) { SL[j] = SL[j - 1]; SH[j] = SH[j - 1]; SS[j] = SS[j - 1]; }
      SL[j] = vL; SH[j] = vH; SS[j] = s;
    }
  }
  const sL = cL, sH = cH, smL = mL, smH = mH;
  while (n) {
    n--;
    const vL = SL[n], vH = SH[n];
    cL = sL ^ smL; cH = sH ^ smH; mL = smL | vL; mH = smH | vH; moves++;
    const score = -negamax(-beta, -alpha);
    cL = sL; cH = sH; mL = smL; mH = smH; moves--;
    if (score >= beta) { ttPut(k, score + MAX_SCORE - 2 * MIN_SCORE + 2); return score; }
    if (score > alpha) alpha = score;
  }
  ttPut(k, alpha - MIN_SCORE + 1);
  return alpha;
}

function solve() {
  if (canWinNext()) return (W * H + 1 - moves) >> 1;
  let min = -((W * H - moves) >> 1), max = (W * H + 1 - moves) >> 1;
  while (min < max) {
    let med = min + Math.trunc((max - min) / 2);
    if (med <= 0 && Math.trunc(min / 2) < med) med = Math.trunc(min / 2);
    else if (med >= 0 && Math.trunc(max / 2) > med) med = Math.trunc(max / 2);
    const r = negamax(med, med + 1);
    if (r <= med) max = r; else min = r;
  }
  return min;
}

// win (1) / draw (0) / loss (-1) for the side to move — much cheaper than the exact score
function solveWeak() {
  if (canWinNext()) return 1;
  const r = negamax(-1, 1);
  return r > 0 ? 1 : r < 0 ? -1 : 0;
}

// set position from a move string of 1-based columns ("4453"); returns false if illegal or already won
function setPos(seq) {
  cL = cH = mL = mH = moves = 0;
  for (const ch of seq) {
    const c = ch.charCodeAt(0) - 49;
    if (c < 0 || c >= W || !canPlay(c) || isWinningCol(c)) return false;
    playCol(c);
  }
  return true;
}

// score of every column for the side to move (null = full)
function analyze(seq, onCol) {
  setPos(seq);
  const out = Array(W).fill(null);
  for (const c of ORDER) {
    if (!canPlay(c)) { if (onCol) onCol(c, null); continue; }
    let s;
    if (isWinningCol(c)) s = (W * H + 1 - moves) >> 1;
    else {
      const sL = cL, sH = cH, smL = mL, smH = mH;
      playCol(c);
      const b = BOOK !== null ? BOOK.get(key()) : undefined;
      s = b !== undefined ? -b : -solve();
      cL = sL; cH = sH; mL = smL; mH = smH; moves--;
    }
    out[c] = s;
    if (onCol) onCol(c, s);
  }
  return out;
}

// load book lines "seq score" (both mirror orientations are stored)
function loadBook(text) {
  BOOK = new Map(); BOOKMAX = 0;
  for (const l of text.split(/[\n;]/)) {
    const i = l.indexOf(' '); if (i < 1) continue;
    const seq = l.slice(0, i), v = +l.slice(i + 1);
    const mir = [...seq].map(c => String(8 - +c)).join('');
    if (setPos(seq)) BOOK.set(key(), v);
    if (setPos(mir)) BOOK.set(key(), v);
    if (seq.length > BOOKMAX) BOOKMAX = seq.length;
  }
  setPos('');
  return BOOK.size;
}

// win/draw/loss of every column for the side to move (null = full)
function analyzeWeak(seq, onCol) {
  setPos(seq);
  const out = [];
  for (let c = 0; c < W; c++) {
    if (!canPlay(c)) { out.push(null); continue; }
    let s;
    if (isWinningCol(c)) s = 1;
    else {
      const sL = cL, sH = cH, smL = mL, smH = mH;
      playCol(c); s = -solveWeak();
      cL = sL; cH = sH; mL = smL; mH = smH; moves--;
    }
    out.push(s);
    if (onCol) onCol(c, s);
  }
  return out;
}

const C4 = { W, H, setPos, solve, solveWeak, analyze, analyzeWeak, canPlay, playCol, isWinningCol, key, ttReset,
  get moves() { return moves; }, get nodes() { return nodes; }, set nodes(v) { nodes = v; },
  loadBook };
if (typeof module !== 'undefined') module.exports = C4;
