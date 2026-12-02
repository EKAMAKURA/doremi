// 画面コードの通し試験（ブラウザ無しで実行するため、最小限の DOM 代役を使う。仕様 §7、受け入れ基準 7）
// public/index.html の script をそのまま 2 人分の独立した環境で動かす。DOM 代役は yeah の試験と同じもの。
// 時計: 画面の Date と模擬サーバーの時計を同じ「ずらし量 SHIFT」で進める（時間切れは画面の当番が書く）。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const F = require('../src/famnet.js');
const G = require('../src/game.js');
const Q = require('../src/questions.js');
const E = require('../src/engine.js');
const { createMock } = require('./mock_rtdb.cjs');
const { combinedRules } = require(path.join(__dirname, '..', '..', 'ゲーム仕様書', 'tools', 'make_rules.cjs'));

let SHIFT = 0;
const RealDate = Date;
class ShiftDate extends RealDate {
  constructor(...a) { if (a.length) super(...a); else super(RealDate.now() + SHIFT); }
  static now() { return RealDate.now() + SHIFT; }
}

// ---- DOM 代役 ----
class Text { constructor(t) { this.nodeType = 3; this.data = String(t); this.parent = null; } get textContent() { return this.data; } }
class El {
  constructor(tag) { this.nodeType = 1; this.tagName = tag.toUpperCase(); this.attrs = {}; this.children = []; this.parent = null; this.ls = {}; this.style = {}; this.value = ''; this.checked = false; this.disabled = false; this._cls = new Set(); }
  get className() { return [...this._cls].join(' '); }
  set className(v) { this._cls = new Set(String(v || '').split(/\s+/).filter(Boolean)); }
  get classList() { const s = this._cls; return { toggle: (c, on) => (on ?? !s.has(c)) ? s.add(c) : s.delete(c), add: (c) => s.add(c), contains: (c) => s.has(c) }; }
  get id() { return this.attrs.id; }
  set id(v) { this.attrs.id = v; }
  set innerHTML(v) { this.children = []; this.html = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); }
  setAttribute(k, v) { if (k === 'value') this.value = v; else if (k === 'disabled') this.disabled = true; else if (k === 'class') this.className = v; this.attrs[k] = String(v); }
  get textContent() { return this.children.map((c) => c.textContent).join(''); }
  set textContent(v) { this.replaceChildren(new Text(v)); }
  append(...xs) { for (const x of xs) { const n = (x == null || typeof x !== 'object') ? new Text(String(x)) : x; n.parent = this; this.children.push(n); } }
  replaceChildren(...xs) { this.children = []; this.append(...xs); }
  addEventListener(t, f) { (this.ls[t] = this.ls[t] || []).push(f); }
  fire(t, ev) { for (const f of this.ls[t] || []) f(Object.assign({ type: t, target: this, preventDefault() {}, isComposing: false }, ev)); }
  all() { const out = []; const rec = (n) => { for (const c of n.children) if (c.nodeType === 1) { out.push(c); rec(c); } }; rec(this); return out; }
}
const isLocalUrl = (u) => { const h = new URL(String(u)).hostname; return h === '127.0.0.1' || h === 'localhost'; };
const localOnlyFetch = (u, o) => { if (!isLocalUrl(u)) throw new Error('試験で外部に接続しようとしました: ' + u); return globalThis.fetch(u, o); };
class LocalOnlyEventSource extends globalThis.EventSource {
  constructor(u, o) { if (!isLocalUrl(u)) throw new Error('試験で外部に接続しようとしました: ' + u); super(u, o); }
}
function makeEnv(origin, errors, label) {
  const store = new Map();
  const body = new El('body');
  const appEl = new El('div'); appEl.attrs.id = 'app';
  const toastEl = new El('div'); toastEl.attrs.id = 'toast';
  body.append(appEl, toastEl);
  const timers = [];
  const u = new URL(origin);
  const loc = { hash: u.hash, search: u.search, pathname: u.pathname, origin: u.origin, hostname: u.hostname, href: u.href, reload() {} };
  const ctx = {
    console: { log() {}, warn() {}, error: (...a) => errors.push(label + ': ' + a.map((x) => (x && x.stack) || x).join(' ')) },
    document: {
      createElement: (t) => new El(t), createTextNode: (t) => new Text(t),
      getElementById: (id) => body.all().find((e) => e.id === id) || null,
      addEventListener() {}, visibilityState: 'visible', body,
    },
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
    location: loc,
    history: { replaceState: () => { loc.hash = ''; } },
    navigator: {},
    confirm: () => true, prompt: () => {},
    setTimeout, clearTimeout, clearInterval,
    setInterval: (f, ms) => { const t = setInterval(f, ms); timers.push(t); return t; },
    Date: ShiftDate, performance: { now: () => ShiftDate.now() },
    URL, URLSearchParams, TextEncoder, TextDecoder, crypto: globalThis.crypto, atob, btoa, fetch: localOnlyFetch, EventSource: LocalOnlyEventSource,
    addEventListener() {},
  };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  return { ctx, appEl, toastEl, store, stop: () => timers.forEach(clearInterval) };
}

