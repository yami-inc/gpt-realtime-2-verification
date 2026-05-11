/**
 * EventLogPanel が扱う server event の最小スキーマ。
 * 厳密な discriminated union ではなく、未知の type も透過するように
 * `[key: string]: unknown` の fallback を許容する。
 */
export type RealtimeEventEnvelope = {
  /** OpenAI Realtime API が定義する event type 文字列 */
  type: string;
  /** 同 event の event_id (サーバが付与) */
  event_id?: string;
} & Record<string, unknown>;

/** よく使う event type の文字列定数(タイポ防止) */
export const REALTIME_EVENT_TYPES = {
  sessionCreated: "session.created",
  sessionUpdated: "session.updated",
  speechStarted: "input_audio_buffer.speech_started",
  speechStopped: "input_audio_buffer.speech_stopped",
  speechCommitted: "input_audio_buffer.committed",
  responseCreated: "response.created",
  responseDone: "response.done",
  responseCancelled: "response.cancelled",
  audioTranscriptDelta: "response.output_audio_transcript.delta",
  audioTranscriptDone: "response.output_audio_transcript.done",
  textDelta: "response.output_text.delta",
  textDone: "response.output_text.done",
  functionCallArgsDelta: "response.function_call_arguments.delta",
  functionCallArgsDone: "response.function_call_arguments.done",
  itemCreated: "conversation.item.created",
  error: "error",
} as const;
