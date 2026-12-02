# progress（再開したら最初に読む）

## 完了
- 雛形を作成（2026-12-02、`../ゲーム仕様書/tools/new_game.cjs`）。
- 仕様 v2（`docs/01_spec.md`。ユーザーの決定 U1・U2、仕様レビュー REVISE の反映 §10）。
- 実装: 問題のくじ `src/questions.js`、再生と点数 `src/engine.js`、音の合成 `src/audio.js`、ルールと記録 `src/game.js`、画面 `src/app.html`。
- `.\verify.ps1` PASS（8項目: ビルド・HTML 検査・ルール・くじ・点数と再生・音・結合・画面の通し）。
- 実装レビュー（REVISE 高0・中5・低8）を全部反映（仕様 §11）→ `.\verify.ps1` PASS。
- 2026-12-03 GitHub `doremi` に main（公開用 1f100f5）と source（9913cc8）を送った。`.site` は worktree。
- 2026-12-03 Firebase ルール貼り直し済み（ユーザー）。本物の Firebase で受付・拒否を22項目確認し全部 pass（presence・settings・meta・current・answers・re・log・hall の拒否・after）。settings は元に戻し、試験卓は削除。hall は消せないので受付側は試していない。

- 2026-12-03 公開（Pages・台帳「公開済み」・ホームにカード）。
- 2026-12-03 問題数を5問に（ユーザーの指示。仕様 U4・§12、コミット ec90adf、verify PASS）。**未公開**: ルールが変わる（qs 5問・correct 0〜5）ので、Firebase のルールの貼り直しのあとに deploy する。

## 実行中
- なし。

## 気になっている点
- （解決 2026-12-03）画面試験がまれに落ちる件: ステージ画面の「まもなく第1問」に試験の待ち条件 /第1問/ が当たり、鍵盤が出る前に押そうとしていた（10回中2回）。試験の待ち条件に鍵盤を足して15回連続 pass。本体の不具合ではない。

## ブロック中（ユーザー待ち）
- ★ Firebase のルールの貼り直し（合奏しまshow の役割の作り直しと一緒に1回で）。

## 次にやること
1. ルールの貼り直し → 本物の Firebase で5問の meta が受け付けられ11問が拒否されるのを確かめる → `.\deploy.ps1`。
2. 実機確認（`docs/02_setup.md` D）。音の作り込みは遊んでから。