const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((x) => x[1]);
async function until(fn, label, ms = 8000) {
  const t0 = RealDate.now();
  while (RealDate.now() - t0 < ms) { const v = fn(); if (v) return v; await new Promise((r) => setTimeout(r, 15)); }
  throw new Error('timeout: ' + label);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const btn = (env, re) => env.appEl.all().find((e) => e.tagName === 'BUTTON' && re.test(e.textContent) && !e.disabled && e.style.display !== 'none');
const anyBtn = (env, re) => env.appEl.all().find((e) => e.tagName === 'BUTTON' && re.test(e.textContent));
const key = (env, p) => env.appEl.all().find((e) => e.tagName === 'BUTTON' && e.attrs['aria-label'] === Q.NOTE_NAMES[p]);
const has = (env, re) => re.test(env.appEl.textContent);
const noJunk = (users, where) => users.forEach((u) => assert.ok(!/null|undefined|NaN|\[object/.test(u.appEl.textContent), where + ': ' + u.name + ' の画面に null/undefined/NaN: ' + u.appEl.textContent.slice(0, 300)));

test('画面: 2人で 入口→待合室（設定）→ステージ→出題→正解発表→…→結果発表→もう1回→中止、殿堂', { timeout: 180000 }, async () => {
  const PASS = 'ui-doremi-pass-0123456789';
  const fk = await F.familyKey(PASS);
  const mock = createMock(combinedRules(fk), { clock: () => ShiftDate.now() });
  const dbPort = await mock.listen();
  const db = encodeURIComponent('http://127.0.0.1:' + dbPort);
  const errors = [];
  const names = ['はは', 'むすこ'];
  const users = names.map((name) => {
    const env = makeEnv('http://127.0.0.1:8080/doremi/?db=' + db + '&seed=42#' + encodeURIComponent(PASS), errors, name);
    env.name = name;
    for (const s of scripts) vm.runInContext(s, env.ctx, { filename: 'index.html' });
    return env;
  });
  const onUnhandled = (e) => errors.push('unhandled: ' + (e && e.stack || e));
  process.on('unhandledRejection', onUnhandled);
  const server = () => ((mock.tree() || {})[fk] || {})[G.ID] || {};
  const view = () => G.derive(server());
  /** 時計を進める（画面と模擬サーバーの両方） */
  const jumpTo = (serverT) => { const d = serverT - ShiftDate.now(); if (d > 0) SHIFT += d; };
  try {
    // 入口
    for (const u of users) {
      assert.ok(has(u, /ドーレだ/), '入口のタイトル');
      assert.ok(has(u, /消音モード/), '消音モードの注意');
      const input = u.appEl.all().find((e) => e.tagName === 'INPUT');
      input.value = u.name;
      btn(u, /部屋に入る/).fire('click');
    }
    // 待合室
    await until(() => users.every((u) => has(u, /待合室/) && has(u, /メンバー 2人/)), '待合室に2人');
    btn(users[0], /^やさしい$/).fire('click');
    btn(users[0], /^スピード$/).fire('click');
    await until(() => server().settings && server().settings.mode === 'speed', '設定が書かれた');
    await until(() => users.every((u) => has(u, /早く答えるほどボーナス/)), '設定が全員に出る');
    assert.ok(btn(users[1], /音のテスト/), '音のテスト');
    noJunk(users, '待合室');
    btn(users[1], /スタート（2人）/).fire('click');
    // ステージ
    await until(() => users.every((u) => has(u, /楽器ステージ/) && has(u, /いろいろな楽器/)), 'ステージの始まり');
    const meta = view().table.meta;
    assert.equal(meta.host, view().table.meta.players.find((p) => users[1].store.get('tu.pid') === p), '押した人が親');
    assert.equal(meta.diff, 'easy'); assert.equal(meta.mode, 'speed');
    let st = view().st;
    jumpTo(st.deadline + G.TO_GRACE + 50); // 当番が時間切れを書く
    await until(() => view().st.phase === 'q', '第1問へ');
    await until(() => users.every((u) => has(u, /第1問/) && key(u, 0)), '第1問の画面'); // ステージ画面の「まもなく第1問」にも当たるので、鍵盤が出るまで待つ
    // 音が鳴る前は鍵盤を押せない
    const ok0 = Q.answerSet(meta.qs[0])[0];
    key(users[0], ok0).fire('click');
    assert.ok(!btn(users[0], /で決定/), '音が鳴る前は選べない');
    assert.ok(key(users[0], 1).disabled, 'やさしいの黒い鍵盤は押せない');
    assert.ok(has(users[0], /もう1回聞く|タップして音を出す/));
    noJunk(users, '出題');

    /** 第 i 問に2人で答える（who に入っている人だけ） */
    async function answerQ(i, who) {
      st = view().st; assert.equal(st.phase, 'q'); assert.equal(st.i, i);
      jumpTo(st.A + 300);
      const q = meta.qs[i], ans = Q.answerSet(q);
      for (const [n, u] of users.entries()) {
        if (!who.includes(n)) continue;
        await until(() => key(u, ans[0]) && !u.appEl.all().find((e) => e.className.includes('locked')), u.name + ' の鍵盤が開く');
        if (q.s === 2) {
          key(u, ans[0]).fire('click');
          assert.ok(anyBtn(u, /あと2つ選んでね/) && anyBtn(u, /あと2つ選んでね/).disabled, '和音は N 個そろうまで決定できない');
          for (const p of ans.slice(1)) key(u, p).fire('click');
          key(u, ans[0]).fire('click'); // 一度外して
          key(u, ans[0]).fire('click'); // もう一度選ぶ
          await until(() => btn(u, /^これで決定$/), '和音の決定');
          btn(u, /^これで決定$/).fire('click');
        } else {
          key(u, ans[0]).fire('click');
          await until(() => btn(u, new RegExp('「' + Q.NOTE_NAMES[ans[0]] + '」で決定')), '単音の決定');
          btn(u, /で決定/).fire('click');
        }
      }
    }
    // 第1問: 2人とも答える → 早締め → 正解発表
    await answerQ(0, [0, 1]);
    await until(() => view().st.phase === 'ans', '早締め');
    await until(() => users.every((u) => has(u, /正体は/) && has(u, /正解/)), '正解発表');
    assert.ok(users.every((u) => anyBtn(u, /次の問題へ/).disabled), '正解発表の音のあいだは次へ進めない');
    noJunk(users, '正解発表');
    jumpTo(view().st.start + E.T.NEXT_MIN + 10);
    await until(() => btn(users[0], /次の問題へ/), '次の問題へが押せる');
    btn(users[0], /次の問題へ/).fire('click');
    await until(() => view().st.phase === 'q' && view().st.i === 1, '第2問へ');
    // 残り: 第2〜5問。はは は全部答え、むすこ は和音だけ答える（ほかは時間切れ）
    for (let i = 1; i < Q.N_Q; i++) {
      st = view().st;
      if (st.phase === 'stage') { jumpTo(st.deadline + G.TO_GRACE + 50); await until(() => view().st.phase === 'q', 'ステージ → 出題'); }
      await until(() => users.every((u) => has(u, new RegExp('第' + (i + 1) + '問'))), '第' + (i + 1) + '問の画面');
      const both = meta.qs[i].s === 2;
      await answerQ(i, both ? [0, 1] : [0]);
      if (!both) { await sleep(100); jumpTo(view().st.deadline + G.TO_GRACE + 50); }
      await until(() => view().st.phase === 'ans' && view().st.i === i, '第' + (i + 1) + '問の正解発表');
      jumpTo(view().st.deadline + G.TO_GRACE + 50); // 正解発表も時間で進む
      await until(() => view().st.phase !== 'ans' || view().st.i !== i, '次へ');
    }
    // 結果発表
    await until(() => users.every((u) => has(u, /結果発表/) && has(u, /もう1回！/)), '結果発表');
    st = view().st;
    const pids = users.map((u) => u.store.get('tu.pid'));
    assert.equal(st.correct[pids[0]], Q.N_Q);
    assert.ok(has(users[0], /絶対音感の持ち主/), '称号');
    assert.ok(has(users[0], /生活音ソムリエ/) && has(users[0], /早耳/) && has(users[0], /ニアピン賞/), '表彰');
    noJunk(users, '結果発表');
    await until(() => pids.every((p) => server().hall && server().hall[G.hallKey(view().table.id, p)]), '殿堂に2人分');
    const tid1 = view().table.id;
    // 時計を一気に進めたので、在席（15秒ごとの更新）を試験から書き直す（実際には時間どおりに更新される）
    for (const [n, p] of pids.entries()) await fetch('http://127.0.0.1:' + dbPort + '/' + fk + '/' + G.ID + '/presence/' + p + '.json', { method: 'PUT', body: JSON.stringify({ name: names[n], lastSeen: { '.sv': 'timestamp' } }) });
    await until(() => Object.values(server().presence || {}).every((x) => x.lastSeen >= ShiftDate.now() - 1000), '在席の書き直し');
    await sleep(100);
    // もう1回（押したのは はは だが、親は むすこ のまま）
    btn(users[0], /もう1回！/).fire('click');
    await until(() => view().table && view().table.id !== tid1 && view().st.phase === 'stage', 'もう1回');
    assert.equal(view().table.meta.host, pids[1], '親を引き継ぐ');
    await until(() => users.every((u) => has(u, /楽器ステージ/)), 'もう1回のステージ');
    // 中止
    btn(users[1], /ゲームを中止/).fire('click');
    await until(() => users.every((u) => has(u, /メンバー/)), '中止で待合室へ');
    // 殿堂
    btn(users[0], /殿堂を見る/).fire('click');
    await until(() => has(users[0], /最高点/) && has(users[0], /スピード/), '殿堂のページ');
    assert.ok(has(users[0], new RegExp(st.total[pids[0]].toLocaleString('ja-JP') + ' 点')), '最高点が出る');
    assert.ok(has(users[0], /全問正解した人/) && has(users[0], /はは/));
    // ひとりで の欄には2人の記録は出ない（U3）
    btn(users[0], /^ひとりで$/).fire('click');
    await until(() => has(users[0], /（ひとりで）の全問正解は、まだ誰もいない/), 'ひとりで の欄');
    assert.ok(!has(users[0], new RegExp(st.total[pids[0]].toLocaleString('ja-JP') + ' 点')), '2人の記録は ひとりで に出ない');
    noJunk(users, '殿堂');
    assert.deepEqual(errors, [], '画面のエラー');
  } finally {
    process.off('unhandledRejection', onUnhandled);
    users.forEach((u) => u.stop());
    await sleep(50);
    mock.close();
  }
});
