/* この音ドーレだ？: 進行の再生と点数（純粋な計算。仕様 docs/01_spec.md §3〜§4）
 * 全端末が同じ meta と記録から同じ状態を出す。端末の時刻・presence は見ない。
 * ブラウザでは window.DEN、Node では module.exports。 */
(function (root) {
  'use strict';
  const isNode = typeof module !== 'undefined' && module.exports;
  const Q = isNode ? require('./questions.js') : root.DQ;

  const ENGINE_VER = 2; // 2: 全5問（仕様 §12）
  const MIN_PLAYERS = 1, MAX_PLAYERS = 8;
  const DIFFS = ['easy', 'hard'], MODES = ['calm', 'speed', 'buzz'], SOUNDS = ['each', 'parent'];
  // STAGE: ステージの始まり、LEAD: 出題の始まり→音（やさしいは基準のドのあと REF だけ遅らせる）、LIMIT: 答える時間、GRACE: 通信の遅れのぶん、
  // ANS: 正解発表、NEXT_MIN: 「次の問題へ」が効くまで（正解発表の音を切らない）、REVEAL: 正解発表の音の始まり、REF0: むずかしいの最初の基準のド
  const T = { STAGE: 4000, LEAD: 3000, REF: 1800, LIMIT: 20000, GRACE: 1000, ANS: 15000, NEXT_MIN: 6500, REVEAL: 1500, REF0: 2500 };
  const MS_MAX = 60000;
  const KINDS = ['next', 'to'];
  const MODE_NAMES = { calm: 'じっくり', speed: 'スピード', buzz: '早押し' };
  const DIFF_NAMES = { easy: 'やさしい', hard: 'むずかしい' };
  const TITLES = [[1, '絶対音感の持ち主'], [0.8, '歩くチューナー'], [0.6, '合唱部のエース'], [0.4, 'カラオケでは主役'], [0.2, '音より雰囲気で生きる人'], [0, '耳はかざり']];
  const SPEED_MIN_ANSWERED = 3; // 早耳は答えた問題が3問以上（仕様 §3・§12）

  const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

  /** meta が正しくなければ理由の文字列 */
  function badMeta(meta) {
    if (!meta) return 'meta';
    const ps = Array.from(meta.players || []), n = ps.length;
    if (n < MIN_PLAYERS || n > MAX_PLAYERS || new Set(ps).size !== n || !ps.every((p) => typeof p === 'string' && p)) return '参加者';
    if (!ps.includes(meta.host)) return '親';
    if (!DIFFS.includes(meta.diff) || !MODES.includes(meta.mode) || !SOUNDS.includes(meta.sound)) return '設定';
    if (typeof meta.createdAt !== 'number') return '時刻';
    return Q.badQuestions(meta.qs, meta.diff);
  }

  /** 早さボーナス（ms は 20000 を超えたら 20000） */
  const bonusOf = (ms) => Math.floor(50 * Math.max(0, T.LIMIT - Math.min(ms, T.LIMIT)) / T.LIMIT);
  /** となりの音（輪で数える。やさしいは白い鍵盤の並び、むずかしいは半音） */
  function isNear(a, target, diff) {
    if (diff === 'easy') {
      const i = Q.WHITE.indexOf(a), j = Q.WHITE.indexOf(target);
      if (i < 0 || j < 0) return false;
      const d = (i - j + 7) % 7;
      return d === 1 || d === 6;
    }
    const d = (a - target + 12) % 12;
    return d === 1 || d === 11;
  }

  /** 記録の答え → 形が正しければ {a:[音名], ms, t}、だめなら null */
  function cleanAnswer(q, diff, raw) {
    if (!raw || typeof raw.t !== 'number' || !Number.isInteger(raw.ms) || raw.ms < 0 || raw.ms > MS_MAX) return null;
    // Array.from で歯抜けを undefined にして弾く（{0:0, 2:7} のような答えを N 個として数えない）
    let a = null;
    if (Array.isArray(raw.a)) a = Array.from(raw.a);
    else if (raw.a && typeof raw.a === 'object') { // RTDB の {0:…, 1:…}。番号が 0 からすき間なく並んでいるものだけ
      const ks = Object.keys(raw.a);
      if (ks.every((k, i) => ks.includes(String(i)))) a = ks.map((k, i) => raw.a[String(i)]);
    }
    if (!a || !a.every((x) => Number.isInteger(x) && x >= 0 && x <= 11) || new Set(a).size !== a.length) return null;
    if (q.s === 2) { if (a.length !== Q.answerSet(q).length) return null; }
    else {
      if (a.length !== 1) return null;
      if (diff === 'easy' && !Q.WHITE.includes(a[0])) return null;
    }
    return { a: a.slice().sort((x, y) => x - y), ms: raw.ms, t: raw.t };
  }

  /**
   * 1問の点数。answers: {pid: {a, ms, t}}（有効な答えだけ）、players: 参加者
   * 戻り値: {pid: {pts, res:'ok'|'near'|'part'|'ng'|'none', a?, ms?, hits?, bonus, first?}}
   */
  function scoreQuestion(q, diff, mode, answers, players) {
    const out = {};
    const target = Q.answerSet(q);
    const chord = q.s === 2;
    for (const p of players) {
      const x = answers[p];
      if (!x) { out[p] = { pts: 0, res: 'none', bonus: 0 }; continue; }
      const r = { a: x.a, ms: x.ms, pts: 0, bonus: 0 };
      if (chord) {
        const hits = x.a.filter((v) => target.includes(v)).length, w = target.length - hits, all = hits === target.length;
        r.hits = hits; r.res = all ? 'ok' : hits > 0 ? 'part' : 'ng';
        if (mode !== 'buzz') {
          r.pts = Math.max(0, 40 * hits + (all ? 30 : 0) - 20 * w);
          if (mode === 'speed' && all) { r.bonus = bonusOf(x.ms); r.pts += r.bonus; }
        }
      } else {
        const ok = x.a[0] === target[0], near = !ok && isNear(x.a[0], target[0], diff);
        r.res = ok ? 'ok' : near ? 'near' : 'ng';
        if (mode !== 'buzz') {
          r.pts = ok ? 100 : near ? 30 : 0;
          if (mode === 'speed' && ok) { r.bonus = bonusOf(x.ms); r.pts += r.bonus; }
        }
      }
      out[p] = r;
    }
    if (mode === 'buzz') {
      const oks = players.filter((p) => out[p].res === 'ok').sort((a, b) => answers[a].ms - answers[b].ms || answers[a].t - answers[b].t || cmp(a, b));
      if (oks.length) { out[oks[0]].pts = chord ? 150 : 100; out[oks[0]].first = true; }
    }
    return out;
  }

  /** 問題 i の音の始まり A（サーバー時刻）。t0 は出題の始まり */
  const soundAt = (meta, t0) => t0 + T.LEAD + (meta.diff === 'easy' ? T.REF : 0);

  /**
   * 記録から状態を出す。rec = { log[], answers{i:{pid:raw}}, re{i:{r0,r1}} }
   * st: phase 'stage'|'q'|'ans'|'final'、i（問題）、s（ステージ）、start、A（q のとき）、deadline、mark、stopped
   *     results[i]（終わった問題の点数）、total{pid}、correct{pid}、near{pid}、answered{pid}（今の問題）、reUsed（今の問題の「もう1回聞く」全員分）
   */
  function replay(meta, rec) {
    rec = rec || {};
    const st = { phase: 'stage', i: 0, s: 0, start: meta && meta.createdAt, A: null, stopped: null, P: [], names: {}, results: [], total: {}, correct: {}, near: {}, answered: {}, reUsed: 0 };
    const bad = badMeta(meta);
    if (bad) { st.stopped = bad; return finish(st); }
    const P = meta.players.slice();
    st.P = P; st.names = Object.assign({}, meta.names || {});
    for (const p of P) { st.total[p] = 0; st.correct[p] = 0; st.near[p] = 0; }
    const log = rec.log || [], ansRec = rec.answers || {};
    const lim = () => st.A + T.LIMIT + T.GRACE;
    const begin = (phase, t) => { st.phase = phase; st.start = t; st.A = phase === 'q' ? soundAt(meta, t) : null; };
    const validAnswers = () => {
      const q = meta.qs[st.i], raw = ansRec[st.i] || {}, out = {};
      for (const p of P) {
        const x = cleanAnswer(q, meta.diff, raw[p]);
        if (x && x.t >= st.start && x.t < lim()) out[p] = x;
      }
      return out;
    };
    const closeQ = (t) => {
      const q = meta.qs[st.i];
      const res = scoreQuestion(q, meta.diff, meta.mode, validAnswers(), P);
      st.results[st.i] = res;
      for (const p of P) { st.total[p] += res[p].pts; if (res[p].res === 'ok') st.correct[p] += 1; if (res[p].res === 'near') st.near[p] += 1; }
      begin('ans', t);
    };
    const nextQ = (t) => {
      if (st.i + 1 >= Q.N_Q) { begin('final', t); return; }
      const s0 = Q.STAGES[st.i];
      st.i += 1;
      if (Q.STAGES[st.i] !== s0) { st.s = Q.STAGES[st.i]; begin('stage', t); } else begin('q', t);
    };
    /** 全員の有効な答えがそろった時刻（そろっていなければ null） */
    const earlyClose = () => {
      const v = validAnswers();
      let mx = -Infinity;
      for (const p of P) { if (!v[p]) return null; mx = Math.max(mx, v[p].t); }
      return mx;
    };
    const settle = (t) => {
      if (st.phase !== 'q') return;
      const c = earlyClose();
      if (c != null && c <= t) closeQ(c);
    };

    for (const a of log) {
      if (!a || typeof a.t !== 'number' || !KINDS.includes(a.k)) continue;
      settle(a.t);
      if (st.phase === 'final') break;
      const m = markOf(st);
      if (a.f !== m) continue;
      if (a.k === 'to') {
        if (a.t < deadlineOf(st)) continue;
        if (st.phase === 'stage') begin('q', a.t);
        else if (st.phase === 'q') closeQ(a.t);
        else if (st.phase === 'ans') nextQ(a.t);
        continue;
      }
      // next（正解発表を進める）: 参加者だけ
      if (st.phase === 'ans' && P.includes(a.p) && a.t >= st.start + T.NEXT_MIN) nextQ(a.t);
    }
    settle(Infinity);

    if (st.phase === 'q') {
      const v = validAnswers();
      for (const p of P) st.answered[p] = !!v[p];
      const r = (rec.re && rec.re[st.i]) || {};
      st.reUsed = ['r0', 'r1'].filter((k) => r[k] && P.includes(r[k].p) && typeof r[k].t === 'number' && r[k].t >= st.A && r[k].t < lim()).length;
    }
    if (st.phase === 'final') { st.standings = standings(st); st.awards = awards(meta, st); }
    return finish(st);
  }
  function markOf(st) {
    if (st.phase === 'stage') return 'stage:' + st.s;
    if (st.phase === 'q' || st.phase === 'ans') return st.phase + ':' + st.i;
    return 'final';
  }
  /** to が効く時刻（この時刻以後の to で進む） */
  function deadlineOf(st) {
    if (st.phase === 'stage') return st.start + T.STAGE;
    if (st.phase === 'q') return st.A + T.LIMIT + T.GRACE;
    if (st.phase === 'ans') return st.start + T.ANS;
    return null;
  }
  function finish(st) {
    st.mark = markOf(st);
    st.deadline = st.stopped ? null : deadlineOf(st);
    st.answerEnd = st.phase === 'q' ? st.A + T.LIMIT : null; // 画面の残り時間（A から20秒）
    return st;
  }

  /** 順位: 点数→正解数（同じなら同じ順位）。[{pid, total, correct, place}] */
  function standings(st) {
    const list = st.P.map((p) => ({ pid: p, total: st.total[p] || 0, correct: st.correct[p] || 0 }))
      .sort((a, b) => b.total - a.total || b.correct - a.correct || cmp(a.pid, b.pid));
    let place = 0;
    list.forEach((x, i) => { if (i === 0 || x.total !== list[i - 1].total || x.correct !== list[i - 1].correct) place = i + 1; x.place = place; });
    return list;
  }
  /** 称号（正解率） */
  function titleOf(correct) {
    const r = correct / Q.N_Q;
    for (const [min, name] of TITLES) if (r >= min) return name;
    return TITLES[TITLES.length - 1][1];
  }
  /** 個人の表彰（2人以上）。{sommelier:[pid], fast:[pid], nearpin:[pid]} */
  function awards(meta, st) {
    const out = { sommelier: [], fast: [], nearpin: [] };
    if (st.P.length < 2) return out;
    const best = (vals, better) => {
      let top = null, who = [];
      for (const [p, v] of vals) {
        if (v == null) continue;
        if (top == null || better(v, top)) { top = v; who = [p]; } else if (v === top) who.push(p);
      }
      return { top, who };
    };
    const life = best(st.P.map((p) => [p, meta.qs.reduce((s, q, i) => s + (q.s === 1 && st.results[i] ? st.results[i][p].pts : 0), 0)]), (a, b) => a > b);
    if (life.top > 0) out.sommelier = life.who;
    const avg = (p) => {
      const ms = st.results.map((r) => r && r[p] && r[p].res !== 'none' ? Math.min(r[p].ms, T.LIMIT) : null).filter((x) => x != null);
      return ms.length >= SPEED_MIN_ANSWERED ? ms.reduce((a, b) => a + b, 0) / ms.length : null;
    };
    out.fast = best(st.P.map((p) => [p, avg(p)]), (a, b) => a < b).who;
    const np = best(st.P.map((p) => [p, st.near[p] || 0]), (a, b) => a > b);
    if (np.top > 0) out.nearpin = np.who;
    return out;
  }

  const api = { ENGINE_VER, MIN_PLAYERS, MAX_PLAYERS, DIFFS, MODES, SOUNDS, T, MS_MAX, KINDS, MODE_NAMES, DIFF_NAMES, TITLES, SPEED_MIN_ANSWERED,
    badMeta, bonusOf, isNear, cleanAnswer, scoreQuestion, soundAt, replay, markOf, deadlineOf, standings, titleOf, awards };
  if (isNode) module.exports = api;
  else root.DEN = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
