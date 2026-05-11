/** トランスクリプト 1 エントリの話者種別 */
export type TranscriptRole = "user" | "assistant";

/** トランスクリプト 1 エントリの状態 */
export type TranscriptStatus = "streaming" | "final" | "interrupted";

/**
 * UI に流すトランスクリプトの 1 エントリ。
 * Realtime / Translate / Whisper いずれでも使える共通形式。
 */
export interface TranscriptEntry {
  id: string;
  role: TranscriptRole;
  text: string;
  status: TranscriptStatus;
  /** preamble heuristic でマークしたエントリかどうか */
  isPreamble?: boolean;
  /** Translate モードで原文に対応する訳文を表示する場合の補助テキスト */
  translatedText?: string;
  createdAt: number;
}
