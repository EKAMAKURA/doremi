// 点数と再生（仕様 §3〜§4、受け入れ基準 3・4）
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../src/engine.js');
const Q = require('../src/questions.js');
const T = E.T;

// 固定の問題（やさしい）: 楽器4（ミ・ソ・ド・ラ）、生活音4、和音3（ドミソ・ファラド・ソシレ）
const QS_EASY = [
  { s: 0, k: 'piano', m: [64] }, { s: 0, k: 'violin', m: [67] }, { s: 0, k: 'guitar', m: [60] }, { s: 0, k: 'flute', m: [81] },
  { s: 1, k: 'fart', m: [53] }, { s: 1, k: 'dog', m: [62] }, { s: 1, k: 'glass', m: [88] }, { s: 1, k: 'cat', m: [79] },
  { s: 2, k: 'chord', m: [60, 64, 67] }, { s: 2, k: 'chord', m: [65, 69, 72] }, { s: 2, k: 'chord', m: [67, 71, 74] },
];
const QS_HARD = QS_EASY.slice(0, 10).map((q) => Object.assign({}, q)).concat([{ s: 2, k: 'chord', m: [60, 64, 67, 70] }]);
QS_HARD[0] = { s: 0, k: 'piano', m: [61] };
const mk = (o) => Object.assign({ players: ['a', 'b'], names: { a: 'A', b: 'B' }, host: 'a', diff: 'easy', mode: 'calm', sound: 'each', qs: QS_EASY, ver: E.ENGINE_VER, createdAt: 1000 }, o || {});

test('早さボーナスの境界', () => {
  assert.equal(E.bonusOf(0), 50);
  assert.equal(E.bonusOf(20000), 0);
  assert.equal(E.bonusOf(30000), 0, '20000 を超えたら 20000');
  assert.equal(E.bonusOf(10000), 25);
  assert.equal(E.bonusOf(399), 49);
});

test('となりの音（輪）', () => {
  assert.ok(E.isNear(2, 4, 'easy') && E.isNear(5, 4, 'easy'), 'ミのとなりはレとファ');
  assert.ok(E.isNear(11, 0, 'easy') && E.isNear(2, 0, 'easy'), 'ドのとなりはシとレ');
  assert.ok(!E.isNear(4, 0, 'easy'));
  assert.ok(E.isNear(1, 0, 'hard') && E.isNear(11, 0, 'hard'), 'むずかしいは半音');
  assert.ok(!E.isNear(2, 0, 'hard'));
});

test('単音の点数: 3つの競い方', () => {
  const q = { s: 0, k: 'piano', m: [64] };
  const ans = { a: { a: [4], ms: 10000, t: 1 }, b: { a: [5], ms: 1000, t: 2 }, c: { a: [9], ms: 500, t: 3 } };
  const P = ['a', 'b', 'c', 'd'];
  let r = E.scoreQuestion(q, 'easy', 'calm', ans, P);
  assert.deepEqual([r.a.pts, r.b.pts, r.c.pts, r.d.pts], [100, 30, 0, 0]);
  assert.deepEqual([r.a.res, r.b.res, r.c.res, r.d.res], ['ok', 'near', 'ng', 'none']);
  r = E.scoreQuestion(q, 'easy', 'speed', ans, P);
  assert.deepEqual([r.a.pts, r.b.pts], [125, 30], 'ボーナスは正解だけ');
  r = E.scoreQuestion(q, 'easy', 'buzz', ans, P);
  assert.deepEqual([r.a.pts, r.b.pts], [100, 0], 'おしいは0');
});

test('早押し: 最初の正解者・同着', () => {
  const q = { s: 0, k: 'piano', m: [64] };
  const P = ['a', 'b', 'c'];
  let r = E.scoreQuestion(q, 'easy', 'buzz', { a: { a: [4], ms: 3000, t: 9 }, b: { a: [4], ms: 2000, t: 10 }, c: { a: [2], ms: 100, t: 1 } }, P);
  assert.deepEqual([r.a.pts, r.b.pts, r.c.pts], [0, 100, 0], '通信の早さではなく反応時間');
  r = E.scoreQuestion(q, 'easy', 'buzz', { a: { a: [4], ms: 2000, t: 10 }, b: { a: [4], ms: 2000, t: 9 } }, P);
  assert.equal(r.b.pts, 100, '同じ ms なら t が早い方');
  r = E.scoreQuestion(q, 'easy', 'buzz', { b: { a: [4], ms: 2000, t: 9 }, a: { a: [4], ms: 2000, t: 9 } }, P);
  assert.equal(r.a.pts, 100, 'それも同じなら pid 順');
});

