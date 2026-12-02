// 模擬 RTDB に実ルール（台帳の全ゲーム分）を載せた結合試験（仕様 §4〜§5、受け入れ基準 6）
// 実行: node --experimental-eventsource --test tests/integration.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const F = require('../src/famnet.js');
const G = require('../src/game.js');
const E = require('../src/engine.js');
const Q = require('../src/questions.js');
const { createMock } = require('./mock_rtdb.cjs');
const { combinedRules } = require(path.join(__dirname, '..', '..', 'ゲーム仕様書', 'tools', 'make_rules.cjs'));

const PASS = 'doremi結合試験の合言葉-0123456789';
let NOW = 1_000_000;
let mock, base, fk;
const lcg = (seed) => { let x = seed >>> 0; return () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; }; };
test.before(async () => {
  fk = await F.familyKey(PASS);
  mock = createMock(combinedRules(fk), { clock: () => NOW });
  base = 'http://127.0.0.1:' + (await mock.listen());
});
test.after(() => mock.close());
// 試験が途中で落ちても、次の試験に今のゲームを残さない
test.afterEach(async () => { const c = tree().current; if (c) await G.Actions.abort(client(), c); });
const client = () => new F.DbClient(base, fk + '/' + G.ID);
const tree = () => ((mock.tree() || {})[fk] || {})[G.ID] || {};
const view = () => G.derive(tree());
const people = (n) => Array.from({ length: n }, (_, i) => ({ pid: 'p' + i, name: 'ひと' + i }));

/** 1ゲームを通す。answerOf(st, pid) → 答え（null なら答えない）。時間切れは duty が出す記録を書く */
async function playThrough(db, n, answerOf) {
  for (let guard = 0; guard < 200; guard++) {
    const { table, st } = view();
    if (st.phase === 'final') return { table, st };
    if (st.phase === 'q') {
      NOW = Math.max(NOW, st.A + 500);
      for (const p of st.P) {
        const a = answerOf(table, st, p);
        if (a) assert.ok(await G.Actions.answer(db, table.id, st.i, p, a, 500), '答えを書けた');
      }
      const v = view();
      if (v.st.phase === 'q') { NOW = v.st.deadline + G.TO_GRACE; const d = G.duty(tree(), v.table, v.st, NOW); assert.equal(d.kind, 'to'); await G.Actions.act(db, v.table.id, d.n, { p: 'p0', k: 'to', f: d.f }); }
      continue;
    }
    NOW = st.deadline + G.TO_GRACE;
    const d = G.duty(tree(), table, st, NOW);
    assert.equal(d && d.kind, 'to', st.mark + ' で時間切れを書く');
    assert.ok(await G.Actions.act(db, table.id, d.n, { p: 'p0', k: 'to', f: d.f }));
  }
  throw new Error('終わらない');
}

for (const [n, mode, diff] of [[1, 'calm', 'easy'], [8, 'speed', 'hard'], [3, 'buzz', 'easy']]) {
  test(n + '人・' + mode + '・' + diff + 'で5問通し → 殿堂 → もう1回（親を引き継ぐ）', async () => {
    const db = client();
    await G.Actions.setSettings(db, null, { diff, mode, sound: 'parent' });
    const on = people(n);
    const host = on[n - 1].pid;
    const tid = await G.Actions.start(db, tree(), on, host, lcg(n), NOW);
    assert.ok(tid);
    let { table, st } = view();
    assert.equal(table.meta.host, host); assert.equal(table.meta.qs.length, Q.N_Q); assert.equal(st.phase, 'stage');
    // p0 は全部正解、p1 は全部はずれ（ほかは答えない）
    const res = await playThrough(db, n, (tb, s, p) => {
      const ok = Q.answerSet(tb.meta.qs[s.i]);
      if (p === 'p0') return ok;
      if (p === 'p1') return ok.map((x) => (x + 6) % 12).map((x) => (diff === 'easy' && !Q.WHITE.includes(x) ? (x + 1) % 12 : x));
      return null;
    });
    st = res.st; table = res.table;
    assert.equal(st.correct.p0, Q.N_Q);
    // 期待する点数（仕様 §3 を手で数える）: 単音 100（スピードはボーナス）、和音は 40×音の数＋30（早押しは 150）
    const b = mode === 'speed' ? E.bonusOf(500) : 0;
    const expect = table.meta.qs.reduce((sum, q) => sum + (q.s === 2 ? (mode === 'buzz' ? 150 : 40 * q.m.length + 30 + b) : 100 + b), 0);
    assert.equal(st.total.p0, expect, '点数');
    // 殿堂: duty が1人ずつ書く。二度は書けない
    for (let k = 0; k < n; k++) {
      const d = G.duty(tree(), table, st, NOW);
      assert.equal(d.kind, 'hall');
      assert.ok(await G.Actions.writeHall(db, table, st, d.pid));
      assert.equal(await G.Actions.writeHall(db, table, st, d.pid), false, '殿堂は一度だけ');
    }
    assert.equal(G.duty(tree(), table, st, NOW), null);
    assert.equal(tree().hall[G.hallKey(table.id, 'p0')].score, expect);
    // もう1回: 押したのは p0 でも、親は前の親
    const t2 = await G.Actions.after(db, tree(), table, st, 'again', 'p0', on, lcg(99), NOW);
    assert.ok(t2 && t2 !== tid);
    assert.equal(view().table.meta.host, host, 'もう1回は前の親を引き継ぐ');
    await G.Actions.abort(db, t2);
  });
}

