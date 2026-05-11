/**
 * gpt-realtime-2 で利用可能な reasoning effort のレベル。
 * 値は API のフィールド名に揃える。
 */
export const REASONING_EFFORTS = [
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
] as const;

/** reasoning effort 値の合成型 */
export type ReasoningEffort = (typeof REASONING_EFFORTS)[number];

/** 検証ツールの初期値 */
export const DEFAULT_REASONING_EFFORT: ReasoningEffort = "low";

/** UI 表示用ラベル */
export const REASONING_LABELS: Record<ReasoningEffort, string> = {
  minimal: "minimal — 即応",
  low: "low — 軽い推論",
  medium: "medium — 標準推論",
  high: "high — 深い推論",
  xhigh: "xhigh — 最大推論",
};
