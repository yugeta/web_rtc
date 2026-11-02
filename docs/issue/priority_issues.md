# 優先実装issue一覧

この文書は、現在の実装に残る主要な機能的リスクを優先度順に整理し、後続の修正で参照できるようにするための issue 集です。

## 1. クライアント側のテスト／ビルド基盤を修復する

### 背景
- `client` の `npm test` / `npm run lint` が実行不能な状態であり、回帰確認の土台がない。
- `npm test -- --run` のような誤った実行方法により、Vitest の CLI オプションが二重に渡って失敗している。

### 目的
- まず「リポジトリが正常に検証可能な状態」を作る。
- そのうえで、機能修正を安全に進める。

### 対象範囲
- `client/package.json`
- `client` のテストコマンドや CI に関わる設定

### 受け入れ条件
- `cd client && npm test` または `npx vitest run` が成功すること。
- `npm run lint` が失敗しないこと。

---

## 2. Socket.IO の認可と信頼境界を強化する

### 背景
- `server/src/index.ts` の `join-room` と `signal` は、クライアントの入力をそのまま信頼している。
- Room の存在確認や、参加権限の確認が不足している。
- `caller` / `target` をクライアントが任意に指定できる設計になっている。

### 目的
- Room 参加者が本当に正当な参加者か確認する。
- なりすまし or 不正な signal 送信を防止する。

### 対象範囲
- `server/src/index.ts`
- 必要に応じて `roomStore.ts` と関連ルート

### 受け入れ条件
- 存在しない Room への参加が拒否されること。
- 参加していないユーザーに対する signal が拒否されること。
- ルームに属していない caller と target のペアが弾かれること。

---

## 3. 房室 ID と入力データのバリデーションを追加する

### 背景
- Room ID やチャット入力などが、想定外の文字列をそのまま使っている。
- `roomId` をファイル名やパスに使っている箇所があるため、パストラバーサルや不正値の混入が懸念される。

### 目的
- 受け入れ可能な入力値を明示し、不正値を拒否する。
- 本番運用時の安全性を確保する。

### 対象範囲
- `server/src/roomStore.ts`
- `server/src/chatLogManager.ts`
- `server/src/routes/rooms.ts`
- 必要に応じて `server/src/index.ts`

### 受け入れ条件
- 不正な roomId が拒否されること。
- 過長または異常なユーザー名・チャット文字列を弾けること。
- 例外入力がファイルシステムや共有状態を壊さないこと。

---

## 4. Room UI と push 通知のロジックを責務ごとに整理する

### 背景
- `client/src/pages/Dashboard.tsx` と `client/src/hooks/usePushNotification.ts` が肥大化している。
- `token` / `fetch` / エラー表示 / subscribe が分散し、保守性が低い。

### 目的
- 画面ロジックと API 接続を分離し、テストしやすくする。
- 再レンダリングや stale state を減らす。

### 対象範囲
- `client/src/pages/Dashboard.tsx`
- `client/src/hooks/usePushNotification.ts`
- 関連するコンポーネント

### 受け入れ条件
- `token` が存在しない状態で API 呼び出しが起きないこと。
- エラー表示が統一されていること。
- 実装が読みやすく、依存関係が明示されていること。

---

## 5. 本番運用前の CORS と永続化設計を見直す

### 背景
- CORS が `origin: '*'` で広くなっている。
- ファイルベースの同期 JSON 永続化は、小規模では簡単だが本番運用では弱い。

### 目的
- 本番向けに安全側へ寄せる。
- 将来のデータ量増加に耐える設計を検討する。

### 対象範囲
- `server/src/index.ts`
- `server/src/roomStore.ts`
- `server/src/userStore.ts`
- `server/src/chatLogManager.ts`

### 受け入れ条件
- 本番では明示的な origin 制御を行えること。
- 永続化の限界と移行先の選択肢を検討できること。

---

## 推奨順序

1. テスト基盤修復
2. Socket.IO 認可強化
3. Room ID / 入力バリデーション
4. UI 還元と push 通知の整理
5. CORS / 永続化の本番対応

## 備考

この issue まとめは、今後の修正を「いつ」「何を」「どこで」行うかを分かりやすくするための基準として扱う。実装の合意が取れた段階で、個別 issue へ分割して着手する。
