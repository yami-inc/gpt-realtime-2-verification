"use client";

import { create } from "zustand";
import type { RealtimeSession } from "@openai/agents-realtime";

import type { ConnectionStatus } from "@/lib/types/session";
import type { TranscriptEntry } from "@/lib/types/transcript";
import type { RealtimeEventEnvelope } from "@/lib/realtime/eventTypes";

const EVENT_LOG_MAX = 500;

/** Whisper(STT)タブで保持する状態 */
export interface WhisperStoreState {
  status: ConnectionStatus;
  errorMessage: string | null;
  session: RealtimeSession | null;
  mediaStream: MediaStream | null;
  selectedMicDeviceId: string;
  transcript: TranscriptEntry[];
  events: RealtimeEventEnvelope[];
  eventLogPaused: boolean;
  setStatus: (status: ConnectionStatus) => void;
  setError: (msg: string | null) => void;
  setSession: (s: RealtimeSession | null) => void;
  setMediaStream: (s: MediaStream | null) => void;
  setSelectedMicDeviceId: (id: string) => void;
  appendTranscriptDelta: (id: string, delta: string) => void;
  finalizeTranscript: (id: string, full?: string) => void;
  pushEvent: (e: RealtimeEventEnvelope) => void;
  clearEvents: () => void;
  setEventLogPaused: (paused: boolean) => void;
  /** transcript / events を一括で空にする(Start 時の手動クリア用) */
  clearLogs: () => void;
  resetRuntime: () => void;
}

export const useWhisperStore = create<WhisperStoreState>((set, get) => ({
  status: "idle",
  errorMessage: null,
  session: null,
  mediaStream: null,
  selectedMicDeviceId: "",
  transcript: [],
  events: [],
  eventLogPaused: false,
  setStatus: (status) => set({ status }),
  setError: (errorMessage) => set({ errorMessage }),
  setSession: (session) => set({ session }),
  setMediaStream: (mediaStream) => set({ mediaStream }),
  setSelectedMicDeviceId: (selectedMicDeviceId) =>
    set({ selectedMicDeviceId }),
  appendTranscriptDelta: (id, delta) => {
    set((s) => {
      const idx = s.transcript.findIndex((t) => t.id === id);
      if (idx === -1) {
        const entry: TranscriptEntry = {
          id,
          role: "user",
          text: delta,
          status: "streaming",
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
  clearLogs: () => set({ transcript: [], events: [] }),
  // 接続関連 state のみリセット(transcript / events は保持)
  resetRuntime: () =>
    set({
      status: "idle",
      errorMessage: null,
      session: null,
      mediaStream: null,
    }),
}));