test('和音の点数', () => {
  const q = { s: 2, k: 'chord', m: [60, 64, 67] }; // ド・ミ・ソ
  const P = ['a', 'b', 'c', 'd'];
  const ans = { a: { a: [0, 4, 7], ms: 0, t: 1 }, b: { a: [0, 4, 9], ms: 0, t: 1 }, c: { a: [0, 2, 9], ms: 0, t: 1 }, d: { a: [2, 5, 9], ms: 0, t: 1 } };
  let r = E.scoreQuestion(q, 'easy', 'calm', ans, P);
  assert.deepEqual([r.a.pts, r.b.pts, r.c.pts, r.d.pts], [150, 60, 0, 0], '40h+30-20w、0未満にしない');
  assert.deepEqual([r.a.res, r.b.res, r.d.res], ['ok', 'part', 'ng']);
  r = E.scoreQuestion(q, 'easy', 'speed', ans, P);
  assert.deepEqual([r.a.pts, r.b.pts], [200, 60], 'ボーナスは全部当たりだけ');
  r = E.scoreQuestion(q, 'easy', 'buzz', ans, P);
  assert.deepEqual([r.a.pts, r.b.pts], [150, 0]);
});

test('答えの形', () => {
  const q = { s: 0, k: 'piano', m: [64] }, ch = { s: 2, k: 'chord', m: [60, 64, 67] };
  assert.ok(E.cleanAnswer(q, 'easy', { a: [4], ms: 0, t: 1 }));
  assert.equal(E.cleanAnswer(q, 'easy', { a: [3], ms: 0, t: 1 }), null, 'やさしいの黒い鍵盤');
  assert.ok(E.cleanAnswer(q, 'hard', { a: [3], ms: 0, t: 1 }));
  assert.equal(E.cleanAnswer(q, 'easy', { a: [4, 5], ms: 0, t: 1 }), null);
  assert.equal(E.cleanAnswer(ch, 'easy', { a: [0, 4], ms: 0, t: 1 }), null, '和音は N 個ちょうど');
  assert.equal(E.cleanAnswer(ch, 'easy', { a: [0, 0, 4], ms: 0, t: 1 }), null, '重複');
  assert.equal(E.cleanAnswer(ch, 'easy', { a: [0, 4, 12], ms: 0, t: 1 }), null, '範囲外');
  assert.equal(E.cleanAnswer(q, 'easy', { a: [4], ms: -1, t: 1 }), null);
  assert.equal(E.cleanAnswer(q, 'easy', { a: [4], ms: 1.5, t: 1 }), null);
  assert.ok(E.cleanAnswer(q, 'easy', { a: { 0: 4 }, ms: 0, t: 1 }), 'RTDB の {0:…} の形');
  const holey = []; holey[0] = 0; holey[2] = 7; holey.length = 3;
  assert.equal(E.cleanAnswer(ch, 'easy', { a: holey, ms: 0, t: 1 }), null, '歯抜けの配列は N 個と数えない');
  assert.equal(E.cleanAnswer(ch, 'easy', { a: { 0: 0, 2: 7 }, ms: 0, t: 1 }), null, '歯抜けの {0:…, 2:…}');
  assert.equal(E.cleanAnswer(q, 'easy', { a: { 1: 4 }, ms: 0, t: 1 }), null, '0 から始まらない');
});

test('順位・称号・表彰', () => {
  const st = { P: ['a', 'b', 'c', 'd'], total: { a: 300, b: 300, c: 300, d: 100 }, correct: { a: 3, b: 2, c: 3, d: 1 } };
  const s = E.standings(st);
  assert.deepEqual(s.map((x) => x.pid + x.place), ['a1', 'c1', 'b3', 'd4']);
  assert.equal(E.titleOf(11), '絶対音感の持ち主');
  assert.equal(E.titleOf(10), '歩くチューナー'); // 90.9%
  assert.equal(E.titleOf(9), '歩くチューナー'); // 81.8%
  assert.equal(E.titleOf(8), '合唱部のエース'); // 72.7%
  assert.equal(E.titleOf(7), '合唱部のエース'); // 63.6%
  assert.equal(E.titleOf(6), 'カラオケでは主役'); // 54.5%
  assert.equal(E.titleOf(5), 'カラオケでは主役'); // 45.5%
  assert.equal(E.titleOf(4), '音より雰囲気で生きる人'); // 36.4%
  assert.equal(E.titleOf(3), '音より雰囲気で生きる人'); // 27.3%
  assert.equal(E.titleOf(2), '耳はかざり'); // 18.2%
  assert.equal(E.titleOf(0), '耳はかざり');
});

