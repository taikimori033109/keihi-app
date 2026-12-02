# 開発ルール(Claude Code 向け)

- 応答・コメント・ドキュメントは日本語で書く
- `main` に直接コミットしない。作業ごとにブランチ(`feature/…` `fix/…`)を切り、プッシュまで行う。PR は人が作る
- コミット前に必ず `pnpm typecheck` と `pnpm test` を通す
- 動作確認は `pnpm dev`(http://localhost:5173)
- パスワード・API キー・トークンをコード・ドキュメント・コミットに書かない
- 実在の人名・メールアドレス・組織固有の情報をコードやテストデータに入れない(ダミーを使う)
- アプリ名は `src/app-info.ts` の 1 か所で管理する

## 設計の約束

- サーバーは持たない(GitHub Pages に置く静的サイト)。データはブラウザの IndexedDB に保存する
- 画面と業務ロジックは `src/data/repository.ts` のインターフェースだけで保存先に触れる
- 業務データは必ず `companyId` を持ち、画面に出すときは `src/data/scope.ts` で会社ごとに絞る
- 保存するデータの形を変えるときは `DATA_VERSION` を上げ、`migrate` に古い版からの変換を足す
- 業務の計算(承認経路・税・仕訳など)は `src/domain/` の純粋関数にし、テストを書く
- 見た目は `src/index.css` の決まり(ブランドはインディゴ → バイオレット、状態は下書き=グレー・承認待ち=アンバー・差し戻し=ローズ・承認済み=エメラルド)に合わせる。ボタン・カード・リンク・見出しは `btn-primary` `btn-secondary` `btn-danger` `card` `link` `page-title` を使う

## クラウド(Claude Code on the web・スマホ)で作業するとき

- セッション開始時に `scripts/cloud-setup.sh` が依存を入れる(`.claude/settings.json` の SessionStart フック。ローカルでは何もしない)
- `pnpm dev` のプレビューは見られない。確認は `pnpm typecheck`・`pnpm test`・`pnpm build` で行い、画面の確認は `main` に入って GitHub Pages に公開されてから
- PR を作ると GitHub Actions が型チェック・テスト・ビルドを回す。作業の終わりに、ブランチ名と変更の要点を短く伝える(人がスマホの GitHub アプリで PR を作ってマージする)
