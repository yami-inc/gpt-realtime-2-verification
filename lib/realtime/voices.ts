/**
 * Realtime API で利用可能な voice 名一覧。
 * 公式の追加に追従するための単一の真実(Single Source of Truth)。
 * 実機で 401 が返る voice は OpenAI 側で廃止された可能性がある。
 */
export const VOICE_OPTIONS = [
  "alloy",
  "ash",
  "ballad",
  "coral",
  "echo",
  "marin",
  "cedar",
  "sage",
  "shimmer",
  "verse",
] as const;

/** voice 名の合成型 */
export type VoiceName = (typeof VOICE_OPTIONS)[number];

/** 検証ツールの初期 voice */
export const DEFAULT_VOICE: VoiceName = "marin";
