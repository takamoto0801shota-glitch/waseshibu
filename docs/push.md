# AstroFocus — PWA + Web Push

## なぜ必要か

従来は Service Worker 内の `setInterval` / ページの `setTimeout` だけで通知していた。
アプリがバックグラウンド（Instagram など）にいると SW が止まり、再開時にまとめて届く。

本実装は **サーバーが `fire_at` を持ち、Web Push で端末へ届ける**。

```
休憩開始 → /api/push/schedule（ends_at 保存）
        → Railway Cron が毎分 /api/push/dispatch
        → Web Push Service → Service Worker push → OS 通知
```

## セットアップ手順

### 1. Supabase SQL

`supabase/push_schema.sql` を SQL Editor で実行。

### 2. VAPID キー

```bash
npx web-push generate-vapid-keys
```

`.env.local` / Railway Variables に:

- `NEXT_PUBLIC_VAPID_PUBLIC_KEY`
- `VAPID_PRIVATE_KEY`
- `VAPID_SUBJECT`（例: `mailto:you@example.com`）
- `SUPABASE_SERVICE_ROLE_KEY`（dispatch 用）
- `CRON_SECRET`

### 3. 外部 Cron（推奨: cron-job.org）

**必ず `https://` で叩くこと。** `http://` だと Railway が
`301 → https://.../api/push/dispatch` を返し、一部の cron クライアントが
Authorization を落としたり POST を壊したりします。

末尾スラッシュも付けないこと（`/api/push/dispatch/` は Next.js が `308` で正規化する）。

1 分ごとに:

```
POST https://atlas-production-c8d3.up.railway.app/api/push/dispatch
Authorization: Bearer <CRON_SECRET>
```

| 設定 | 値 |
|------|-----|
| URL | `https://atlas-production-c8d3.up.railway.app/api/push/dispatch` |
| Method | `POST` |
| Header | `Authorization: Bearer <CRON_SECRET>` |
| Schedule | `* * * * *`（毎分） |

期待レスポンス:
- 正しい secret → `200`
- 間違った secret → `401`（`/login` への redirect ではない）

## 使い方（ユーザー）

1. Google ログイン
2. **マイページ →「通知を有効にする」**（iPhone は先にホーム画面追加）
3. テスト通知で確認
4. 休憩を開始し、アプリを閉じても終了時に OS 通知が来る

## API

| Method | Path | 説明 |
|--------|------|------|
| GET | `/api/push/vapid-public-key` | 公開鍵 |
| POST/DELETE | `/api/push/subscribe` | 購読の保存/削除 |
| POST | `/api/push/schedule` | 予約 |
| POST | `/api/push/cancel` | グループ取消 |
| POST | `/api/push/dispatch` | 期限到来分を送信（Cron） |
| POST | `/api/push/test` | 自分へテスト送信 |

## iPhone 注意

- iOS 16.4+
- **ホーム画面に追加した PWA** でのみ Web Push が動く（Safari タブ単体では不可）
- ロック画面でも Push は届く（ユーザーが許可した場合）

## ローカル補助

フォアグラウンド中の補助として、従来の SW IndexedDB スケジューラも残している。
本命はサーバー Push。