test('早締め・もう1回聞くは全員で2回まで・中止後は書けない', async () => {
  const db = client();
  await G.Actions.setSettings(db, null, { diff: 'easy', mode: 'calm', sound: 'parent' });
  const tid = await G.Actions.start(db, tree(), people(2), 'p0', lcg(5), NOW);
  let { table, st } = view();
  NOW = st.deadline; await G.Actions.act(db, tid, 0, { p: 'p0', k: 'to', f: st.mark });
  ({ table, st } = view()); assert.equal(st.phase, 'q');
  NOW = st.A + 100;
  assert.equal(await G.Actions.replay(db, tid, 0, 'p0'), 0);
  assert.equal(await G.Actions.replay(db, tid, 0, 'p1'), 1);
  assert.equal(await G.Actions.replay(db, tid, 0, 'p0'), -1, '3回目は書けない');
  assert.equal(view().st.reUsed, 2);
  const ok = Q.answerSet(table.meta.qs[0]);
  assert.ok(await G.Actions.answer(db, tid, 0, 'p0', ok, 100));
  assert.equal(await G.Actions.answer(db, tid, 0, 'p0', ok, 50), false, '答えは一度だけ');
  NOW += 200;
  assert.ok(await G.Actions.answer(db, tid, 0, 'p1', ok, 300));
  st = view().st;
  assert.equal(st.phase, 'ans', '全員そろったら早締め'); assert.equal(st.start, NOW);
  assert.ok(await G.Actions.abort(db, tid));
  assert.equal(await G.Actions.answer(db, tid, 1, 'p0', ok, 1), false, '中止後は書けない');
  assert.equal(await G.Actions.act(db, tid, 1, { p: 'p0', k: 'to', f: 'x' }), false);
});

test('開演・もう一度の同時押しは1つだけ', async () => {
  const a = client(), b = client();
  const snap = tree();
  const [r1, r2] = await Promise.all([G.Actions.start(a, snap, people(2), 'p0', lcg(1), NOW), G.Actions.start(b, snap, people(2), 'p1', lcg(2), NOW)]);
  assert.equal([r1, r2].filter(Boolean).length, 1, '同時に押しても1つだけ');
  const tid = r1 || r2;
  assert.equal(Object.keys(tree().tables).length, 1, '負けた側の meta は消える');
  await G.Actions.abort(a, tid);
});

test('殿堂: 結果発表の直後に「もう1回」を押しても全員分が残る・current でないゲームには書けない', async () => {
  const db = client();
  const tid = await G.Actions.start(db, tree(), people(3), 'p0', lcg(3), NOW);
  const { table, st } = await playThrough(db, 3, () => null);
  assert.equal(st.phase, 'final');
  // 誰も殿堂を書かないうちに p2 が「設定を変える」
  assert.equal(await G.Actions.after(db, tree(), table, st, 'lobby', 'p2', people(3), lcg(4), NOW), 'lobby');
  for (const p of ['p0', 'p1', 'p2']) assert.ok(tree().hall[G.hallKey(tid, p)], p + ' の殿堂');
  assert.equal(tree().current, undefined);
});

