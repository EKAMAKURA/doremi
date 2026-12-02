// 問題のくじ（仕様 §2、受け入れ基準 2）
const test = require('node:test');
const assert = require('node:assert/strict');
const Q = require('../src/questions.js');
const E = require('../src/engine.js');

const lcg = (seed) => { let x = seed >>> 0; return () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; }; };
const meta = (diff, qs) => ({ players: ['a'], names: { a: 'A' }, host: 'a', diff, mode: 'calm', sound: 'each', qs, ver: E.ENGINE_VER, createdAt: 0 });

for (const diff of ['easy', 'hard']) {
  test('くじ（' + diff + '）: 500回とも形・範囲・重複なし', () => {
    const sizes = {};
    for (let seed = 1; seed <= 500; seed++) {
      const qs = Q.drawQuestions(diff, lcg(seed));
      assert.equal(qs.length, 5);
      assert.deepEqual(qs.map((q) => q.s), Q.STAGES);
      const ins = qs.filter((q) => q.s === 0).map((q) => q.k), life = qs.filter((q) => q.s === 1).map((q) => q.k);
      assert.equal(ins.length, 3); assert.equal(new Set(ins).size, 3); assert.equal(life.length, 1);
      for (const q of qs.slice(0, 4)) {
        const k = Q.kindOf(q.k);
        const [lo, hi] = q.s === 0 ? k[diff] : k.range;
        assert.ok(q.m[0] >= lo && q.m[0] <= hi, q.k + ' の範囲 ' + q.m[0]);
        if (diff === 'easy') assert.ok(Q.isWhite(q.m[0]), 'やさしいは白い鍵盤');
      }
      for (let i = 1; i < 4; i++) assert.notEqual(Q.pc(qs[i].m[0]), Q.pc(qs[i - 1].m[0]), '直前と同じ音名は出さない');
      const ch = qs.slice(4);
      assert.equal(ch.length, 1);
      if (diff === 'easy') {
        assert.ok(ch.every((q) => q.m.length === 3 && Q.EASY_CHORDS.some((c) => c.join() === q.m.join())));
      } else {
        assert.ok(ch[0].m.length === 3 || ch[0].m.length === 4, '三和音かセブンス');
        assert.ok(ch.every((q) => q.m[0] >= 48 && q.m[0] <= 71 && q.m[q.m.length - 1] <= 84));
        sizes[ch[0].m.length] = (sizes[ch[0].m.length] || 0) + 1;
      }
      assert.equal(E.badMeta(meta(diff, qs)), null, 'badMeta が通る');
    }
    if (diff === 'hard') assert.ok(sizes[3] > 150 && sizes[4] > 150, 'むずかしいは三和音とセブンスが半々 ' + JSON.stringify(sizes));
  });
}

test('くじ: 乱数が同じなら同じ問題', () => {
  assert.deepEqual(Q.drawQuestions('hard', lcg(7)), Q.drawQuestions('hard', lcg(7)));
});

test('問題の形の検査: 不正な問題を見つける', () => {
  const ok = Q.drawQuestions('easy', lcg(3));
  const bad = (f) => { const qs = JSON.parse(JSON.stringify(ok)); f(qs); return Q.badQuestions(qs, 'easy'); };
  assert.equal(Q.badQuestions(ok, 'easy'), null);
  assert.ok(bad((qs) => qs.pop()));
  assert.ok(bad((qs) => { qs[0].m = [61]; }), 'やさしいの黒い鍵盤');
  assert.ok(bad((qs) => { qs[0].k = 'glass'; }), '楽器ステージに生活音');
  assert.ok(bad((qs) => { qs[3].k = 'piano'; }), '生活音ステージに楽器');
  assert.ok(bad((qs) => { qs[4].m = [60, 72, 67]; }), '和音の音名が重なる');
  assert.ok(bad((qs) => { qs[4].m = [60, 64, 67, 71]; }), 'やさしいは3つの音');
  assert.ok(bad((qs) => { qs[0].m = [20]; }), '範囲外');
  assert.ok(bad((qs) => { qs[1].s = 1; }), 'ステージの並び');
});

test('ヒントと正体', () => {
  assert.equal(Q.hint({ s: 0, k: 'violin', m: [60] }), 'バイオリン');
  assert.equal(Q.hint({ s: 1, k: 'fart', m: [53] }), '？？？');
  assert.equal(Q.hint({ s: 2, k: 'chord', m: [60, 64, 67, 70] }), '4つの音');
  assert.equal(Q.reveal({ s: 1, k: 'fart', m: [53] }).line, 'このオナラは「ファ」でした');
  assert.equal(Q.NOTE_NAMES[1], 'ド♯', '黒い鍵盤は♯で書く');
});
