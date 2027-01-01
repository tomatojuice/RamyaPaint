# RamyaPaint

絵とノートを一つの作品にまとめられる、Rato Lab のペイントアプリです。ノートに挿入した絵をタップすると、元のページに戻ってレイヤーを編集できます。

[Web版を開く](https://ramyapaint.ratolab.uk/) · [使い方](https://ramyapaint.ratolab.uk/help.html) · [Rato Lab](https://ratolab.uk/)

## はじめての方へ

1. 見本の「春の夕凪」を開き、スケッチレイヤーに線を描きます。
2. 本のアイコンでノートを開き、文章を書いて「このページを挿入」を選びます。
3. 絵をタップして線を描き足し、もう一度ノートを開いて確認します。

写真の配置や回転、文字入れ、図形、複数ページの編集にも対応しています。地球儀から日本語を含む8言語を選べます。

## 保存と書き出し

描画とノートにはログイン不要です。端末に自動保存した作品は別の端末に自動同期されません。必要な作品は書き出すか、ログインして Ramya Cloud の「現在の作品を追加保存」を選んでください。

| 目的 | 形式 |
| --- | --- |
| レイヤー、画像、ノートを保って再編集 | .rpaint |
| 表示中のページを共有 | PNG / JPEG |
| 絵の全ページをまとめて印刷 | PDF |
| ノートの文章を取り出す | TXT |

## アカウントとサポート

RamyaChat と Rato Lab アカウントを共有しています。アカウントを残したまま RamyaPaint のクラウドデータのみの削除も申請できます。個人情報を含むお問い合わせは公開 Issue に書き込まないでください。

| ご案内 | 日本語 | English |
| --- | --- | --- |
| 利用規約 | [利用規約](https://tomatojuice.github.io/RamyaPaint/TERMS.html) | [Terms of Service](https://tomatojuice.github.io/RamyaPaint/TERMS_en.html) |
| 個人情報 | [プライバシーポリシー](https://tomatojuice.github.io/RamyaPaint/PRIVACY_POLICY.html) | [Privacy Policy](https://tomatojuice.github.io/RamyaPaint/PRIVACY_POLICY_en.html) |
| 削除申請 | [アカウントと関連データの削除](https://tomatojuice.github.io/RamyaPaint/delete-account.html) | [Account deletion](https://tomatojuice.github.io/RamyaPaint/delete-account_en.html) |

- [お問い合わせ](mailto:ratolab@proton.me)

## ローカルで試す

Node.js 24 と npm を使います。クラウドの設定を省略して Web 版を試せます。

```sh
npm ci
npm run build
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist
```

[ローカルの Web 版](http://127.0.0.1:8080/) を開きます。単体版は `standalone/RamyaPaint.html` に生成されます。

### Android

先にルートでビルドして `native/html.ts` を生成します。JDK 17、Android SDK と USB デバッグを許可した実機を用意してください。

```sh
cd native
npm ci
npx expo run:android --device
```

エディターを変更したらルートで再度ビルドしてください。認証設定や署名鍵は各自の環境で管理します。

[開発とテスト](DEVELOPMENT-JA.md) · [認証設定](ACCOUNT-JA.md) · [ストレージ](STORAGE-JA.md)

## 配布と権利

このリポジトリにはオープンソースライセンスを設定していません。第三者のライブラリと素材にはそれぞれの利用条件が適用されます。
