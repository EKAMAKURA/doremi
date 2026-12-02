/* この音ドーレだ？: 問題のくじと、問題の形の検査（仕様 docs/01_spec.md §2）
 * 純粋な計算（乱数は引数）。ブラウザでは window.DQ、Node では module.exports。 */
(function (root) {
  'use strict';
  const isNode = typeof module !== 'undefined' && module.exports;

  const N_Q = 11;
  const STAGES = [0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2]; // 楽器4・生活音4・和音3
  const STAGE_NAMES = ['楽器ステージ', '生活音ステージ', '和音ステージ'];
  const WHITE = [0, 2, 4, 5, 7, 9, 11];
  const NOTE_NAMES = ['ド', 'ド♯', 'レ', 'レ♯', 'ミ', 'ファ', 'ファ♯', 'ソ', 'ソ♯', 'ラ', 'ラ♯', 'シ'];
  const MIDI_MIN = 36, MIDI_MAX = 96;
  // MIDI: C3=48, C4=60, C5=72, C6=84
  const INSTRUMENTS = [
    { id: 'piano', name: 'ピアノ', easy: [60, 71], hard: [48, 84] },
    { id: 'violin', name: 'バイオリン', easy: [60, 71], hard: [55, 84] },
    { id: 'guitar', name: 'ギター', easy: [60, 71], hard: [48, 83] },
    { id: 'trumpet', name: 'トランペット', easy: [60, 71], hard: [52, 84] },
    { id: 'flute', name: 'フルート', easy: [72, 83], hard: [60, 84] },
    { id: 'xylo', name: '木琴', easy: [72, 83], hard: [60, 84] },
    { id: 'musicbox', name: 'オルゴール', easy: [72, 83], hard: [72, 84] },
    { id: 'bass', name: 'ベース', easy: [48, 59], hard: [48, 59] },
  ];
  const LIFE = [
    { id: 'glass', name: '乾杯のグラス', sound: 'チーン', range: [84, 95] },
    { id: 'dog', name: '犬', sound: 'ワン', range: [60, 71] },
    { id: 'fart', name: 'オナラ', sound: 'ブッ', range: [48, 59] },
    { id: 'horn', name: 'クラクション', sound: 'プーッ', range: [60, 71] },
    { id: 'kettle', name: 'やかん', sound: 'ピーー', range: [84, 95] },
    { id: 'microwave', name: '電子レンジ', sound: 'チン', range: [72, 83] },
    { id: 'bell', name: '自転車のベル', sound: 'チリン', range: [84, 95] },
    { id: 'cat', name: '猫', sound: 'ニャー', range: [72, 83] },
  ];
  // やさしいの和音（根音を4オクターブ目に置いた基本形）
  const EASY_CHORDS = [[60, 64, 67], [65, 69, 72], [67, 71, 74], [69, 72, 76], [62, 65, 69], [64, 67, 71]];
  const TRIADS = [[0, 4, 7], [0, 3, 7]]; // 長三和音・短三和音
  const SEVENTHS = [[0, 4, 7, 10], [0, 4, 7, 11], [0, 3, 7, 10]]; // 属七・長七・短七
  const CHORD_ROOT = [48, 71]; // むずかしいの根音 C3〜B4

  const pc = (m) => ((m % 12) + 12) % 12;
  const isWhite = (m) => WHITE.includes(pc(m));
  const freq = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const noteName = (p) => NOTE_NAMES[pc(p)];
  const kindOf = (k) => INSTRUMENTS.find((x) => x.id === k) || LIFE.find((x) => x.id === k) || null;

  /** 範囲 [lo, hi] の MIDI（やさしいなら白い鍵盤だけ） */
  function candidates(lo, hi, easy) {
    const out = [];
    for (let m = lo; m <= hi; m++) if (!easy || isWhite(m)) out.push(m);
    return out;
  }
  function shuffle(a, rnd) {
    a = a.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  const pick = (a, rnd) => a[Math.floor(rnd() * a.length)];

  /** 11問を作る。diff: 'easy'|'hard'、rnd: () => [0,1) */
  function drawQuestions(diff, rnd) {
    const easy = diff === 'easy';
    const qs = [];
    let prevPc = -1;
    // 単音: 直前の問題と同じ音名は出さない
    const single = (s, k, lo, hi) => {
      const c = candidates(lo, hi, easy).filter((m) => pc(m) !== prevPc);
      const m = pick(c, rnd);
      prevPc = pc(m);
      qs.push({ s, k, m: [m] });
    };
    for (const ins of shuffle(INSTRUMENTS, rnd).slice(0, 4)) single(0, ins.id, ...(easy ? ins.easy : ins.hard));
    for (const lf of shuffle(LIFE, rnd).slice(0, 4)) single(1, lf.id, lf.range[0], lf.range[1]);
    if (easy) {
      for (const c of shuffle(EASY_CHORDS, rnd).slice(0, 3)) qs.push({ s: 2, k: 'chord', m: c.slice() });
    } else {
      const seen = new Set();
      for (let i = 0; i < 2; i++) {
        let root, q;
        do { root = CHORD_ROOT[0] + Math.floor(rnd() * (CHORD_ROOT[1] - CHORD_ROOT[0] + 1)); q = Math.floor(rnd() * TRIADS.length); } while (seen.has(pc(root) + ':' + q));
        seen.add(pc(root) + ':' + q);
        qs.push({ s: 2, k: 'chord', m: TRIADS[q].map((x) => root + x) });
      }
      const root = CHORD_ROOT[0] + Math.floor(rnd() * (CHORD_ROOT[1] - CHORD_ROOT[0] + 1));
      qs.push({ s: 2, k: 'chord', m: pick(SEVENTHS, rnd).map((x) => root + x) });
    }
    return qs;
  }

  /** 問題の正解（音名の集合、昇順） */
  const answerSet = (q) => Array.from(new Set(q.m.map(pc))).sort((a, b) => a - b);

  /** 問題の列が正しくなければ理由の文字列（engine の badMeta が使う） */
  function badQuestions(qs, diff) {
    const easy = diff === 'easy';
    if (!Array.isArray(qs) || qs.length !== N_Q) return '問題の数';
    for (let i = 0; i < N_Q; i++) {
      const q = qs[i];
      if (!q || q.s !== STAGES[i] || !Array.isArray(q.m)) return '問題' + (i + 1);
      if (!q.m.every((m) => Number.isInteger(m) && m >= MIDI_MIN && m <= MIDI_MAX)) return '問題' + (i + 1);
      if (q.s === 2) {
        if (q.k !== 'chord') return '問題' + (i + 1);
        const n = q.m.length, set = new Set(q.m.map(pc));
        if (!(n === 3 || n === 4) || (easy && n !== 3) || set.size !== n) return '問題' + (i + 1);
      } else {
        const list = q.s === 0 ? INSTRUMENTS : LIFE;
        if (!list.some((x) => x.id === q.k) || q.m.length !== 1) return '問題' + (i + 1);
        if (easy && !isWhite(q.m[0])) return '問題' + (i + 1);
      }
    }
    return null;
  }

  /** 出題画面のヒント */
  function hint(q) {
    if (q.s === 0) { const k = kindOf(q.k); return k ? k.name : '？？？'; }
    if (q.s === 1) return '？？？';
    return q.m.length + 'つの音';
  }
  /** 正解発表の正体と一言（生活音だけ一言） */
  function reveal(q) {
    const names = answerSet(q).map((p) => NOTE_NAMES[p]);
    if (q.s === 2) return { title: 'ピアノの和音', line: '「' + names.join('・') + '」でした' };
    const k = kindOf(q.k);
    if (q.s === 0) return { title: k.name, line: '' };
    return { title: k.name, line: 'この' + k.name + 'は「' + names[0] + '」でした' };
  }

  const api = {
    N_Q, STAGES, STAGE_NAMES, WHITE, NOTE_NAMES, MIDI_MIN, MIDI_MAX, INSTRUMENTS, LIFE, EASY_CHORDS, TRIADS, SEVENTHS, CHORD_ROOT,
    pc, isWhite, freq, noteName, kindOf, candidates, drawQuestions, answerSet, badQuestions, hint, reveal,
  };
  if (isNode) module.exports = api;
  else root.DQ = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
