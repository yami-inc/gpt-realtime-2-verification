import { z } from "zod";
import { defineFunctionTool } from "@/lib/realtime/tools/registry";

/** 検索デモ用の固定データ */
const DEMO_DOCS: Array<{ title: string; body: string }> = [
  {
    title: "Realtime API の概要",
    body: "OpenAI の Realtime API は WebRTC または WebSocket で双方向の音声ストリームを扱う。",
  },
  {
    title: "preamble 機能",
    body: "gpt-realtime-2 はツール実行前に「ちょっと待ってね」のような短い前置き発話を出せる。",
  },
  {
    title: "interruption(割り込み)",
    body: "ユーザーが assistant の応答中に発話すると、進行中の response が cancel される。",
  },
  {
    title: "reasoning effort",
    body: "minimal / low / medium / high / xhigh の 5 段階で推論深度を切り替えられる。",
  },
  {
    title: "MCP 連携",
    body: "session.tools 配列に MCP server を登録すると外部システムをツールとして利用できる。",
  },
];

/**
 * モックの全文検索 function tool。
 * Realtime + tool 呼び出しの動作確認用。
 */
export const searchDemoTool = defineFunctionTool({
  kind: "function",
  name: "search_demo",
  description:
    "デモ用のローカル検索。query に含まれる文字列を含むドキュメントを最大 5 件返す。",
  parameters: z.object({
    query: z.string().describe("検索したい語句"),
  }),
  handler: async ({ query }) => {
    const q = query.toLowerCase();
    const hits = DEMO_DOCS.filter(
      (d) =>
        d.title.toLowerCase().includes(q) || d.body.toLowerCase().includes(q),
    ).slice(0, 5);
    return { query, hits };
  },
});
