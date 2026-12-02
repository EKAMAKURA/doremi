/* この音ドーレだ？: 音の合成（Web Audio。音源ファイルは使わない。仕様 docs/01_spec.md §6）
 * 楽器8種・生活音8種・基準のド・和音。play(ctx, dest, kind, midi[], when) で予約し、鳴る長さ（秒）を返す。
 * 合奏しまshow が楽器の部分を流用する予定。ブラウザでは window.DAU、Node では module.exports。 */
(function (root) {
  'use strict';
  const isNode = typeof module !== 'undefined' && module.exports;

  const freq = (m) => 440 * Math.pow(2, (m - 69) / 12); // A4=440Hz の平均律
  const TINY = 0.0001; // 指数で減らすときの下限（0 にはできない）
  // 種類ごとの音量（耳で聞いて同じくらいになるように。高い音は小さめ）
  const VOL = {
    piano: 0.55, violin: 0.32, guitar: 0.35, trumpet: 0.3, flute: 0.4, xylo: 0.5, musicbox: 0.38, bass: 0.6,
    glass: 0.22, dog: 0.5, fart: 0.55, horn: 0.22, kettle: 0.12, microwave: 0.25, bell: 0.2, cat: 0.42, chord: 0.32,
  };
  // 鳴る長さ（秒。正解発表で続けて鳴らす間を決める）
  const DUR = {
    piano: 1.5, violin: 1.5, guitar: 1.5, trumpet: 1.4, flute: 1.5, xylo: 0.7, musicbox: 1.9, bass: 1.4,
    glass: 1.8, dog: 0.55, fart: 0.8, horn: 0.8, kettle: 1.6, microwave: 0.8, bell: 1.1, cat: 1.0, chord: 1.8,
  };

  // ---- 部品 ----
  function gainNode(ctx, dest, v) { const g = ctx.createGain(); g.gain.setValueAtTime(v == null ? 1 : v, 0); g.connect(dest); return g; }
  function osc(ctx, type, f, dest, t0, t1) {
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t0); o.connect(dest); o.start(t0); o.stop(t1); return o;
  }
  /** 立ち上がり a 秒でピーク p、そのあと d 秒かけて指数で消える */
  function pluck(g, t0, a, p, d) {
    g.gain.setValueAtTime(TINY, t0);
    g.gain.linearRampToValueAtTime(p, t0 + a);
    g.gain.exponentialRampToValueAtTime(TINY, t0 + a + d);
  }
  /** 立ち上がり a、保つ s（ピーク p）、離す r */
  function adsr(g, t0, a, s, r, p) {
    g.gain.setValueAtTime(TINY, t0);
    g.gain.linearRampToValueAtTime(p, t0 + a);
    g.gain.setValueAtTime(p, t0 + a + s);
    g.gain.exponentialRampToValueAtTime(TINY, t0 + a + s + r);
  }
  function filter(ctx, type, f, q, dest) { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.setValueAtTime(f, 0); if (q != null) b.Q.setValueAtTime(q, 0); b.connect(dest); return b; }
  let noiseBuf = null;
  function noise(ctx, dest, t0, t1) {
    if (!noiseBuf || noiseBuf.sampleRate !== ctx.sampleRate) {
      const n = Math.floor(ctx.sampleRate * 2);
      noiseBuf = ctx.createBuffer(1, n, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    }
    const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; s.connect(dest); s.start(t0); s.stop(t1); return s;
  }
  /** ビブラート（周波数 rate Hz、深さ depth Hz）を osc につなぐ */
  function vibrato(ctx, o, t0, t1, rate, depth, delay) {
    const l = ctx.createOscillator(); l.frequency.setValueAtTime(rate, t0);
    const lg = ctx.createGain(); lg.gain.setValueAtTime(0, t0); lg.gain.linearRampToValueAtTime(depth, t0 + (delay || 0.2));
    l.connect(lg); lg.connect(o.frequency); l.start(t0); l.stop(t1);
  }

  // ---- 楽器 ----
  const S = {};
  S.piano = (ctx, out, f, t) => {
    const g = gainNode(ctx, out, 0); pluck(g, t, 0.005, 1, 1.4);
    const lp = filter(ctx, 'lowpass', Math.min(f * 6, 8000), 0.7, g);
    osc(ctx, 'triangle', f, lp, t, t + 1.5);
    const g2 = gainNode(ctx, lp, 0.35); osc(ctx, 'sine', f * 2, g2, t, t + 1.5);
    const g3 = gainNode(ctx, lp, 0.6); osc(ctx, 'sine', f, g3, t, t + 1.5);
  };
  S.violin = (ctx, out, f, t) => {
    const g = gainNode(ctx, out, 0); adsr(g, t, 0.18, 1.05, 0.25, 1);
    const lp = filter(ctx, 'lowpass', Math.min(f * 8, 6000), 1, g);
    const o = osc(ctx, 'sawtooth', f, lp, t, t + 1.5); vibrato(ctx, o, t, t + 1.5, 5.5, f * 0.007, 0.3);
  };
  S.guitar = (ctx, out, f, t) => {
    const g = gainNode(ctx, out, 0); pluck(g, t, 0.003, 1, 1.45);
    const lp = filter(ctx, 'lowpass', Math.min(f * 10, 7000), 1, g);
    lp.frequency.setValueAtTime(Math.min(f * 10, 7000), t); lp.frequency.exponentialRampToValueAtTime(Math.max(f * 2, 300), t + 0.6);
    osc(ctx, 'sawtooth', f * Math.pow(2, 4 / 1200), lp, t, t + 1.5);
    osc(ctx, 'sawtooth', f * Math.pow(2, -4 / 1200), lp, t, t + 1.5);
  };
  S.trumpet = (ctx, out, f, t) => {
    const g = gainNode(ctx, out, 0); adsr(g, t, 0.04, 1.05, 0.3, 1);
    const lp = filter(ctx, 'lowpass', f * 2, 2, g);
    lp.frequency.setValueAtTime(f * 1.5, t); lp.frequency.linearRampToValueAtTime(Math.min(f * 7, 7000), t + 0.06); lp.frequency.linearRampToValueAtTime(Math.min(f * 4.5, 6000), t + 0.4);
    const o = osc(ctx, 'sawtooth', f, lp, t, t + 1.4); vibrato(ctx, o, t, t + 1.4, 5, f * 0.004, 0.5);
  };
  S.flute = (ctx, out, f, t) => {
    const g = gainNode(ctx, out, 0); adsr(g, t, 0.09, 1.15, 0.25, 1);
    const o = osc(ctx, 'sine', f, g, t, t + 1.5); vibrato(ctx, o, t, t + 1.5, 5, f * 0.004, 0.3);
    const g2 = gainNode(ctx, g, 0.12); osc(ctx, 'sine', f * 2, g2, t, t + 1.5);
    const bp = filter(ctx, 'bandpass', f, 1.2, gainNode(ctx, g, 0.08)); noise(ctx, bp, t, t + 1.5); // 息
  };
  S.xylo = (ctx, out, f, t) => {
    const g = gainNode(ctx, out, 0); pluck(g, t, 0.002, 1, 0.6);
    osc(ctx, 'sine', f, g, t, t + 0.7);
    const g2 = gainNode(ctx, out, 0); pluck(g2, t, 0.001, 0.25, 0.12); osc(ctx, 'sine', f * 3, g2, t, t + 0.2);
    const g3 = gainNode(ctx, out, 0); pluck(g3, t, 0.001, 0.12, 0.06); osc(ctx, 'sine', f * 6.2, g3, t, t + 0.1);
  };
  S.musicbox = (ctx, out, f, t) => {
    const g = gainNode(ctx, out, 0); pluck(g, t, 0.002, 1, 1.85);
    osc(ctx, 'sine', f, g, t, t + 1.9);
    const g2 = gainNode(ctx, out, 0); pluck(g2, t, 0.002, 0.3, 0.9); osc(ctx, 'sine', f * 2, g2, t, t + 1.0);
    const g3 = gainNode(ctx, out, 0); pluck(g3, t, 0.001, 0.12, 0.25); osc(ctx, 'sine', f * 5.4, g3, t, t + 0.3); // きらっ
  };
  S.bass = (ctx, out, f, t) => {
    const g = gainNode(ctx, out, 0); pluck(g, t, 0.01, 1, 1.35);
    const lp = filter(ctx, 'lowpass', Math.min(f * 5, 900), 1.5, g);
    osc(ctx, 'sawtooth', f, lp, t, t + 1.4);
    const g2 = gainNode(ctx, g, 0.5); osc(ctx, 'sine', f, g2, t, t + 1.4);
  };

  // ---- 生活音（音の高さをはっきり持たせる） ----
  S.glass = (ctx, out, f, t) => {
    const g = gainNode(ctx, out, 0); pluck(g, t, 0.002, 1, 1.75);
    osc(ctx, 'sine', f, g, t, t + 1.8);
    const g2 = gainNode(ctx, out, 0); pluck(g2, t, 0.002, 0.18, 0.5); osc(ctx, 'sine', f * 2.76, g2, t, t + 0.6); // 整数倍でない倍音
    const g3 = gainNode(ctx, out, 0); pluck(g3, t, 0.001, 0.08, 0.25); osc(ctx, 'sine', f * 5.4, g3, t, t + 0.3);
  };
  /** 母音風のフィルター（帯域2つ） */
  function formant(ctx, dest, f1, f2) {
    const sum = gainNode(ctx, dest, 1);
    const a = filter(ctx, 'bandpass', f1, 5, gainNode(ctx, sum, 1));
    const b = filter(ctx, 'bandpass', f2, 6, gainNode(ctx, sum, 0.6));
    const low = filter(ctx, 'lowpass', 400, 0.7, gainNode(ctx, sum, 0.7)); // 基音を残して高さを聞き取れるように
    return [a, b, low];
  }
  S.dog = (ctx, out, f, t) => {
    const g = gainNode(ctx, out, 0); adsr(g, t, 0.015, 0.36, 0.15, 1);
    const fs = formant(ctx, g, 900, 1300);
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(f * 1.3, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.07); // 一瞬上がって正解の高さに落ち着く
    o.frequency.setValueAtTime(f, t + 0.45); o.frequency.exponentialRampToValueAtTime(f * 0.85, t + 0.55);
    for (const x of fs) o.connect(x);
    o.start(t); o.stop(t + 0.56);
  };
  S.fart = (ctx, out, f, t) => {
    const g = gainNode(ctx, out, 0); adsr(g, t, 0.02, 0.6, 0.15, 1);
    const trem = ctx.createGain(); trem.gain.setValueAtTime(0.6, t); trem.connect(g);
    const l = ctx.createOscillator(); l.frequency.setValueAtTime(28, t); const lg = ctx.createGain(); lg.gain.setValueAtTime(0.4, t); l.connect(lg); lg.connect(trem.gain); l.start(t); l.stop(t + 0.8);
    const lp = filter(ctx, 'lowpass', Math.min(f * 6, 1200), 2, trem);
    const o = osc(ctx, 'sawtooth', f, lp, t, t + 0.8);
    const l2 = ctx.createOscillator(); l2.frequency.setValueAtTime(18, t); const lg2 = ctx.createGain(); lg2.gain.setValueAtTime(f * 0.01, t); l2.connect(lg2); lg2.connect(o.frequency); l2.start(t); l2.stop(t + 0.8);
    const bp = filter(ctx, 'bandpass', 300, 1, gainNode(ctx, trem, 0.12)); noise(ctx, bp, t, t + 0.8);
  };
  S.horn = (ctx, out, f, t) => {
    const g = gainNode(ctx, out, 0); adsr(g, t, 0.015, 0.7, 0.08, 1);
    const lp = filter(ctx, 'lowpass', Math.min(f * 6, 4000), 1, g);
    osc(ctx, 'square', f, lp, t, t + 0.8);
  };
  S.kettle = (ctx, out, f, t) => {
    const g = gainNode(ctx, out, 0);
    g.gain.setValueAtTime(TINY, t); g.gain.linearRampToValueAtTime(0.35, t + 0.1); g.gain.linearRampToValueAtTime(1, t + 1.4); g.gain.exponentialRampToValueAtTime(TINY, t + 1.6); // だんだん大きく
    const o = osc(ctx, 'sine', f, g, t, t + 1.6); vibrato(ctx, o, t, t + 1.6, 7, f * 0.003, 0.4);
    const bp = filter(ctx, 'bandpass', f, 3, gainNode(ctx, g, 0.25)); noise(ctx, bp, t, t + 1.6); // 息
  };
  S.microwave = (ctx, out, f, t) => {
    const g = gainNode(ctx, out, 0); pluck(g, t, 0.002, 1, 0.75);
    osc(ctx, 'sine', f, g, t, t + 0.8);
    const g2 = gainNode(ctx, out, 0); pluck(g2, t, 0.002, 0.25, 0.3); osc(ctx, 'sine', f * 2, g2, t, t + 0.4);
    const g3 = gainNode(ctx, out, 0); pluck(g3, t, 0.002, 0.1, 0.2); osc(ctx, 'sine', f * 3, g3, t, t + 0.3);
  };
  S.bell = (ctx, out, f, t) => {
    for (const d of [0, 0.2]) { // 同じ高さで2回
      const t0 = t + d;
      const g = gainNode(ctx, out, 0); pluck(g, t0, 0.001, 1, 0.85);
      osc(ctx, 'sine', f, g, t0, t0 + 0.9);
      const g2 = gainNode(ctx, out, 0); pluck(g2, t0, 0.001, 0.3, 0.35); osc(ctx, 'sine', f * 2.4, g2, t0, t0 + 0.4); // 金属的な倍音
      const g3 = gainNode(ctx, out, 0); pluck(g3, t0, 0.001, 0.15, 0.2); osc(ctx, 'sine', f * 4.1, g3, t0, t0 + 0.25);
    }
  };
  S.cat = (ctx, out, f, t) => {
    const g = gainNode(ctx, out, 0); adsr(g, t, 0.06, 0.75, 0.18, 1);
    const fs = formant(ctx, g, 700, 1800);
    fs[1].frequency.setValueAtTime(2400, t); fs[1].frequency.linearRampToValueAtTime(1200, t + 0.9); // ニ→ャ→ー
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(f * 0.9, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.15); // 少し下から正解の高さへ
    o.frequency.setValueAtTime(f, t + 0.8); o.frequency.exponentialRampToValueAtTime(f * 0.93, t + 0.98);
    for (const x of fs) o.connect(x);
    o.start(t); o.stop(t + 1.0);
  };

  const KINDS = Object.keys(S);

  /** 予約して鳴らす。kind: 楽器・生活音の id か 'chord'（ピアノの和音）。戻り値: 鳴る長さ（秒） */
  function play(ctx, dest, kind, midis, when) {
    const out = gainNode(ctx, dest, VOL[kind] == null ? 0.4 : VOL[kind]);
    if (kind === 'chord') {
      const each = gainNode(ctx, out, 1 / Math.sqrt(midis.length));
      for (const m of midis) S.piano(ctx, each, freq(m), when);
      return DUR.chord;
    }
    if (!S[kind]) throw new Error('知らない音: ' + kind);
    S[kind](ctx, out, freq(midis[0]), when);
    return DUR[kind];
  }
  /** 和音を1音ずつ（間 gap 秒）。戻り値: 鳴る長さ */
  function arpeggio(ctx, dest, midis, when, gap) {
    midis.forEach((m, i) => play(ctx, dest, 'piano', [m], when + i * gap));
    return (midis.length - 1) * gap + DUR.piano;
  }
  const durOf = (kind) => DUR[kind] || 1.5;

  /**
   * サーバー時刻 serverT を AudioContext の時刻に直す。serverNow: いまのサーバー時刻（ms）、ctxNow: ctx.currentTime（秒）
   * 過ぎていれば: lateOk（ms）以内なら今すぐ、それより遅れたら null（鳴らさない）
   */
  function toCtxTime(serverT, serverNow, ctxNow, lateOk) {
    const d = (serverT - serverNow) / 1000;
    if (d >= 0) return ctxNow + d;
    return -d * 1000 <= (lateOk == null ? 300 : lateOk) ? ctxNow : null;
  }

  const api = { freq, VOL, DUR, KINDS, play, arpeggio, durOf, toCtxTime };
  if (isNode) module.exports = api;
  else root.DAU = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
