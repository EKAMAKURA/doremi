/* この音ドーレだ？: Firebase ルール・記録の読み書き・進行の当番（仕様 docs/01_spec.md §4〜§5）
 * 進行の計算は engine.js、問題のくじは questions.js、通信の部品は famnet.js。ブラウザでは window.GAME、Node では module.exports。 */
(function (root) {
  'use strict';
  const isNode = typeof module !== 'undefined' && module.exports;
  const F = isNode ? require('./famnet.js') : root.FAMNET;
  const E = isNode ? require('./engine.js') : root.DEN;
  const Q = isNode ? require('./questions.js') : root.DQ;
  const ID = 'doremi'; // Firebase 上の置き場所 {家族キー}/doremi （台帳 games.json の id と同じ）

  /** Firebase ルール（{家族キー}/doremi の部分）。共通の道具（ゲーム仕様書/tools/make_rules.cjs）が全ゲーム分にまとめる */
  function rules(fk) {
    const base = fk + '/' + ID;
    const cur = "root.child('" + base + "/current').val() === $tid";
    const open = "!root.child('" + base + "/tables/' + $tid + '/after').exists()";
    const once = (extra) => '!data.exists() && ' + cur + ' && ' + open + (extra ? ' && ' + extra : '');
    const tNow = "newData.child('t').val() === now";
    const str = (p, max) => "newData.child('" + p + "').isString() && newData.child('" + p + "').val().length <= " + max;
    const optStr = (p, max) => "(!newData.child('" + p + "').exists() || (" + str(p, max) + '))';
    const enumOf = (p, vals) => '(' + vals.map((v) => "newData.child('" + p + "').val() === " + JSON.stringify(v)).join(' || ') + ')';
    const num = (p, lo, hi) => "newData.child('" + p + "').isNumber() && newData.child('" + p + "').val() >= " + lo + " && newData.child('" + p + "').val() <= " + hi;
    const qOk = '$i.matches(/^1?[0-9]$/)'; // 問題の番号 0〜19（10 より大きい番号は再生が無視。RTDB の正規表現で | や {n,m} を使わない）
    const only = (names, extra) => { const o = {}; for (const n of names) o[n] = { '.validate': true }; o.$other = { '.validate': false }; return Object.assign(o, extra || {}); };
    const hallTid = "newData.child('tid').val()", hallBy = "newData.child('by').val()";
    return {
      presence: { $pid: Object.assign({ '.write': true, '.validate': "newData.hasChildren(['name','lastSeen']) && " + str('name', 12) + " && newData.child('lastSeen').isNumber() && " + optStr('icon', 20) }, only(['name', 'lastSeen', 'icon'])) },
      settings: Object.assign({
        '.write': true,
        '.validate': "newData.hasChildren(['diff','mode','sound']) && " + enumOf('diff', E.DIFFS) + ' && ' + enumOf('mode', E.MODES) + ' && ' + enumOf('sound', E.SOUNDS),
      }, only(['diff', 'mode', 'sound'])),
      current: {
        '.write': '!data.exists() || !newData.exists()',
        '.validate': "newData.isString() && root.child('" + base + "/tables/' + newData.val() + '/meta').exists()",
      },
      // 殿堂: 作るだけ（消さない・上書きしない）。current のゲームの参加者の分だけ。名前は tid_by
      hall: {
        $key: Object.assign({
          '.write': '!data.exists()',
          '.validate': "newData.hasChildren(['tid','name','by','diff','mode','score','correct','n','t']) && " + str('tid', 40) + ' && ' + str('by', 40) +
            " && $key === " + hallTid + " + '_' + " + hallBy +
            " && root.child('" + base + "/current').val() === " + hallTid +
            " && root.child('" + base + "/tables/' + " + hallTid + " + '/meta/names/' + " + hallBy + ').exists()' +
            ' && ' + str('name', 24) + ' && ' + enumOf('diff', E.DIFFS) + ' && ' + enumOf('mode', E.MODES) +
            ' && ' + num('score', 0, 5000) + ' && ' + num('correct', 0, Q.N_Q) + ' && ' + num('n', 1, E.MAX_PLAYERS) + ' && ' + tNow,
        }, only(['tid', 'name', 'by', 'diff', 'mode', 'score', 'correct', 'n', 't'])),
      },
      tables: {
        $tid: {
          '.write': '!newData.exists()', // テーブルごと消す（中止・片付け）だけ
          meta: Object.assign({
            '.write': '!data.exists()',
            '.validate': "newData.hasChildren(['players','names','host','diff','mode','sound','qs','ver','createdAt']) && newData.child('players/0').exists() && !newData.child('players/" + E.MAX_PLAYERS + "').exists() && newData.child('host').isString() && " +
              enumOf('diff', E.DIFFS) + ' && ' + enumOf('mode', E.MODES) + ' && ' + enumOf('sound', E.SOUNDS) +
              " && newData.child('qs/" + (Q.N_Q - 1) + "').exists() && !newData.child('qs/" + Q.N_Q + "').exists() && newData.child('ver').isNumber() && newData.child('createdAt').val() === now",
          }, only(['players', 'names', 'icons', 'host', 'diff', 'mode', 'sound', 'qs', 'ver', 'createdAt'])),
          answers: {
            $i: {
              $pid: Object.assign({
                '.write': once(qOk),
                '.validate': "newData.hasChildren(['a','ms','t']) && newData.child('a/0').exists() && " + num('ms', 0, E.MS_MAX) + ' && ' + tNow,
              }, only(['ms', 't'], { a: { $k: { '.validate': '$k.matches(/^[0-3]$/) && newData.isNumber() && newData.val() >= 0 && newData.val() <= 11' } } })),
            },
          },
          re: { $i: { $r: Object.assign({ '.write': once(qOk + " && ($r === 'r0' || $r === 'r1')"), '.validate': "newData.hasChildren(['p','t']) && " + str('p', 40) + ' && ' + tNow }, only(['p', 't'])) } },
          log: {
            $n: Object.assign({
              '.write': once('$n.matches(/^a[0-9]+$/)'),
              '.validate': "newData.hasChildren(['p','k','f','t']) && " + tNow + ' && ' + str('p', 40) + ' && ' + enumOf('k', E.KINDS) + ' && ' + str('f', 20),
            }, only(['p', 'k', 'f', 't'])),
          },
          after: Object.assign({
            '.write': '!data.exists() && ' + cur,
            '.validate': "newData.hasChildren(['k','by','t']) && " + tNow + ' && ' + enumOf('k', ['lobby', 'again']) + " && newData.child('by').isString()",
          }, only(['k', 'by', 't'])),
          $other: { '.validate': false },
        },
      },
      $other: { '.validate': false },
    };
  }

  // ---- 木を読む ----
  const arr = (v) => F.asArray(v);
  /** DB の tables/{tid} を整える（RTDB は配列を {0:…} で返すことがある）。meta が無ければ null */
  function parseTable(tid, raw) {
    if (!raw || !raw.meta) return null;
    const m = raw.meta;
    const meta = {
      players: arr(m.players), names: m.names || {}, icons: m.icons || {}, host: m.host, diff: m.diff, mode: m.mode, sound: m.sound,
      qs: arr(m.qs).map((q) => (q ? Object.assign({}, q, { m: arr(q.m) }) : q)), ver: m.ver, createdAt: m.createdAt,
    };
    const byNum = (o) => { const out = {}; if (o && typeof o === 'object') for (const k of Object.keys(o)) if (/^\d+$/.test(k) && o[k]) out[Number(k)] = o[k]; return out; };
    const answers = byNum(raw.answers);
    for (const k of Object.keys(answers)) for (const p of Object.keys(answers[k])) { const x = answers[k][p]; if (x && x.a && !Array.isArray(x.a)) answers[k][p] = Object.assign({}, x, { a: arr(x.a) }); }
    return { id: tid, meta, log: F.seq(raw.log, 'a'), answers, re: byNum(raw.re), after: raw.after || null };
  }
  /** 木から今のテーブルと状態。table が null なら待合室 */
  function derive(tree) {
    const tid = tree && tree.current;
    const table = tid && tree.tables ? parseTable(tid, tree.tables[tid]) : null;
    if (!table) return { table: null, st: null, verMismatch: false };
    if (table.meta.ver !== E.ENGINE_VER) return { table, st: null, verMismatch: true };
    return { table, st: E.replay(table.meta, table), verMismatch: false };
  }
  /** 設定（無い項目は既定。sound は端末の値 localSound を既定にする。最初は「それぞれのスマホ」） */
  function cleanSettings(s, localSound) {
    s = s || {};
    return {
      diff: E.DIFFS.includes(s.diff) ? s.diff : 'easy',
      mode: E.MODES.includes(s.mode) ? s.mode : 'calm',
      sound: E.SOUNDS.includes(s.sound) ? s.sound : E.SOUNDS.includes(localSound) ? localSound : 'each',
    };
  }
  const cut = (s, n) => Array.from(String(s)).slice(0, n).join('');
  const hallKey = (tid, pid) => tid + '_' + pid;
  /** 殿堂に残す1件（final の状態から） */
  function hallEntry(table, st, pid) {
    return { tid: table.id, name: cut(st.names[pid] || '？', 12), by: pid, diff: table.meta.diff, mode: table.meta.mode, score: st.total[pid] || 0, correct: st.correct[pid] || 0, n: st.P.length, t: F.SERVER_TIME };
  }

  // ---- 書く（拒否＝他の人が先に書いた → false） ----
  const tryPut = async (db, path, v) => { try { await db.put(path, v); return true; } catch (e) { return F.ignoreDenied(e); } };
  const Actions = {
    presence(db, pid, name, icon) {
      const v = { name: String(name).slice(0, 12), lastSeen: F.SERVER_TIME };
      if (icon) v.icon = String(icon).slice(0, 20);
      return db.put('presence/' + pid, v);
    },
    /** 設定を変える（全体を書く） */
    setSettings: (db, raw, patch, localSound) => db.put('settings', cleanSettings(Object.assign({}, cleanSettings(raw, localSound), patch), localSound)),
    /**
     * はじめる。online: 参加者 [{pid,name,icon}]（並びのまま）。host: 親（押した人。もう1回なら前の親）。rnd: 乱数。now: サーバー時刻
     * 戻り値: tid（自分が始めた）/ false（先に始められた）
     */
    async start(db, tree, online, host, rnd, now, localSound) {
      const n = online.length;
      if (n < E.MIN_PLAYERS || n > E.MAX_PLAYERS) throw new Error(E.MAX_PLAYERS + '人まで遊べます（いま' + n + '人）');
      const cur = tree && tree.current;
      for (const [old, tv] of Object.entries((tree && tree.tables) || {})) {
        const made = tv && tv.meta && typeof tv.meta.createdAt === 'number' ? tv.meta.createdAt : 0;
        if (old !== cur && (now == null || made < now - 60000)) await db.remove('tables/' + old).catch(F.ignoreDenied);
      }
      const s = cleanSettings(tree && tree.settings, localSound);
      const names = {}, icons = {};
      for (const p of online) { names[p.pid] = String(p.name).slice(0, 12); if (p.icon) icons[p.pid] = p.icon; }
      const players = online.map((p) => p.pid);
      const meta = { players, names, icons, host: players.includes(host) ? host : players[0], diff: s.diff, mode: s.mode, sound: s.sound, qs: Q.drawQuestions(s.diff, rnd), ver: E.ENGINE_VER, createdAt: F.SERVER_TIME };
      const tid = F.newId();
      await db.put('tables/' + tid + '/meta', meta);
      let ok = false;
      try { await db.put('current', tid); ok = true; } catch (e) { F.ignoreDenied(e); }
      if (!ok) {
        try {
          const c2 = await db.get('current');
          if (c2 && c2 !== tid && !(await db.get('tables/' + c2 + '/meta'))) { await db.remove('current'); await db.put('current', tid); ok = true; }
        } catch (e) { F.ignoreDenied(e); }
      }
      if (!ok) { await db.remove('tables/' + tid).catch(F.ignoreDenied); return false; }
      return tid;
    },
    /** 答え（一度だけ）。a: 音名の配列、ms: 反応時間 */
    answer: (db, tid, i, pid, a, ms) => tryPut(db, 'tables/' + tid + '/answers/' + i + '/' + pid, { a: a.slice(), ms: Math.max(0, Math.min(E.MS_MAX, Math.round(ms))), t: F.SERVER_TIME }),
    /** 親のスマホだけ: もう1回聞く（r0 → r1 の順に取る）。戻り値: 取れた番号（0/1）か -1 */
    async replay(db, tid, i, pid) {
      for (const k of [0, 1]) if (await tryPut(db, 'tables/' + tid + '/re/' + i + '/r' + k, { p: pid, t: F.SERVER_TIME })) return k;
      return -1;
    },
    /** 記録（next・to）を n 番に書く */
    act: (db, tid, n, a) => tryPut(db, 'tables/' + tid + '/log/a' + n, { p: a.p, k: a.k, f: a.f, t: F.SERVER_TIME }),
    writeHall: (db, table, st, pid) => tryPut(db, 'hall/' + hallKey(table.id, pid), hallEntry(table, st, pid)),
    /**
     * 最終結果のあと: k='lobby'／'again'。殿堂の書き残しを先に書いてから、after を先に書けた1人だけが実行。
     * もう1回は前の親を引き継ぐ（待合室にいれば）
     */
    async after(db, tree, table, st, k, pid, online, rnd, now, localSound) {
      const hall = (tree && tree.hall) || {};
      for (const p of st.P) if (!hall[hallKey(table.id, p)]) await Actions.writeHall(db, table, st, p);
      if (!(await tryPut(db, 'tables/' + table.id + '/after', { k, by: pid, t: F.SERVER_TIME }))) return false;
      if ((await db.get('current')) === table.id) await db.remove('current');
      if (k === 'lobby') return 'lobby';
      const host = online.some((p) => p.pid === table.meta.host) ? table.meta.host : pid;
      return Actions.start(db, Object.assign({}, tree, { current: null }), online, host, rnd, now, localSound);
    },
    async cleanup(db, tid) {
      if ((await db.get('current')) !== tid) return false;
      await db.remove('current').catch(F.ignoreDenied);
      return true;
    },
    async abort(db, tid) {
      if ((await db.get('current')) !== tid) return false;
      await db.remove('current').catch(F.ignoreDenied);
      await db.remove('tables/' + tid).catch(F.ignoreDenied);
      return true;
    },
  };

  /**
   * この端末が今書くべき進行の記録（誰が書いてもよい）。now はサーバー時刻
   * { kind:'to', n, f } / { kind:'hall', pid } / { kind:'cleanup' } / null
   */
  const TO_GRACE = 1500, AFTER_STALL = 8000;
  function duty(tree, table, st, now) {
    if (!table || !st || st.stopped) return null;
    if (table.after) return typeof table.after.t === 'number' && now >= table.after.t + AFTER_STALL ? { kind: 'cleanup' } : null;
    if (st.deadline != null && now >= st.deadline + TO_GRACE) return { kind: 'to', n: table.log.length, f: st.mark };
    if (st.phase === 'final') {
      const hall = (tree && tree.hall) || {};
      for (const p of st.P) if (!hall[hallKey(table.id, p)]) return { kind: 'hall', pid: p };
    }
    return null;
  }

  const api = { ID, TO_GRACE, AFTER_STALL, rules, parseTable, derive, cleanSettings, hallKey, hallEntry, Actions, duty };
  if (isNode) module.exports = api;
  else root.GAME = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
