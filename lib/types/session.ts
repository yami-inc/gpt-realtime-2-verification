import type { VoiceName } from "@/lib/realtime/voices";
import type { ReasoningEffort } from "@/lib/realtime/reasoning";

/** 検証タブが扱うセッションのモード種別 */
export type SessionMode = "realtime" | "translate" | "transcribe";

/** Turn detection(発話区切り判定)アルゴリズム */
export type TurnDetectionType = "server_vad" | "semantic_vad" | "none";

/** クライアントから見た接続ステータス */
export type ConnectionStatus = "idle" | "connecting" | "live" | "error";

/**
 * UI から渡せる(=セッション開始時または session.update で変更できる)パラメータ群。
 * voice と model はランタイム変更不可なので変更時は再接続を促す。
 */
export interface SessionParams {
  voice: VoiceName;
  instructions: string;
  reasoningEffort: ReasoningEffort;
  turnDetection: TurnDetectionType;
  enabledToolNames: string[];
}

/** Translate モード固有の追加パラメータ */
export interface TranslateExtraParams {
  outputLanguage: string;
}

/** ephemeral token API のレスポンス shape */
export interface SessionTokenResponse {
  clientSecret: string;
  model: string;
  expiresAt: number;
  defaults: SessionParams;
}
