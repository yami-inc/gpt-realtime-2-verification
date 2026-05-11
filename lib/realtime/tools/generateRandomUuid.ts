import { z } from "zod";
import { defineFunctionTool } from "@/lib/realtime/tools/registry";

/**
 * UUID v4 を生成して返す function tool。
 * parallel tool calls の挙動確認用に、結果が呼び出し毎に必ず変わる単純なツールとして用意。
 */
export const generateRandomUuidTool = defineFunctionTool({
  kind: "function",
  name: "generate_random_uuid",
  description: "新しい UUID v4 を生成して返す。",
  parameters: z.object({}),
  handler: async () => ({ uuid: crypto.randomUUID() }),
});
