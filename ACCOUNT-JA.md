# RamyaPaint 13　Rato Lab アカウントの設定と更新

## 最初に確認すること

既存の Firebase プロジェクト `ramyachat-260313` と UID を維持します。RamyaChat で登録済みの人は同じログイン方法を選べます。ログインセッションはアプリごとに独立しています。RamyaChat 自体のコードは変更していません。共有プロジェクトのため、パスワードの変更やメール確認状態は両方に影響します。

Web・アプリとも「クラウド」からメール登録、確認メール再送、ログイン、パスワード再設定、Google ログイン、ログアウト、使用量、保存履歴を利用できます。端末への保存は自動、クラウドへの追加保存は手動です。ログアウト後も端末内の作品は残ります。復元は別作品になります。メール未確認のアカウントにはサーバーも 403 を返します。以前からメール未確認の利用者もメール確認が必要です。新規登録フォームは8文字以上とし、プロジェクトのパスワードポリシーも適用されます。Web はタブのセッション、アプリはメモリ内で認証を保持します。

## 1　Google のログイン先を変更

1. Firebase Console で Rato Lab の Hosting を開き、既存サイトの状況を確認します。既存サイトの内容を上書きせず、認証用のホスト `auth.ratolab.uk` を同じプロジェクトの Hosting に接続します。必要なら専用の Hosting サイトを用意します。RamyaPaint 本体は引き続き自宅サーバーで配信します。
2. Cloudflare DNS では Firebase から指定された所有権確認・接続用レコードのみを追加します。接続先は DNS のみとし、証明書発行と接続完了を待ちます。既存の Tunnel、ルートドメイン、Chat 用レコードは維持します。対象名に既存レコードがあれば用途を確認してから作業します。
3. Firebase Authentication の設定で承認済みドメインに `auth.ratolab.uk` と `ramyapaint.ratolab.uk` があるか確認し、不足分を追加します。ログイン方法の Google とメール / パスワードを有効にします。
4. Google Cloud の Google Auth Platform → クライアントで、Firebase Authentication の Google プロバイダが使うウェブクライアント ID と一致するものを開きます。承認済みのリダイレクト URI に `https://auth.ratolab.uk/__/auth/handler` を追加します。従来の URI は維持します。Google のブランディングのアプリ名に旧名が残る場合は、共有サービスへの影響を確認して Rato Lab を指定します。変更の審査が必要な場合があります。表示文言の最終決定は Google 側です。
5. Firebase Authentication のメールテンプレートでも送信者名、本文、リンクを確認します。認証メールの送信元やリンクのドメインは別設定です。共有テンプレートは RamyaChat にも適用されるため、アプリ固有の文言を入れないでください。
6. 上記の準備が整ってから、サーバーの既存 .env に次の1行を追加します。旧認証ドメインに戻す場合はこの行を取り除き、再ビルドします。

```dotenv
PAINT_AUTH_DOMAIN=auth.ratolab.uk
```

PAINT_FIREBASE 内の既存の Web 設定、ALLOWED_UIDS=*、DB_PASSWORD は維持します。プロジェクト ID は変更しません。独自ドメインの準備中でも追加行を省けば既存ドメインで動作します。

[Google ログインの独自ドメイン](https://firebase.google.com/docs/auth/web/google-signin#customizing-the-redirect-domain-for-google-sign-in) · [認証メールの独自ドメイン](https://firebase.google.com/docs/auth/email-custom-domain)

## 2　サーバーに反映

第12版からの更新には [保存方式の変更と切り替え手順](STORAGE-JA.md) を使用してください。新規構築では README.md のクラウド設定も確認します。

## 3　Android と iOS

Mac の新版プロジェクト直下で実行します。npm run build は PAINT_FIREBASE をシェルに設定していない状態で行います。これにより単体 HTML と native/html.ts が生成されます。Web の公開用ビルドは Docker 内で別途実行されます。

```bash
npm ci
npm run build
cd native
npm ci
cp -n .env.example .env.local
nano .env.local
```

- EXPO_PUBLIC_PAINT_API_KEY と EXPO_PUBLIC_PAINT_APP_ID に同じ Firebase プロジェクトの RamyaPaint Web の apiKey と appId を指定します。両方がそろうとアプリのクラウドボタンが有効になります。ここでは Firebase JS SDK を使います。
- EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID に同プロジェクトのウェブ用 OAuth クライアント ID を設定します。Android では com.ratolab.ramyapaint の署名証明書の SHA-1 を Firebase に登録します。開発用と Google Play アプリ署名用を区別します。
- iOS では EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID に com.ratolab.ramyapaint 用 iOS OAuth クライアント ID を追加します。app.config.js が URL スキームを設定します。Google ボタンは該当 OS の ID を設定した場合に表示します。
- EXPO_PUBLIC は配布物に含まれます。管理用 JSON、OAuth クライアントシークレット、DB パスワード、作品の暗号鍵は厳禁です。旧版のローカル設定ファイルは別保管してください。Google ログインにはネイティブモジュールを含むビルドが必要です。Expo Go での Google ログインは対象外です。

```bash
npx tsc --noEmit
npx expo run:android
```

iOS では Xcode のある Mac で native 内から npx expo run:ios を実行します。既存のネイティブプロジェクトを手動で編集済みのときは変更を退避し、設定を比較してから反映します。

## 4　後日の実機テスト

- 新しいメールで登録し、確認前の保存拒否、確認メールの再送、確認後の追加保存を試します。既存ユーザーではログインと再設定を確認します。再設定メールはテスト用のアカウントで試します。
- Google のログイン先を確認し、Web で追加保存した作品を同じ UID のアプリで復元します。別 UID で履歴が表示されないことも確認します。
- 実機で大きな画像、通信中断と再送、サインアウト後のローカルデータを確認します。共有端末では作品の扱いに注意してください。
- テストは本番の鍵を使いません。ルートと server で npm ci 後、ルートで npm run build、npx playwright install chromium、npm test、npm run test:cloud を実行します。tests/account.mjs は Firebase API とネイティブ連携を模擬しています。

[Firebase メール認証](https://firebase.google.com/docs/auth/web/password-auth) · [Expo Google ログイン](https://docs.expo.dev/guides/google-authentication/)