test('殿堂: current でないゲームの分は書けない（名前・参加者は正しくても）', async () => {
  const db = client();
  const tidA = await G.Actions.start(db, tree(), people(1), 'p0', lcg(11), NOW);
  const a = await playThrough(db, 1, () => null);
  await db.remove('current'); // 殿堂を書かないまま待合室へ戻った
  const tidB = await G.Actions.start(db, tree(), people(1), 'p0', lcg(12), a.table.meta.createdAt); // 片付けの基準を A の開始時刻に（A を残す）
  assert.ok(tree().tables[tidA], 'A の meta は残っている（60秒以内）');
  assert.equal(await G.Actions.writeHall(db, a.table, a.st, 'p0'), false, 'current でない A の殿堂');
  assert.equal(tree().current, tidB);
});

test('ルール: 決まっていない場所・形の違う記録は拒否', async () => {
  const db = client();
  const tid = await G.Actions.start(db, tree(), people(2), 'p0', lcg(6), NOW);
  const { table, st } = view();
  const T = 'tables/' + tid;
  const S = F.SERVER_TIME;
  await assert.rejects(db.put('junk', 1), F.DeniedError);
  await assert.rejects(db.put('settings', { diff: 'easy', mode: 'x', sound: 'each' }), F.DeniedError);
  await assert.rejects(db.put('settings', { diff: 'easy', mode: 'calm', sound: 'each', extra: 1 }), F.DeniedError);
  await assert.rejects(db.put(T + '/answers/0/p0', { a: [12], ms: 1, t: S }), F.DeniedError, '音名は 0〜11');
  await assert.rejects(db.put(T + '/answers/0/p0', { a: [1, 2, 3, 4, 5], ms: 1, t: S }), F.DeniedError, '5つ');
  await assert.rejects(db.put(T + '/answers/0/p0', { a: [1], ms: 60001, t: S }), F.DeniedError);
  await assert.rejects(db.put(T + '/answers/0/p0', { a: [1], ms: 1, t: 5 }), F.DeniedError, 't はサーバー時刻');
  await assert.rejects(db.put(T + '/answers/20/p0', { a: [1], ms: 1, t: S }), F.DeniedError, '問題の番号');
  await assert.rejects(db.put(T + '/answers/0/p0', { a: [1], ms: 1, t: S, x: 1 }), F.DeniedError);
  await assert.rejects(db.put(T + '/re/0/r2', { p: 'p0', t: S }), F.DeniedError);
  await assert.rejects(db.put(T + '/log/a0', { p: 'p0', k: 'skip', f: 'x', t: S }), F.DeniedError);
  await assert.rejects(db.put(T + '/meta', table.meta), F.DeniedError, 'meta の上書き');
  await assert.rejects(db.put(T + '/other', 1), F.DeniedError);
  // 殿堂: 名前と中身の不一致・参加者でない人・上書き・消す
  const e = G.hallEntry(table, st, 'p0');
  await assert.rejects(db.put('hall/' + G.hallKey(tid, 'p1'), e), F.DeniedError, '名前と by が違う');
  await assert.rejects(db.put('hall/' + G.hallKey(tid, 'zz'), Object.assign({}, e, { by: 'zz' })), F.DeniedError, '参加者でない');
  await assert.rejects(db.put('hall/' + G.hallKey(tid, 'p0'), Object.assign({}, e, { score: 99999 })), F.DeniedError, '点数の範囲');
  assert.ok(await G.Actions.writeHall(db, table, st, 'p0'));
  await assert.rejects(db.remove('hall/' + G.hallKey(tid, 'p0')), F.DeniedError, '殿堂は消せない');
  // 9人ははじめられない
  await assert.rejects(G.Actions.start(db, Object.assign({}, tree(), { current: null }), people(9), 'p0', lcg(1), NOW), /8人まで/);
  await G.Actions.abort(db, tid);
});

test('片付け: after のあと止まったら8秒後に誰かが待合室に戻す', async () => {
  const db = client();
  const tid = await G.Actions.start(db, tree(), people(1), 'p0', lcg(8), NOW);
  const { table, st } = await playThrough(db, 1, () => null);
  await db.put('tables/' + tid + '/after', { k: 'again', by: 'p0', t: F.SERVER_TIME }); // 書いた端末がそこで止まった
  const v = view();
  assert.equal(G.duty(tree(), v.table, v.st, NOW + G.AFTER_STALL - 1), null);
  assert.equal(G.duty(tree(), v.table, v.st, NOW + G.AFTER_STALL).kind, 'cleanup');
  assert.ok(await G.Actions.cleanup(db, tid));
  assert.equal(tree().current, undefined);
  void table; void st;
});
