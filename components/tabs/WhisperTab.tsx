"use client";

import { useCallback, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import { ConnectionBadge } from "@/components/shared/ConnectionBadge";
import { SectionCard } from "@/components/shared/SectionCard";
import { MicPicker, MicToggle } from "@/components/controls/Controls";
import {
  EventLogPanel,
  TranscriptPanel,
} from "@/components/panels/Panels";
import { startRealtimeSession } from "@/lib/realtime/createSession";
import type { RealtimeEventEnvelope } from "@/lib/realtime/eventTypes";
import { useMicDevices } from "@/lib/hooks/useMicDevices";
import { useWhisperStore } from "@/lib/stores/whisperStore";
import { formatError } from "@/lib/utils/formatError";

/**
 * gpt-realtime-whisper を検証するタブ。
 * 入力音声のストリーミング文字起こしのみを行い、出力音声は無い。
 */
export function WhisperTab() {
  const store = useWhisperStore();
  const [muted, setMuted] = useState(false);
  const mics = useMicDevices();

  const start = useCallback(async () => {
    store.mediaStream?.getTracks().forEach((t) => t.stop());
    store.resetRuntime();
    // 新しい session の transcript / events だけが残るように、Start 時にクリアする
    store.clearLogs();
    store.setStatus("connecting");
    try {
      const { session, mediaStream } = await startRealtimeSession({
        apiPath: "/api/transcribe-session",
        micDeviceId: store.selectedMicDeviceId || undefined,
      });
      store.setSession(session);
      store.setMediaStream(mediaStream);
      store.setStatus("live");

      const s = session as unknown as {
        on: (
          event: string,
          cb: (...args: unknown[]) => void,
        ) => void;
      };

      s.on("transport_event", (raw) => {
        const event = raw as RealtimeEventEnvelope;
        store.pushEvent(event);
        switch (event.type) {
          case "conversation.item.input_audio_transcription.delta": {
            const id =
              (event.item_id as string | undefined) ?? "stt";
            store.appendTranscriptDelta(
              id,
              (event.delta as string | undefined) ?? "",
            );
            break;
          }
          case "conversation.item.input_audio_transcription.completed": {
            const id =
              (event.item_id as string | undefined) ?? "stt";
            store.finalizeTranscript(
              id,
              event.transcript as string | undefined,
            );
            break;
          }
          default:
            break;
        }
      });

      s.on("error", (err) => {
        console.error("[WhisperTab] session error:", err);
        store.setStatus("error");
        store.setError(formatError(err));
      });
    } catch (e) {
      console.error("[WhisperTab] start failed:", e);
      store.setStatus("error");
      store.setError(formatError(e));
    }
  }, [store]);

  const stop = useCallback(() => {
    const session = store.session as unknown as {
      close?: () => void;
    } | null;
    try {
      session?.close?.();
    } catch {
      /* noop */
    }
    store.mediaStream?.getTracks().forEach((t) => t.stop());
    store.resetRuntime();
  }, [store]);

  useEffect(() => {
    return () => {
      const state = useWhisperStore.getState();
      const s = state.session as unknown as {
        close?: () => void;
      } | null;
      try {
        s?.close?.();
      } catch {
        /* noop */
      }
      state.mediaStream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  useEffect(() => {
    const s = store.session as unknown as {
      mute?: (b: boolean) => void;
    } | null;
    try {
      s?.mute?.(muted);
    } catch {
      /* noop */
    }
  }, [muted, store.session]);

  // 初回 enumerateDevices 完了後、未選択なら deviceId="default" を自動選択
  // 注: マイク権限未許可だと deviceId が "" になることがあり、空文字を入れると
  // ストアの selectedMicDeviceId が "" のままで本 effect が無限再実行されるため除外する
  useEffect(() => {
    if (mics.devices.length === 0) return;
    if (useWhisperStore.getState().selectedMicDeviceId) return;
    const fallback =
      mics.devices.find((d) => d.deviceId === "default") ?? mics.devices[0];
    if (fallback?.deviceId) {
      useWhisperStore.getState().setSelectedMicDeviceId(fallback.deviceId);
    }
  }, [mics.devices]);

  const isLive = store.status === "live";
  const isConnecting = store.status === "connecting";

  return (
    <div className="grid h-full min-h-0 gap-4 lg:grid-cols-[300px_1fr]">
      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto pr-1 [scrollbar-gutter:stable]">
        <SectionCard
          title="Connection"
          copyPayload={{
            status: store.status,
            muted,
            selectedMicDeviceId: store.selectedMicDeviceId,
          }}
        >
          <MicPicker
            devices={mics.devices}
            value={store.selectedMicDeviceId}
            onChange={store.setSelectedMicDeviceId}
            disabled={isLive}
            hasLabels={mics.hasLabels}
            onRequestPermission={() => void mics.requestPermission()}
          />
          <div className="flex items-center justify-between gap-2">
            <ConnectionBadge status={store.status} />
            <MicToggle
              muted={muted}
              disabled={!isLive}
              onToggle={setMuted}
            />
          </div>
          <div className="flex gap-2">
            {isLive ? (
              <Button
                onClick={stop}
                variant="destructive"
                size="sm"
                className="flex-1"
              >
                Stop
              </Button>
            ) : (
              <Button
                onClick={start}
                size="sm"
                className="flex-1"
                disabled={isConnecting}
              >
                {isConnecting ? "Connecting..." : "Start"}
              </Button>
            )}
          </div>
          {store.errorMessage && (
            <p className="text-xs text-rose-600 break-all">
              {store.errorMessage}
            </p>
          )}
          <p className="text-[10px] text-muted-foreground">
            ストリーミング STT 専用モード。話している最中の delta は灰色斜体で、確定後は通常表示になります。
          </p>
        </SectionCard>
      </div>

      <Tabs
        defaultValue="transcript"
        className="flex min-h-0 flex-col gap-2"
      >
        <TabsList className="shrink-0">
          <TabsTrigger value="transcript">Transcript</TabsTrigger>
          <TabsTrigger value="events">Event Log</TabsTrigger>
        </TabsList>
        <TabsContent value="transcript" className="mt-0 min-h-0 flex-1">
          <TranscriptPanel entries={store.transcript} whisperMode />
        </TabsContent>
        <TabsContent value="events" className="mt-0 min-h-0 flex-1">
          <EventLogPanel
            events={store.events}
            paused={store.eventLogPaused}
            onTogglePause={() =>
              store.setEventLogPaused(!store.eventLogPaused)
            }
            onClear={store.clearEvents}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
