// correctness check vs plain minimax on late positions, then timing by depth
const C4 = require('./engine.js');
const W = 7, H = 6;
function brute(b, h, moves) {
  // b[c][r] = 0 empty, 1/2 ; player to move = moves%2+1
  const me = moves % 2 + 1;
  for (let c = 0; c < W; c++) if (h[c] < H && wins(b, c, h[c], me)) return (W * H + 1 - moves) >> 1;
  if (moves === W * H) return 0;
  let best = -99, any = false;
  for (let c = 0; c < W; c++) if (h[c] < H) {
    any = true; b[c][h[c]++] = me;
    const s = -brute(b, h, moves + 1);
    b[c][--h[c]] = 0;
    if (s > best) best = s;
  }
  return any ? best : 0;
}
function wins(b, c, r, p) {
  for (const [dc, dr] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
    let n = 1;
    for (const s of [1, -1]) { let x = c + dc * s, y = r + dr * s; while (x >= 0 && x < W && y >= 0 && y < H && b[x][y] === p) { n++; x += dc * s; y += dr * s; } }
    if (n >= 4) return true;
  }
  return false;
}
function randomSeq(n) {
  for (;;) {
    const b = Array.from({ length: W }, () => Array(H).fill(0)), h = Array(W).fill(0);
    let seq = '', ok = true;
    for (let m = 0; m < n; m++) {
      const cs = []; for (let c = 0; c < W; c++) if (h[c] < H) cs.push(c);
      const c = cs[Math.floor(Math.random() * cs.length)], p = m % 2 + 1;
      if (wins(b, c, h[c], p)) { ok = false; break; }
      b[c][h[c]++] = p; seq += c + 1;
    }
    if (ok) return { seq, b, h };
  }
}
let bad = 0;
const mode = process.argv[2] || 'check';
if (mode === 'check') {
  for (let t = 0; t < 300; t++) {
    const n = 28 + Math.floor(Math.random() * 8);
    const { seq, b, h } = randomSeq(n);
    const ref = brute(b, h, n);
    C4.setPos(seq); const s = C4.solve();
    if (s !== ref) { bad++; console.log('MISMATCH', seq, s, ref); }
    // also check analyze consistency: max of children == solve
    const a = C4.analyze(seq).filter(x => x !== null);
    if (Math.max(...a) !== ref) { bad++; console.log('ANALYZE MISMATCH', seq, a, ref); }
  }
  console.log('checked, mismatches:', bad);
} else {
  const depth = +process.argv[3];
  for (let t = 0; t < 5; t++) {
    const { seq } = randomSeq(depth);
    C4.ttReset(); C4.nodes = 0;
    const t0 = Date.now(); const a = C4.analyze(seq);
    console.log(depth, seq, JSON.stringify(a), (Date.now() - t0) + 'ms', C4.nodes + ' nodes');
  }
}
