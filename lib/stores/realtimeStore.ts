"use client";

import { create } from "zustand";
import type { RealtimeSession } from "@openai/agents-realtime";

import type {
  ConnectionStatus,
  SessionParams,
} from "@/lib/types/session";
import type { TranscriptEntry } from "@/lib/types/transcript";
import type { ToolCallRecord } from "@/lib/types/tool";
import type { RealtimeEventEnvelope } from "@/lib/realtime/eventTypes";
import { ALL_FUNCTION_TOOL_NAMES } from "@/lib/realtime/tools";
import { DEFAULT_VOICE } from "@/lib/realtime/voices";
import { DEFAULT_REASONING_EFFORT } from "@/lib/realtime/reasoning";
import { REALTIME_DEFAULT_INSTRUCTIONS } from "@/lib/realtime/defaults";

/** EventLog に保持する最大件数 */
const EVENT_LOG_MAX = 500;

/** Realtime タブの状態形 */
export interface RealtimeStoreState {
  status: ConnectionStatus;
  errorMessage: string | null;
  params: SessionParams;
  session: RealtimeSession | null;
  /** 現在使用中のマイク MediaStream(stop 時にトラック解放するため保持) */
  mediaStream: MediaStream | null;
  /** 選択中のマイク deviceId(空文字 = システム既定) */
  selectedMicDeviceId: string;
  transcript: TranscriptEntry[];
  toolCalls: ToolCallRecord[];
  events: RealtimeEventEnvelope[];
  eventLogPaused: boolean;
  setParams: (patch: Partial<SessionParams>) => void;
  setStatus: (status: ConnectionStatus) => void;
  setError: (msg: string | null) => void;
  setSession: (s: RealtimeSession | null) => void;
  setMediaStream: (s: MediaStream | null) => void;
  setSelectedMicDeviceId: (id: string) => void;
  appendTranscriptDelta: (
    id: string,
    role: TranscriptEntry["role"],
    delta: string,
    isPreamble?: boolean,
  ) => void;
  finalizeTranscript: (id: string, full?: string) => void;
  markInterrupted: (id: string) => void;
  upsertToolCall: (
    rec: Partial<ToolCallRecord> & { callId: string },
  ) => void;
  pushEvent: (e: RealtimeEventEnvelope) => void;
  clearEvents: () => void;
  setEventLogPaused: (paused: boolean) => void;
  /** transcript / toolCalls / events を一括で空にする(Start 時の手動クリア用) */
  clearLogs: () => void;
  resetRuntime: () => void;
}

/** 初期 params */
export const INITIAL_REALTIME_PARAMS: SessionParams = {
  voice: DEFAULT_VOICE,
  instructions: REALTIME_DEFAULT_INSTRUCTIONS,
  reasoningEffort: DEFAULT_REASONING_EFFORT,
  turnDetection: "semantic_vad",
  enabledToolNames: [...ALL_FUNCTION_TOOL_NAMES],
};

export const useRealtimeStore = create<RealtimeStoreState>((set, get) => ({
  status: "idle",
  errorMessage: null,
  params: INITIAL_REALTIME_PARAMS,
  session: null,
  mediaStream: null,
  selectedMicDeviceId: "",
  transcript: [],
  toolCalls: [],
  events: [],
  eventLogPaused: false,
  setParams: (patch) =>
    set((s) => ({ params: { ...s.params, ...patch } })),
  setStatus: (status) => set({ status }),
  setError: (errorMessage) => set({ errorMessage }),
  setSession: (session) => set({ session }),
  setMediaStream: (mediaStream) => set({ mediaStream }),
  setSelectedMicDeviceId: (selectedMicDeviceId) =>
    set({ selectedMicDeviceId }),

  // トランスクリプトに delta を追記する。新規 id ならエントリを作る。
  appendTranscriptDelta: (id, role, delta, isPreamble) => {
    set((s) => {
      const idx = s.transcript.findIndex((t) => t.id === id);
      if (idx === -1) {
        const entry: TranscriptEntry = {
          id,
          role,
          text: delta,
          status: "streaming",
          isPreamble,
          createdAt: Date.now(),
        };
        return { transcript: [...s.transcript, entry] };
      }
      const next = [...s.transcript];
      const prev = next[idx];
      if (prev) {
        next[idx] = { ...prev, text: prev.text + delta };
      }
      return { transcript: next };
    });
  },

  // ストリーム完了時にエントリを final にする
  finalizeTranscript: (id, full) => {
    set((s) => {
      const idx = s.transcript.findIndex((t) => t.id === id);
      if (idx === -1) return s;
      const next = [...s.transcript];
      const prev = next[idx];
      if (prev) {
        next[idx] = { ...prev, text: full ?? prev.text, status: "final" };
      }
      return { transcript: next };
    });
  },

  // 割り込みでキャンセルされた assistant 応答にバッジを付ける
  markInterrupted: (id) => {
    set((s) => {
      const idx = s.transcript.findIndex((t) => t.id === id);
      if (idx === -1) return s;
      const next = [...s.transcript];
      const prev = next[idx];
      if (prev) {
        next[idx] = { ...prev, status: "interrupted" };
      }
      return { transcript: next };
    });
  },

  // tool call レコードを upsert
  upsertToolCall: (rec) => {
    set((s) => {
      const idx = s.toolCalls.findIndex((t) => t.callId === rec.callId);
      if (idx === -1) {
        const fresh: ToolCallRecord = {
          callId: rec.callId,
          toolName: rec.toolName ?? "(unknown)",
          args: rec.args,
          result: rec.result,
          error: rec.error,
          startedAt: rec.startedAt ?? Date.now(),
          finishedAt: rec.finishedAt,
        };
        return { toolCalls: [...s.toolCalls, fresh] };
      }
      const next = [...s.toolCalls];
      const prev = next[idx];
      if (prev) {
        next[idx] = { ...prev, ...rec };
      }
      return { toolCalls: next };
    });
  },

  // イベント追加(pause 中はドロップ、上限超過で先頭から落とす)
  pushEvent: (e) => {
    if (get().eventLogPaused) return;
    set((s) => ({
      events:
        s.events.length >= EVENT_LOG_MAX
          ? [...s.events.slice(s.events.length - EVENT_LOG_MAX + 1), e]
          : [...s.events, e],
    }));
  },
  clearEvents: () => set({ events: [] }),
  setEventLogPaused: (paused) => set({ eventLogPaused: paused }),

  // 表示ログのみまとめて空にする(接続状態は触らない)
  clearLogs: () => set({ transcript: [], toolCalls: [], events: [] }),

  // 接続関連の state のみリセット(transcript / events / toolCalls は保持)。
  // mediaStream は呼び出し側で stop() してから setMediaStream(null) すること。
  resetRuntime: () =>
    set({
      status: "idle",
      errorMessage: null,
      session: null,
      mediaStream: null,
    }),
}));
