# AstroFocus

勉強を「始める」ためのアプリ。予約・お迎えラダー・通知で机に向かわせる。

**開発・確認は Railway 上で行います。** ローカル `npm run dev` は補助用途のみ。

## 開発フロー

```
Cursor（コード編集）
    ↓ git push
GitHub（main ブランチ）
    ↓ 自動デプロイ
Railway（本番環境）
```

1. Cursor で変更
2. `main` に push
3. Railway が自動ビルド・デプロイ（数分）
4. Railway の URL で動作確認

## リポジトリ

https://github.com/takamoto0801shota-glitch/waseshibu

## デプロイ URL

> Railway ダッシュボード → サービス → **Settings → Networking → Public URL**

| 環境 | URL |
|------|-----|
| Production | https://atlas-production-c8d3.up.railway.app |

## 技術スタック

- Next.js 15 + TypeScript + Tailwind CSS v4
- Zustand（localStorage: `waseshibu-v6`）
- Supabase Auth（Google ログイン）
- Railway（ホスティング）

## 画面フロー（現行）

```
/ → /home（予約：日・終了時刻・勉強内容）
    → お迎えラダー通知
    → /pickup-complete
自由時間: /break ・ /session
設定: /mypage ／ 記録一覧: /records
```

計測セットアップ（`/study`）と宇宙マップ（`/cosmos` など）はフラグ／方針によりホームへ寄せています。

## 認証

**Supabase Auth + Google ログイン**。独自パスワードは不要。

セットアップ: [docs/認証セットアップ.md](./docs/認証セットアップ.md)

## 環境変数

| 変数 | 必須 | 説明 |
|------|------|------|
| `NEXT_PUBLIC_SUPABASE_URL` | **必須** | Supabase プロジェクト URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | **必須** | Supabase anon key |
| `OPENAI_API_KEY` | 任意 | 旧リズム API 用。未設定時はルールベース |
| `PORT` | 自動 | Railway が自動設定 |
| `NODE_ENV` | 自動 | Railway が `production` を設定 |

詳細は [`.env.example`](./.env.example) を参照。

## ドキュメント

- [仕様書](./docs/仕様書.md)（旧 Desire OS 記述あり。現行は開始特化）
- [開発ガイド](./docs/開発ガイド.md)
- [Push](./docs/push.md)

## ローカル開発（任意）

```bash
npm install
cp .env.example .env.local
npm run dev
```

本番確認は Railway URL を使用してください。
