# RamyaPaint 13　自宅サーバーで作品を確認する

Web とスマホの保存 API は第12版と共通です。認証、端末保存、手動バックアップ、別作品としての復元を維持します。RamyaChat への送信や自動共有はありません。

## 変更と注意点

- 作品の実ファイルをホストの `uploads/<UID>/` に平文で保存します。元画像は `assets`、プレビューは `thumbnails`、レイヤーなどの構成は `documents`、ノートの本文と書式は `notes` の JSON に入ります。通常の UID 以外の特殊な文字を含む場合はフォルダ名をハッシュ化します。
- ファイル名は最初に保存した作品名の安全な部分と UUID です。複数の履歴で共有するため、改名しても過去の名前が残ります。サンプル作品や手描きだけの場合は元写真がないことがあります。完成画像が必要ならアプリから PNG 等を書き出します。
- SFTP で閲覧できます。上書き・削除・改名はしないでください。共有する全履歴に影響します。ユーザー投稿は信頼できないファイルとして扱います。アップロード領域を静的配信、Tunnel、公開共有に追加しないでください。サーバー管理者、バックアップを読める人、SFTP クライアントのキャッシュから内容が見えるため、利用者への説明とアクセス権を確認してください。
- 厳密な重複排除の単位は同一 UID・同じ論理ファイル名とチャンク列です。画像の論理名は内容ハッシュと拡張子です。4 MiB 単位で不足分だけを送信します。単一チャンクは同一ファイルシステム上のハードリンクを使い、分割ファイルは順番に結合し、確定後に一時データを削除します。画像のデコードや再圧縮は行いません。
- 内容の一部だけが同じ別ファイルは、各々の完成サイズを消費します。分割ファイルの結合時は一時的に追加のディスク容量と読み書きが必要です。上限は UID ごとに 2 GiB・2,000 履歴、1保存 256 MiB、仮置き 2,200 チャンクです。仮置きは使用量に含み、24時間経過後に定期清掃します。同時転送・確定の受付上限は1プロセス8リクエストです。429 の場合は少し待って再試行してください。
- PostgreSQL に履歴と実ファイルの対応・チャンク位置を記録します。保守バックアップ時は paint の書き込みを停止し、DB と uploads 全体（隠しファイルも含む）を同じ時点で保全します。.ramyapaint-store は DB と保存先を照合します。紛失・不一致の場合は対応するバックアップを確認してください。

## 1　Ubuntu で旧版を確認

テスト作品の削除はアプリで行います。残す作品は先に .rpaint に書き出します。DB を削除・初期化する必要はありません。

```bash
cd /srv/apps/ramyapaint
id -u
sudo docker compose exec -T db psql -U paint -d paint -c 'SELECT count(*) AS old_backups FROM rp_backups;'
```

old_backups が 0 の場合だけ進みます。履歴が残っている場合は v12 を継続してください。v13 は旧履歴を検出すると起動を中止します。旧版の files ボリューム、paint.key、.env、firebase-admin.json はそのまま保管します。旧版の DB と files も事前にバックアップしてください。

以下は ramya の UID が 1000 で通常の Docker を使用する前提です。異なる場合は先にホストとコンテナの所有者を確認します。既存の uploads がある場合は内容を確認し上書きしないでください。

```bash
cd /srv/apps/ramyapaint
mkdir -m 700 uploads
old=$(mktemp -d "$HOME/ramyapaint-v12.XXXXXX")
echo "$old"
cp -p Dockerfile compose.yaml .dockerignore "$old/"
mkdir "$old/server"
cp -p server/{index,storage,runtime}.mjs "$old/server/"
sudo docker image tag "$(sudo docker compose images -q paint | head -1)" ramyapaint-paint:before-v13
```

各コマンドが成功したことと表示された退避先を確認します。

## 2　Mac から差分を転送

ZIP を新しい場所に展開し、中の RamyaPaint フォルダで実行します。現在のサーバーが v12 の場合、以下のファイルだけで更新できます。

```bash
dst=user@server.example.org:/srv/apps/ramyapaint
rsync -avh Dockerfile compose.yaml .dockerignore "$dst/"
rsync -avh server/index.mjs server/storage.mjs server/runtime.mjs "$dst/server/"
```

## 3　Ubuntu で切り替え

```bash
cd /srv/apps/ramyapaint
sudo docker compose config -q &&
sudo docker compose build paint &&
sudo docker compose up -d --no-deps paint
sudo docker compose ps
sudo docker compose logs --tail=30 paint
curl -I http://127.0.0.1:3180/
curl -i http://127.0.0.1:3180/backup
curl -i http://127.0.0.1:3180/uploads/.ramyapaint-store
```

起動後、順に 200、401、404 を確認します。エラー時は次に進まずログを確認してください。DB は再作成しません。

## 4　確認

写真とノートを入れてクラウド保存し、SFTP で /srv/apps/ramyapaint/uploads/ を更新してください。ノートだけ変更して再保存し、写真が増えず両方の履歴を復元できることを確認します。一方のテスト履歴を消した後にも残る履歴から写真を復元できることを確認します。実機の CPU、メモリ、ブロック I/O は保存前と保存中に次のコマンドで比較できます。

```bash
sudo docker stats ramyapaint-paint-1 ramyapaint-db-1
```

監視は Control + C で終了します。次の読み取り専用 SQL では直近の履歴と実ファイルが対応します。

```bash
sudo docker compose exec -T db psql -U paint -d paint -c "
SELECT h.title, h.created AT TIME ZONE 'Asia/Tokyo' AS jst, f.path, f.bytes
FROM rp13_history h JOIN rp13_links l USING(owner,id)
JOIN rp13_files f USING(owner,token)
ORDER BY h.created DESC, f.path LIMIT 30;"
```

## 戻す場合

v13 で新たに保存した作品は v12 から見えません。必要な作品は切り戻し前に .rpaint でも保全します。uploads と DB はそのまま残します。同じ SSH セッションで old の値を確認し、再接続した場合は手順1で表示された退避先を old に再設定します。

```bash
cd /srv/apps/ramyapaint
test -f "${old:?}/compose.yaml" &&
cp -p "$old"/{Dockerfile,compose.yaml,.dockerignore} . &&
cp -p "$old"/server/*.mjs server/ &&
sudo docker image tag ramyapaint-paint:before-v13 ramyapaint-paint:latest &&
sudo docker compose up -d --no-deps --no-build --force-recreate paint
```

イメージ名は現在の Compose プロジェクト名 ramyapaint を前提とします。旧版で保存を再開したら、再び切り替える前に旧履歴の確認が必要です。

## 開発テスト

Node 24 で npm ci、npm ci --prefix server、npm run lint、npm run build、npm run test:cloud を実行します。ブラウザテストは Chromium を用意して npm test です。追加の同時実行・100 MiB 模擬試験は使い捨ての PostgreSQL 16 を用意し、RP_TEST_DATABASE にその接続 URI を設定して node server/test.mjs を実行します。本番 DB をテストに使わないでください。
