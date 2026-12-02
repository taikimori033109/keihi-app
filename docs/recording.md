# デモの画面録画(README の GIF)の作り方

ガイドツアーをたどる様子を録画し、GIF にして `docs/demo.gif` に置きます。Mac で行う手順です。

## 1. 録画する

1. `pnpm dev` で開発サーバーを起動し、ブラウザで http://localhost:5173 を開く
2. ウィンドウを横 1280px くらいにする(GIF が大きくなりすぎないように)
3. 「データ」→「初期データに戻す」(ツアーは初期データのとき案内どおりに見られる)
4. `⌘ + Shift + 5` →「選択部分を収録」でブラウザの中だけを囲み、「収録」
5. ホームの「ガイドツアーを始める」から、各手順を 3〜4 秒ずつ見せながら「次へ」で最後まで進める
   - 「法人カード」の手順では「自動で突合」を押し、「仕訳」の手順では期間を 2026/11 にすると見ばえがよい
6. メニューバーの停止ボタンで止める(デスクトップに `.mov` ができる)

## 2. GIF にする

```bash
brew install ffmpeg   # はじめてのときだけ
ffmpeg -i ~/Desktop/画面収録*.mov \
  -vf "fps=8,scale=960:-1:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=128[p];[s1][p]paletteuse=dither=bayer" \
  docs/demo.gif
```

- 10MB を超えるときは `fps=6`・`scale=800:-1` に下げる
- 個人の情報(ほかのタブ・通知・ブックマーク)が映り込んでいないか、GIF を開いて確かめる

## 3. README に載せる

`docs/demo.gif` を置いたら、README の見出しの下に次の 1 行を足す。

```markdown
![デモ(ガイドツアー)](docs/demo.gif)
```
