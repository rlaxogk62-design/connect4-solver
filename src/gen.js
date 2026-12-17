// Opening-book generator. Positions where "you" are to move, you play the best move,
// your opponent may answer anything: tree A (you first) from ply 0, tree B (you second) from ply 1.
// Every child of every such position up to MAXPLY gets an exact score. Resumable via book.txt.
const { Worker, isMainThread, parentPort } = require('worker_threads');
const fs = require('fs');
const path = require('path');
const C4 = require('./engine.js');

if (!isMainThread) {
  parentPort.on('message', seq => {
    const t0 = Date.now();
    C4.setPos(seq);
    const s = C4.solve();
    parentPort.postMessage({ seq, score: s, ms: Date.now() - t0 });
  });
  return;
}

const MAXPLY = +(process.argv[2] || 7);
const NW = +(process.argv[3] || 15);
const BOOK = path.join(__dirname, 'book.txt');
const LOG = path.join(__dirname, 'gen.log');
const ORDER = [3, 2, 4, 1, 5, 0, 6];
const mirror = s => [...s].map(c => String(8 - +c)).join('');
function ckey(seq) { C4.setPos(seq); const a = C4.key(); C4.setPos(mirror(seq)); const b = C4.key(); return Math.min(a, b); }
const log = m => { const line = new Date().toISOString().slice(11, 19) + ' ' + m; fs.appendFileSync(LOG, line + '\n'); };

const results = new Map(); // canonical key -> score
if (fs.existsSync(BOOK)) for (const l of fs.readFileSync(BOOK, 'utf8').split('\n')) {
  const [s, v] = l.trim().split(' '); if (s) results.set(ckey(s), +v);
}
log(`start MAXPLY=${MAXPLY} workers=${NW} loaded=${results.size}`);

const workers = [];
function runJobs(seqs) {
  return new Promise(resolve => {
    let next = 0, done = 0;
    if (!seqs.length) return resolve();
    const feed = w => { if (next < seqs.length) w.postMessage(seqs[next++]); };
    for (const w of workers) {
      w.removeAllListeners('message');
      w.on('message', ({ seq, score, ms }) => {
        results.set(ckey(seq), score);
        fs.appendFileSync(BOOK, `${seq} ${score}\n`);
        done++;
        if (ms > 20000 || done % 200 === 0 || done === seqs.length) log(`  ${done}/${seqs.length} ${seq}=${score} ${ms}ms`);
        if (done === seqs.length) resolve(); else feed(w);
      });
      feed(w);
    }
  });
}

(async () => {
  for (let i = 0; i < NW; i++) workers.push(new Worker(__filename));
  const frontier = Array.from({ length: MAXPLY + 3 }, () => new Map()); // ply -> ckey -> seq
  const TREES = process.argv[4] || 'AB';
  if (TREES.includes('B')) frontier[1] = new Map(['1', '2', '3', '4', '5', '6', '7'].map(s => [ckey(s), s]));
  // ply 0: center is the known best first move
  if (TREES.includes('A')) for (let r = 1; r <= 7; r++) frontier[2].set(ckey('4' + r), '4' + r);

  for (let ply = 1; ply <= MAXPLY; ply++) {
    const positions = [...frontier[ply].values()];
    const jobs = new Map();
    for (const p of positions) {
      C4.setPos(p);
      for (let c = 0; c < 7; c++) {
        if (!C4.canPlay(c) || C4.isWinningCol(c)) continue;
        const ch = p + (c + 1), k = ckey(ch);
        if (!results.has(k) && !jobs.has(k)) jobs.set(k, ch);
        C4.setPos(p);
      }
    }
    log(`ply ${ply}: ${positions.length} positions, ${jobs.size} new solves`);
    await runJobs([...jobs.values()]);
    if (ply + 2 > MAXPLY) continue;
    for (const p of positions) {
      // best move for the side to move
      C4.setPos(p);
      let best = -1, bs = -99;
      for (const c of ORDER) {
        if (!C4.canPlay(c)) continue;
        let s;
        // child scores are from the opponent's side: negate to get the mover's score
        if (C4.isWinningCol(c)) s = 99; else s = -results.get(ckey(p + (c + 1)));
        C4.setPos(p);
        if (s > bs) { bs = s; best = c; }
      }
      if (bs === 99) continue; // game ends with our move
      const q = p + (best + 1);
      for (let r = 1; r <= 7; r++) {
        const s2 = q + r;
        if (!C4.setPos(s2)) continue; // column full or opponent wins at once
        if (s2.length >= 42) continue;
        frontier[ply + 2].set(ckey(s2), s2);
      }
    }
  }
  log('done');
  for (const w of workers) w.terminate();
})();
