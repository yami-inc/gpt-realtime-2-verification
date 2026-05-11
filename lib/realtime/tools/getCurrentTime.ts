import { z } from "zod";
import { defineFunctionTool } from "@/lib/realtime/tools/registry";

/**
 * 現在時刻を返す function tool。
 * 引数 `tz` で IANA タイムゾーンを指定可能。未指定なら "Asia/Tokyo"。
 */
export const getCurrentTimeTool = defineFunctionTool({
  kind: "function",
  name: "get_current_time",
  description:
    "現在時刻を返す。tz が指定された場合はその IANA timezone での時刻を返す。",
  parameters: z.object({
    tz: z
      .string()
      .optional()
      .describe('IANA timezone, e.g. "Asia/Tokyo" or "UTC"'),
  }),
  handler: async ({ tz }) => {
    const timeZone = tz ?? "Asia/Tokyo";
    const now = new Date();
    return {
      timezone: timeZone,
      iso: now.toISOString(),
      formatted: now.toLocaleString("ja-JP", { timeZone, hour12: false }),
    };
  },
});
