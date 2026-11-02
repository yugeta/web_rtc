# 定期メンテナンス

## Docker / Container Station の異常確認

### 1. コンテナの稼働状態を確認する

Container Station の一覧画面で、以下を確認します。

- `webrtc-sock` が `Up` になっているか
- `webrtc-coturn` が `Up` になっているか
- `Restarting (...)` と表示されていないか
- ポートが正しくマッピングされているか

ターミナルでの確認例:

```bash
docker ps -a
docker ps --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}"
```

特に `webrtc-sock` が `Restarting (1)` になっている場合は、起動失敗が発生している可能性が高いです。

### 2. ログを確認する

```bash
docker logs --tail 200 webrtc-sock
docker logs --tail 200 webrtc-coturn
```

重要な観点:

- `Missing required env`
- `JWT_SECRET`
- `GOOGLE_CLIENT_ID`
- `ADMIN_USER_IDS`
- `permission denied`
- `address already in use`
- `Error:`

上記のメッセージが出ている場合は、コンテナ起動時の失敗が発生している可能性があります。

### 3. 環境変数を確認する

```bash
docker exec -it webrtc-sock env | sort
```

確認したい項目:

- `GOOGLE_CLIENT_ID`
- `JWT_SECRET`
- `ADMIN_USER_IDS`
- `VAPID_PUBLIC_KEY`
- `VAPID_PRIVATE_KEY`
- `VAPID_SUBJECT`

`webrtc-coturn` 側でも必要に応じて確認します。

```bash
docker exec -it webrtc-coturn env | sort
```

### 4. サブドメインとポートの疎通を確認する

```bash
curl -I https://sock.mynt.work
curl -I https://sock.mynt.work/api/admin/health
curl -vk https://sock.mynt.work

nc -vz stun.mynt.work 3478
nc -vz stun.mynt.work 5349
```

期待する状態:

- `sock.mynt.work` が応答する
- `/api/admin/health` が 200 を返す
- `stun.mynt.work:3478` が開いている
- `stun.mynt.work:5349` が開いている

### 4.1. Nginx / NPM の実行中設定を確認する（最小確認）

`sock.mynt.work` の公開側がどの nginx で動いているかを確認する場合は、次のコマンドを使う。

```bash
docker ps --format "table {{.Names}}\t{{.Status}}"
docker exec nginx-proxy-manager nginx -T 2>/dev/null | grep -nE 'sock\.mynt\.work|proxy_pass|Access-Control-Allow|return 204|listen 443|listen 80'
```

この確認で重要な観点:

- `server_name sock.mynt.work;` が見えるか
- `proxy_pass http://sock:3001;` になっているか
- `return 204;` が見えるか
- `Access-Control-Allow-*` が見えるか

`proxy_pass http://sock.mynt.work:80;` になっていたり、`return 204;` が無ければ、公開側の nginx が正しく設定されていない。

> 重要: 実際にブラウザが使っている設定は、ローカルの nginx/conf ファイルではなく Nginx Proxy Manager の「Proxy Host」設定画面の実行中設定である。ローカルにある config を修正しても、NPM の active config が古いままなら意味がない。`docker exec nginx-proxy-manager nginx -T` で確認できる active config を優先する。

### 4.2. OPTIONS preflight の最小確認

CORS の問題は、`OPTIONS` を `301` で返してしまっていないかで決まる。次のコマンドで最小確認する。

```bash
curl -sS -D - -o /tmp/opts.out \
  -X OPTIONS \
  -H 'Origin: https://yugeta.github.io' \
  -H 'Access-Control-Request-Method: GET' \
  -H 'Access-Control-Request-Headers: authorization,content-type' \
  'https://sock.mynt.work/api/rooms'
```

期待する状態:

- `HTTP/2 204` または `HTTP/1.1 204 No Content`
- `Access-Control-Allow-Origin` が付与されている
- `Location:` が出ない

以下の状態が発生していれば、CORS の preflight が壊れている。

