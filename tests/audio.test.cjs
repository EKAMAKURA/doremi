// 音の合成（仕様 §6、受け入れ基準 5）。模擬の AudioContext で、全種類が例外なく組み立てられることを確かめる。
// 本物のブラウザで例外になる使い方（指数の変化で 0 以下・時刻が負・数でない値・つないでいない音源）をここで弾く。
const test = require('node:test');
const assert = require('node:assert/strict');
const AU = require('../src/audio.js');
const Q = require('../src/questions.js');

function mockCtx() {
  const log = { nodes: [], started: 0 };
  const num = (v, what) => { if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(what + ' が数でない: ' + v); };
  const param = () => ({
    value: 0,
    setValueAtTime(v, t) { num(v, 'setValueAtTime'); num(t, 't'); if (t < 0) throw new Error('負の時刻'); },
    linearRampToValueAtTime(v, t) { num(v, 'linear'); num(t, 't'); },
    exponentialRampToValueAtTime(v, t) { num(v, 'exp'); num(t, 't'); if (v <= 0) throw new Error('指数の変化で 0 以下: ' + v); },
    setTargetAtTime(v, t, c) { num(v, 'target'); num(t, 't'); num(c, 'c'); },
  });
  const node = (kind, extra) => {
    const n = Object.assign({ kind, out: [], connect(d) { if (!d) throw new Error('つなぎ先が無い'); n.out.push(d); return d; } }, extra || {});
    log.nodes.push(n); return n;
  };
  const src = (kind, extra) => node(kind, Object.assign({
    start(t) { num(t, 'start'); n0(this).startT = t; log.started++; },
    stop(t) { num(t, 'stop'); if (t < n0(this).startT) throw new Error('止める時刻が始まりより前'); },
  }, extra));
  const n0 = (x) => x;
  const ctx = {
    sampleRate: 48000, currentTime: 10, destination: node('dest'),
    createGain: () => node('gain', { gain: param() }),
    createOscillator: () => src('osc', { type: 'sine', frequency: param(), detune: param() }),
    createBiquadFilter: () => node('filter', { type: 'lowpass', frequency: param(), Q: param(), gain: param() }),
    createBuffer: (ch, len, sr) => { num(len, 'len'); return { sampleRate: sr, getChannelData: () => new Float32Array(len) }; },
    createBufferSource: () => src('buf', { buffer: null, loop: false }),
  };
  return { ctx, log };
}

test('MIDI → 周波数（A4=440 の平均律）', () => {
  assert.equal(AU.freq(69), 440);
  assert.ok(Math.abs(AU.freq(60) - 261.6256) < 0.001);
  assert.ok(Math.abs(AU.freq(72) - 523.2511) < 0.001);
});

test('全16種・基準のド・和音・1音ずつが組み立てられる（範囲の端の高さで）', () => {
  const kinds = Q.INSTRUMENTS.map((x) => x.id).concat(Q.LIFE.map((x) => x.id));
  assert.equal(kinds.length, 16);
  for (const k of kinds) assert.ok(AU.KINDS.includes(k), k + ' の作り方がある');
  for (const k of kinds) {
    const info = Q.kindOf(k);
    const ranges = info.range ? [info.range] : [info.easy, info.hard];
    for (const [lo, hi] of ranges) for (const m of [lo, hi]) {
      const { ctx, log } = mockCtx();
      const d = AU.play(ctx, ctx.destination, k, [m], 10.5);
      assert.ok(d > 0.3 && d <= 2, k + ' の長さ ' + d);
      assert.ok(log.started > 0, k + ' が鳴る');
      // 音源が出口までつながっている
      const reaches = (n, seen = new Set()) => n === ctx.destination || (!seen.has(n) && (seen.add(n), (n.out || []).some((o) => reaches(o, seen))));
      for (const s of log.nodes.filter((n) => n.kind === 'osc' || n.kind === 'buf')) assert.ok(s.out.length, k + ': つないでいない音源');
      assert.ok(log.nodes.filter((n) => n.kind === 'osc').some((s) => reaches(s)), k + ': 出口までつながっていない');
    }
  }
  const { ctx } = mockCtx();
  assert.ok(AU.play(ctx, ctx.destination, 'piano', [60], 10) > 0, '基準のド');
  assert.ok(AU.play(ctx, ctx.destination, 'chord', [60, 64, 67, 70], 10) > 0);
  assert.ok(Math.abs(AU.arpeggio(ctx, ctx.destination, [60, 64, 67], 10, 0.5) - (1 + AU.durOf('piano'))) < 1e-9);
  assert.throws(() => AU.play(ctx, ctx.destination, 'nope', [60], 10));
});

test('サーバー時刻 → AudioContext の時刻・遅れたとき', () => {
  assert.equal(AU.toCtxTime(10000, 9000, 5), 6, '1秒先');
  assert.equal(AU.toCtxTime(10000, 10000, 5), 5);
  assert.equal(AU.toCtxTime(10000, 10300, 5), 5, '0.3秒の遅れまでは今すぐ');
  assert.equal(AU.toCtxTime(10000, 10301, 5), null, 'それより遅れたら鳴らさない');
  assert.equal(AU.toCtxTime(10000, 14000, 5, 5000), 5, '正解発表は遅れても鳴らす');
});