// ---- 再生 ----
/** 時刻を進めながら記録を書く小道具 */
function run(meta) {
  const rec = { log: [], answers: {}, re: {} };
  const st = () => E.replay(meta, rec);
  return {
    rec, st,
    to(t) { const s = st(); rec.log.push({ p: 'x', k: 'to', f: s.mark, t: t != null ? t : s.deadline }); return st(); },
    next(p, t) { const s = st(); rec.log.push({ p, k: 'next', f: s.mark, t: t != null ? t : s.start + T.NEXT_MIN }); return st(); },
    ans(p, a, ms, t) { const s = st(); (rec.answers[s.i] = rec.answers[s.i] || {})[p] = { a, ms, t: t != null ? t : s.A + ms }; return st(); },
  };
}

test('再生: 場面の並びと時刻（やさしい）', () => {
  const r = run(mk());
  let s = r.st();
  assert.equal(s.phase, 'stage'); assert.equal(s.mark, 'stage:0'); assert.equal(s.deadline, 1000 + T.STAGE);
  s = r.to(s.deadline - 1); assert.equal(s.phase, 'stage', '締め切り前の to は無視');
  r.rec.log.push({ p: 'x', k: 'to', f: 'q:0', t: 999999 }); s = r.st(); assert.equal(s.phase, 'stage', '印違いの to は無視');
  r.rec.log.pop(); r.rec.log.pop();
  s = r.to(5000); assert.equal(s.phase, 'q'); assert.equal(s.i, 0);
  assert.equal(s.A, 5000 + T.LEAD + T.REF, 'やさしいは基準のドのあと');
  assert.equal(s.answerEnd, s.A + T.LIMIT);
  assert.equal(s.deadline, s.A + T.LIMIT + T.GRACE);
  const marks = [];
  for (let n = 0; n < 60 && s.phase !== 'final'; n++) { marks.push(s.mark); s = r.to(); }
  assert.deepEqual(marks, ['q:0', 'ans:0', 'q:1', 'ans:1', 'q:2', 'ans:2', 'q:3', 'ans:3', 'stage:1', 'q:4', 'ans:4', 'q:5', 'ans:5', 'q:6', 'ans:6', 'q:7', 'ans:7', 'stage:2', 'q:8', 'ans:8', 'q:9', 'ans:9', 'q:10', 'ans:10']);
  assert.equal(s.phase, 'final');
  assert.equal(s.standings.length, 2);
});

test('再生: むずかしいは基準のドが無い', () => {
  const r = run(mk({ diff: 'hard', qs: QS_HARD }));
  const s = r.to(5000);
  assert.equal(s.A, 5000 + T.LEAD);
});

test('再生: 早締め・時間切れの境界・参加者でない人', () => {
  const r = run(mk({ players: ['a', 'b', 'c'], names: { a: 'A', b: 'B', c: 'C' } }));
  let s = r.to(5000);
  const A = s.A;
  r.ans('z', [4], 100); // 参加者でない
  r.ans('a', [4], 3000);
  s = r.ans('b', [2], 1000, A - 5000); // 出題の始まりより前（t0 より前）は無効
  assert.equal(s.phase, 'q'); assert.equal(s.answered.b, false, 't0 より前の答えは無効');
  r.rec.answers[0].b = { a: [2], ms: 0, t: s.start }; // t0 ちょうどは有効
  s = r.st(); assert.equal(s.answered.b, true);
  s = r.ans('c', [5], 20999, A + T.LIMIT + T.GRACE); // 締め切りちょうどは無効
  assert.equal(s.phase, 'q', '締め切りちょうどの答えは無効');
  r.rec.answers[0].c.t = A + T.LIMIT + T.GRACE - 1;
  s = r.st();
  assert.equal(s.phase, 'ans', '全員そろったら早締め');
  assert.equal(s.start, A + T.LIMIT + T.GRACE - 1, '最後の答えの時刻');
  assert.deepEqual([s.results[0].a.pts, s.results[0].b.pts, s.results[0].c.pts], [100, 30, 30]);
  assert.equal(s.results[0].z, undefined);
});

test('再生: 時間切れで締まり、答えていない人は0点', () => {
  const r = run(mk());
  let s = r.to(5000);
  r.ans('a', [4], 2000);
  s = r.to(s.deadline - 1); assert.equal(s.phase, 'q');
  r.rec.log.pop();
  s = r.to(); assert.equal(s.phase, 'ans');
  assert.equal(s.results[0].b.res, 'none');
  assert.equal(s.total.a, 100);
});

