# GPT-realtime-2 verification

OpenAI が 2026 年 5 月に発表した新しい Realtime 音声モデル群を、Web ブラウザ + WebRTC で手元検証するための Next.js プロジェクト。

📖 **解説記事**: [GPT-Realtime-2(会話 / 翻訳 / 文字起こし)を体験できる社内ツールを作成してオープンソース化した話 | note](https://note.com/yami_ai/n/n0d467b2f95a3)
📰 **発表記事**: [Advancing voice intelligence with new models in the API | OpenAI](https://openai.com/index/advancing-voice-intelligence-with-new-models-in-the-api/)

## 検証対象モデル

| モデル | 用途 | API 経路 | 状態 |
|---|---|---|---|
| `gpt-realtime-2` | speech-to-speech(GPT-5 級 reasoning, preambles, parallel tool calls, interruption recovery) | `/api/realtime-session` → `wss /v1/realtime` | ✅ 動作 |
| `gpt-realtime-translate` | ライブ翻訳(70+ 言語 → 13 言語) | `/api/translate-session` | ⚠️ 未対応([既知の制限](#リスク既知の懸念)参照) |
| `gpt-realtime-whisper` | ストリーミング STT | `/api/transcribe-session` | ✅ 動作 |

UI は 1 ページに 3 タブを並べる構成で、各タブの「Copy JSON」ボタンでセッション設定を控えられる。

## セットアップ

```sh
# Node.js 22+ と pnpm が必要
corepack enable
pnpm install

# OpenAI API キーを設定
cp .env.local.example .env.local
# .env.local を編集して OPENAI_API_KEY を入れる

# 開発サーバー起動
pnpm dev
# → http://localhost:3000
```

`.env.local` で以下を上書きできる:

| 環境変数 | 既定値 | 用途 |
|---|---|---|
| `OPENAI_API_KEY` | (必須) | server 側で ephemeral token を発行するためのみに使用 |
| `OPENAI_REALTIME_MODEL` | `gpt-realtime-2` | Realtime タブで使うモデル ID |
| `OPENAI_TRANSLATE_MODEL` | `gpt-realtime-translate` | Translate タブで使うモデル ID |
| `OPENAI_TRANSCRIBE_MODEL` | `gpt-realtime-whisper` | Whisper タブで使うモデル ID |
| `OPENAI_REALTIME_BASE_URL` | `https://api.openai.com/v1` | OpenAI のベース URL(Azure 経由などに切替可) |

## 検証手順(各タブ)

### Realtime タブ — gpt-realtime-2

1. Mic 許可 → **Start**
2. 「今何時?」と話す → `get_current_time` の tool call が発火 → Tool Calls パネルで観測
3. assistant が喋っている最中に「ちょっと待って!」と被せる → `[interrupted]` バッジが transcript に付く
4. **Persona** グループの instructions を「あなたは関西弁の海賊」に変更 → Copy JSON で控え → Stop → Start で口調変化を確認
5. **Generation** グループの reasoning effort を minimal → xhigh に動かして応答深度の差を観察
6. **Tools** グループのトグルでツールを ON/OFF し、tool 利用可否を確認

### Translate タブ — gpt-realtime-translate

> ⚠️ 現状、`@openai/agents-realtime` SDK の制約で接続直後に弾かれます。詳細と回避方針は [既知の制限](#リスク既知の懸念) を参照。UI / token 発行までの導線は確認できます。

1. **Language** グループで出力言語を選択
2. Mic 許可 → **Start** → 日本語で話す → 訳文の音声 + テキストが返る
3. 言語を変えたら **Stop → Start** で再接続

### Whisper タブ — gpt-realtime-whisper

1. Mic 許可 → **Start**
2. 話し続けて、暫定(灰色斜体)→ 確定(通常表示)の切替を観察
3. Event Log タブで生 server event を確認

## ディレクトリ構成

```
app/
├── api/
│   ├── realtime-session/route.ts       # gpt-realtime-2 用 ephemeral token 発行
│   ├── translate-session/route.ts      # gpt-realtime-translate 用
│   └── transcribe-session/route.ts     # gpt-realtime-whisper 用
├── layout.tsx
└── page.tsx                            # Tabs(Realtime / Translate / Whisper)
components/
├── controls/Controls.tsx               # MicToggle, VoicePicker, ReasoningEffortSlider, etc.
├── panels/Panels.tsx                   # TranscriptPanel, ToolCallHistoryPanel, EventLogPanel
├── shared/
│   ├── CopyJsonButton.tsx              # Controls の各グループに付く Copy JSON ボタン
│   ├── ConnectionBadge.tsx
│   └── SectionCard.tsx
├── tabs/
│   ├── RealtimeTab.tsx
│   ├── TranslateTab.tsx
│   └── WhisperTab.tsx
└── ui/                                 # shadcn 生成物
lib/
├── realtime/
│   ├── createSession.ts                # ephemeral token 取得 → RealtimeSession.connect
│   ├── sessionConfig.ts                # server-side: client_secrets payload builder
│   ├── defaults.ts                     # instructions / 出力言語など isomorphic 定数
│   ├── voices.ts / reasoning.ts / eventTypes.ts
│   └── tools/
│       ├── registry.ts                 # ToolRegistry(MCP 拡張点付き)
│       ├── getCurrentTime.ts
│       ├── searchDemo.ts
│       └── generateRandomUuid.ts
├── stores/                              # zustand: realtimeStore / translateStore / whisperStore
├── types/
└── utils/env.ts                         # zod で型安全に環境変数を検証
```

## 観測パネル

各タブの右カラムは sub tabs:

- **Transcript**: user / assistant の発話を吹き出しで表示。preamble・interrupted のバッジ付き
- **Tool Calls**(Realtime のみ): tool 名・引数 JSON・結果 JSON・所要 ms を時系列で表示
- **Event Log**: 生 server event JSON。type フィルタ / Pause / Clear / Copy events で観測自由度を確保

## 拡張点

### MCP 連携

`lib/realtime/tools/registry.ts` の `ToolRegistry` には `addMcpServer(name, url, description)` メソッドが用意してある。
今は `kind: 'mcp'` を内部に登録するだけのスタブだが、将来:

1. `toAgentsSdkTools()` 相当のメソッドで MCP プロキシ tool に展開
2. UI 側の **Tools** グループで「MCP server を追加(準備中)」ボタンを有効化

の 2 段で繋ぎ込めば、Realtime + MCP を音声会話の中で使える(例: Linear / Calendar / GitHub の音声操作)。

### voice / persona の追加

- 利用可能な voice は `lib/realtime/voices.ts` を単一の真実とし、UI から import するだけ
- instructions は環境変数ではなく `lib/realtime/defaults.ts` で一元管理

## リスク・既知の懸念

| 項目 | 状況 |
|---|---|
| **モデル ID の正式表記** | `.env.local` で吸収できる構成。401/404 が返ったら前世代 `gpt-realtime` などにフォールバック |
| **early access 制限** | OpenAI tier がモデルにアクセスできない場合は API エラー。エラーメッセージは Connection グループ下部に出る |
| **`session.update` で voice / model 変更不可** | UI 上で live 中は voice picker / turn detection picker / tools checklist を disabled に |
| **preamble 公式 event の有無** | 現状は heuristic(短い先頭 transcript + 直後の tool call)で判定。公式 event が来たら差し替え |
| **AI SDK v6 不採用** | Realtime API は AI SDK v6 のスコープ外のため `@openai/agents-realtime` 一本で実装 |
| **MCP 統合の正式形** | Agents SDK 側の MCP サポート確定後に `ToolRegistry.toAgentsSdkTools()` を実装する |
| **Translate モード未対応** | `@openai/agents-realtime` の `RealtimeSessionPayload` が `type: "realtime"` をハードコードして session.update に乗せるため、専用エンドポイント `/v1/realtime/translations` 側で `Unknown parameter: 'session.type'` エラーになる。Token 発行は成功するが接続直後に弾かれる。対応には SDK を介さず `wss://api.openai.com/v1/realtime/translations` に自前 WebSocket + AudioWorklet で接続する必要あり(別フェーズ) |

## トラブルシュート

- **`pnpm install` が `ERR_PNPM_IGNORED_BUILDS`** で止まる → `pnpm-workspace.yaml` の `allowBuilds` で `sharp` / `unrs-resolver` / `msw` を `true` に
- **マイクが認識されない** → Chrome の URL バー左の鍵マークから Mic 許可を確認。`localhost` 以外で開いている場合は HTTPS が必要
- **401 Unauthorized** → `.env.local` の `OPENAI_API_KEY` を確認。tier がモデルに対応していない場合は前世代モデルに置換
- **WebRTC が確立できない** → 別の Chromium 系ブラウザを試す。社内 NAT / VPN 配下では UDP がブロックされる可能性

## 参考

- 解説記事: [GPT-Realtime-2(会話 / 翻訳 / 文字起こし)を体験できる社内ツールを作成してオープンソース化した話 | note](https://note.com/yami_ai/n/n0d467b2f95a3)
- OpenAI 公式 SDK: [`@openai/agents-realtime`](https://www.npmjs.com/package/@openai/agents-realtime)
- 発表記事: [Advancing voice intelligence with new models in the API | OpenAI](https://openai.com/index/advancing-voice-intelligence-with-new-models-in-the-api/)
- Realtime API ドキュメント: <https://developers.openai.com/api/docs/guides/realtime>

## License

MIT — see [LICENSE](./LICENSE)
