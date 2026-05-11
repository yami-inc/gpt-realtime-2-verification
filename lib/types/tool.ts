import type { z, ZodTypeAny } from "zod";

/** tool handler に渡すコンテキスト情報 */
export interface ToolCallContext {
  callId: string;
  responseId?: string;
  startedAt: number;
}

/** 任意の zod schema を受け取って、その推論型を引数に取る非同期 handler */
export type ToolHandler<T extends ZodTypeAny> = (
  args: z.infer<T>,
  ctx: ToolCallContext,
) => Promise<unknown>;

/** ローカル関数として実装される function tool 定義 */
export interface FunctionToolDef<T extends ZodTypeAny = ZodTypeAny> {
  kind: "function";
  name: string;
  description: string;
  parameters: T;
  handler: ToolHandler<T>;
}

/** 将来 MCP 連携を有効化するためのスタブ定義 */
export interface McpToolDef {
  kind: "mcp";
  name: string;
  serverUrl: string;
  description: string;
}

export type ToolDef = FunctionToolDef | McpToolDef;

/** 1 回の tool 呼び出しを UI で観測するためのレコード */
export interface ToolCallRecord {
  callId: string;
  toolName: string;
  args: unknown;
  result?: unknown;
  error?: string;
  startedAt: number;
  finishedAt?: number;
}
