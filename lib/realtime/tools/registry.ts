import type { ZodTypeAny } from "zod";
import { z } from "zod";
import type {
  FunctionToolDef,
  McpToolDef,
  ToolDef,
} from "@/lib/types/tool";

/**
 * function tool の定義ヘルパー。
 * 型推論をうまく効かせるためにオブジェクトをそのまま返すだけ。
 */
export function defineFunctionTool<T extends ZodTypeAny>(
  def: FunctionToolDef<T>,
): FunctionToolDef<T> {
  return def;
}

/**
 * Realtime API 検証ツール用のツールレジストリ。
 * function tool と将来追加される MCP server を一元管理する。
 */
export class ToolRegistry {
  private readonly tools = new Map<string, ToolDef>();

  /** function tool を登録する */
  register<T extends ZodTypeAny>(tool: FunctionToolDef<T>): this {
    this.tools.set(tool.name, tool as ToolDef);
    return this;
  }

  /**
   * MCP server を将来登録するための拡張点。
   * 現状はインタフェース確保のみで、実装は未対応。
   */
  addMcpServer(name: string, serverUrl: string, description = ""): this {
    const def: McpToolDef = { kind: "mcp", name, serverUrl, description };
    this.tools.set(name, def);
    return this;
  }

  /** 全 tool 定義を返す */
  list(): ToolDef[] {
    return [...this.tools.values()];
  }

  /** function tool のみを返す */
  listFunctionTools(): FunctionToolDef[] {
    return this.list().filter(
      (t): t is FunctionToolDef => t.kind === "function",
    );
  }

  /** 名前指定で tool を取得 */
  get(name: string): ToolDef | undefined {
    return this.tools.get(name);
  }

  /**
   * Realtime API の `session.tools` 配列に流せる JSON Schema 形式へ変換する。
   * MCP は現状ここでは無視する(将来拡張点)。
   */
  toRawSchema(): Array<{
    type: "function";
    name: string;
    description: string;
    parameters: unknown;
  }> {
    return this.listFunctionTools().map((t) => ({
      type: "function",
      name: t.name,
      description: t.description,
      parameters: z.toJSONSchema(t.parameters),
    }));
  }
}