test('再生: 次の問題へ（最短時間・参加者だけ・二重）', () => {
  const r = run(mk());
  let s = r.to(5000); s = r.to(); assert.equal(s.phase, 'ans');
  const t0 = s.start;
  s = r.next('a', t0 + T.NEXT_MIN - 1); assert.equal(s.phase, 'ans', '正解発表の音が終わる前の next は無効');
  s = r.next('z', t0 + T.NEXT_MIN); assert.equal(s.phase, 'ans', '参加者でない人の next は無効');
  s = r.next('b', t0 + T.NEXT_MIN); assert.equal(s.phase, 'q'); assert.equal(s.i, 1);
  r.rec.log.push({ p: 'a', k: 'next', f: 'ans:0', t: t0 + T.NEXT_MIN + 1 }); // 遅れて届いた二重押し
  s = r.st(); assert.equal(s.phase, 'q'); assert.equal(s.i, 1, '二重の next で飛ばない');
});

test('再生: もう1回聞く（親のスマホだけ）の数え方', () => {
  const r = run(mk({ sound: 'parent' }));
  let s = r.to(5000);
  r.rec.re[0] = { r0: { p: 'a', t: s.A - 1 }, r1: { p: 'b', t: s.A + 100 } };
  s = r.st(); assert.equal(s.reUsed, 1, 'A より前の re は数えない');
  r.rec.re[0].r0.t = s.A; s = r.st(); assert.equal(s.reUsed, 2);
  r.rec.re[0].r1.t = s.A + T.LIMIT + T.GRACE; s = r.st(); assert.equal(s.reUsed, 1, '締め切り後は数えない');
  r.rec.re[0].r1 = { p: 'z', t: s.A + 1 }; s = r.st(); assert.equal(s.reUsed, 1, '参加者でない人');
});

test('再生: 1人で11問、全問正解（じっくり）', () => {
  const meta = mk({ players: ['a'], names: { a: 'A' } });
  const r = run(meta);
  let s = r.to(5000);
  while (s.phase !== 'final') {
    if (s.phase === 'q') s = r.ans('a', Q.answerSet(meta.qs[s.i]), 1500);
    else s = r.to();
  }
  assert.equal(s.total.a, 8 * 100 + 3 * 150);
  assert.equal(s.correct.a, 11);
  assert.deepEqual(s.awards, { sommelier: [], fast: [], nearpin: [] }, '1人では表彰なし');
});

test('再生: 表彰（同じ値・0の扱い・早耳の6問）', () => {
  const meta = mk({ players: ['a', 'b', 'c'], names: { a: 'A', b: 'B', c: 'C' }, mode: 'calm' });
  const r = run(meta);
  let s = r.to(5000);
  while (s.phase !== 'final') {
    if (s.phase === 'q') {
      const q = meta.qs[s.i], ok = Q.answerSet(q);
      if (q.s === 2) { r.ans('a', ok, 3000); r.ans('b', ok, 3000); s = r.to(); continue; }
      const near = [Q.WHITE[(Q.WHITE.indexOf(ok[0]) + 1) % 7]];
      r.ans('a', ok, 4000);
      r.ans('b', q.s === 1 ? ok : near, 2000); // b は楽器でおしい、生活音は正解
      if (s.i < 5) r.ans('c', ok, 100); // c は速いが5問しか答えない
      s = r.to();
    } else s = r.to();
  }
  assert.deepEqual(s.awards.sommelier.sort(), ['a', 'b'], '生活音は同点で2人');
  assert.deepEqual(s.awards.fast, ['b'], '早耳は6問以上答えた人から');
  assert.deepEqual(s.awards.nearpin, ['b']);
});

test('再生: 不正な meta で止まる・同じ記録なら同じ状態', () => {
  assert.ok(E.replay(mk({ players: [] }), {}).stopped);
  assert.ok(E.replay(mk({ players: 'abcdefghi'.split('') }), {}).stopped, '9人');
  assert.ok(E.replay(mk({ host: 'z' }), {}).stopped);
  assert.ok(E.replay(mk({ mode: 'x' }), {}).stopped);
  assert.ok(E.replay(mk({ qs: QS_EASY.slice(0, 10) }), {}).stopped);
  assert.ok(E.replay(mk({ diff: 'easy', qs: QS_HARD }), {}).stopped, 'やさしいに黒い鍵盤・4つの和音');
  const r = run(mk());
  let s = r.to(5000); r.ans('a', [4], 100); r.ans('b', [4], 200); r.next('a');
  assert.deepEqual(E.replay(mk(), JSON.parse(JSON.stringify(r.rec))), E.replay(mk(), JSON.parse(JSON.stringify(r.rec))));
});
