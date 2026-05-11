import { ToolRegistry } from "@/lib/realtime/tools/registry";
import { getCurrentTimeTool } from "@/lib/realtime/tools/getCurrentTime";
import { searchDemoTool } from "@/lib/realtime/tools/searchDemo";
import { generateRandomUuidTool } from "@/lib/realtime/tools/generateRandomUuid";

/**
 * 検証ツールで提供する function tool を全部詰め込んだレジストリを生成する。
 * 各タブ・各セッションごとに個別のレジストリを持たせるため、毎回新規生成する想定。
 */
export function createDefaultRegistry(): ToolRegistry {
  const registry = new ToolRegistry();
  registry.register(getCurrentTimeTool);
  registry.register(searchDemoTool);
  registry.register(generateRandomUuidTool);
  return registry;
}

/** UI のチェックリスト初期表示で使う、function tool の名前一覧 */
export const ALL_FUNCTION_TOOL_NAMES = [
  getCurrentTimeTool.name,
  searchDemoTool.name,
  generateRandomUuidTool.name,
] as const;

export type FunctionToolName = (typeof ALL_FUNCTION_TOOL_NAMES)[number];
