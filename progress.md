# progress（再開したら最初に読む）

## 完了
- 雛形を作成（2026-12-02、`../ゲーム仕様書/tools/new_game.cjs`）。
- 仕様 v2（`docs/01_spec.md`。ユーザーの決定 U1・U2、仕様レビュー REVISE の反映 §10）。
- 実装: 問題のくじ `src/questions.js`、再生と点数 `src/engine.js`、音の合成 `src/audio.js`、ルールと記録 `src/game.js`、画面 `src/app.html`。
- `.\verify.ps1` PASS（8項目: ビルド・HTML 検査・ルール・くじ・点数と再生・音・結合・画面の通し）。
- 実装レビュー（REVISE 高0・中5・低8）を全部反映（仕様 §11）→ `.\verify.ps1` PASS。

## 実行中
- なし。

## ブロック中（ユーザー待ち）
- D3（殿堂に全員の成績を残すか、1人のときだけか）の確認。
- 公開の★（GitHub に `doremi` リポジトリ、Firebase ルールの貼り直し、Pages の設定）。

## 次にやること
1. 公開（`docs/02_setup.md` A〜C）。本物の Firebase で書き込み・拒否を確かめる。
2. 実機確認（`docs/02_setup.md` D）。音の作り込みは遊んでから。