- `HTTP/2 301`
- `Location: https://sock.mynt.work/api/rooms`
- `Access-Control-Allow-*` が無い

### 5. 判断基準

- `webrtc-coturn` が `Up` で `webrtc-sock` が `Restarting` している
  - → `sock` 側の起動失敗を疑う
- `sock` は応答しているが `/api/rooms` や `/api/admin` が 401/403 を返す
  - → 認証や `ADMIN_USER_IDS` の不備を疑う
- `sock` が応答しない、またはコンテナが落ちる
  - → `.env`、起動時エラー、権限不足、ポート競合を疑う

### 6. 典型的な原因候補

- `.env` が設定されていない
- `GOOGLE_CLIENT_ID` / `JWT_SECRET` が未設定
- `ADMIN_USER_IDS` が空または不正
- Docker の権限不足でディレクトリ作成が失敗している
- `stun` / `turn` とのポート競合が発生している
- Node.js の起動時エラーが発生している

## 日次（確認推奨）

| 項目 | コマンド / 手順 |
|------|---------------|
| サーバー稼働確認 | `pm2 status` で webrtc-server が online か |
| ディスク容量 | `df -h` で `/var/www/web_rtc/server/data/` が肥大化していないか |

## 週次

| 項目 | コマンド / 手順 |
|------|---------------|
| login.log の確認 | `tail -100 /var/www/web_rtc/server/data/login.log` で不審なログインがないか |
| メモリ使用量 | `pm2 monit` で Node.js のメモリリークがないか |
| SSL 証明書の有効期限 | `sudo certbot certificates` で残り日数を確認 |

## 月次

| 項目 | コマンド / 手順 |
|------|---------------|
| npm 脆弱性チェック | `cd server && npm audit` / `cd client && npm audit` |
| Node.js バージョン確認 | `node -v` で LTS の最新パッチが出ていないか確認 |
| login.log のローテーション | 古いログをアーカイブ or 削除 |
| chat-logs/archive の整理 | `ls -la server/chat-logs/archive/` で古いファイルを削除 |
| rooms.json の整理 | 管理画面（`/admin/rooms`）から使われていない Room を削除 |
| users.json の確認 | 管理画面（`/admin`）から不要なユーザーを整理 |

## 四半期

| 項目 | 手順 |
|------|------|
| npm パッケージのメジャーアップデート | React, Vite, Express, Socket.IO 等の更新。`npm outdated` で確認 |
| coturn（STUN/TURN）の確認 | 認証情報の更新、`/var/log/turnserver/` のログ確認 |
| Google OAuth Client ID の確認 | Google Cloud Console で有効期限、承認済みドメインを確認 |
| VPS の OS アップデート | `sudo apt update && sudo apt upgrade -y` |
| バックアップ | `server/data/` ディレクトリのバックアップ（users.json, rooms.json, login.log） |

## 不定期（イベント駆動）

| 項目 | トリガー | 対応 |
|------|---------|------|
| PM2 プロセス再起動 | メモリ使用量の異常増加 | `pm2 restart webrtc-server` |
| Nginx 設定の見直し | ドメイン追加・SSL 更新失敗 | `sudo nginx -t && sudo systemctl restart nginx` |
| TURN 認証情報の変更 | セキュリティインシデント | coturn 設定ファイルを更新し再起動 |
| JWT_SECRET のローテーション | 定期的 or 漏洩疑い | `.env` を更新しサーバー再起動。全ユーザーが再ログイン必要 |
| ADMIN_USER_IDS の更新 | 管理者の追加・削除 | `.env` を更新しサーバー再起動。対象者は再ログイン必要 |

## バックアップ対象ファイル

```
/var/www/web_rtc/server/data/
  ├── users.json      — 登録ユーザー一覧
  ├── rooms.json      — Room データ
  └── login.log       — ログインログ

/var/www/web_rtc/server/.env  — 環境変数（シークレット含む）
```

これらは git に含まれないため、VPS 上でのみ存在します。定期的にバックアップを取ることを推奨します。
