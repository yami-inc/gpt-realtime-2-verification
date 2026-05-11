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
import {
  InstructionsEditor,
  MicPicker,
  MicToggle,
  ReasoningEffortSlider,
  ToolsChecklist,
  TurnDetectionPicker,
  VoicePicker,
} from "@/components/controls/Controls";
import {
  EventLogPanel,
  ToolCallHistoryPanel,
  TranscriptPanel,
} from "@/components/panels/Panels";
import { startRealtimeSession } from "@/lib/realtime/createSession";
import { createDefaultRegistry } from "@/lib/realtime/tools";
import { REALTIME_EVENT_TYPES } from "@/lib/realtime/eventTypes";
import type { RealtimeEventEnvelope } from "@/lib/realtime/eventTypes";
import { useMicDevices } from "@/lib/hooks/useMicDevices";
import { useRealtimeStore } from "@/lib/stores/realtimeStore";
import { formatError } from "@/lib/utils/formatError";

/**
 * gpt-realtime-2 を検証するメインタブ。
 * 接続/persona/generation/tools の 4 グループのコントロールと、
 * transcript / tool calls / event log の 3 観測パネルを表示する。
 */
export function RealtimeTab() {
  const store = useRealtimeStore();
  const [muted, setMuted] = useState(false);
  const mics = useMicDevices();

  // セッションを開始する
  const start = useCallback(async () => {
    // 既存 stream が残っていれば破棄
    store.mediaStream?.getTracks().forEach((t) => t.stop());
    store.resetRuntime();
    // 接続が完全に確立してから clear すると一瞬古いログが見えるが、
    // ここで先にクリアすると Start 直後に画面が空になり、新しい session の
    // ログだけが流入する形になり確認しやすい
    store.clearLogs();
    store.setStatus("connecting");
    try {
      const registry = createDefaultRegistry();
      const { session, mediaStream } = await startRealtimeSession({
        apiPath: "/api/realtime-session",
        registry,
        micDeviceId: store.selectedMicDeviceId || undefined,
        // UI で選んだ全 params をサーバーに渡し、ephemeral token と post-connect の
        // session.update に反映させる
        body: {
          voice: store.params.voice,
          instructions: store.params.instructions,
          turnDetection: store.params.turnDetection,
          enabledToolNames: store.params.enabledToolNames,
          reasoningEffort: store.params.reasoningEffort,
        },
      });
      store.setSession(session);
      store.setMediaStream(mediaStream);
      store.setStatus("live");

      // event 購読(SDK の on は型が複雑なため最小キャストで扱う)
      const s = session as unknown as {
        on: (
          event: string,
          cb: (...args: unknown[]) => void,
        ) => void;
      };

      // 全 raw transport events を EventLog に流しつつ、必要なものを抜き出す
      s.on("transport_event", (raw) => {
        const event = raw as RealtimeEventEnvelope;
        store.pushEvent(event);

        switch (event.type) {
          case REALTIME_EVENT_TYPES.audioTranscriptDelta: {
            const id =
              (event.item_id as string | undefined) ?? "assistant";
            store.appendTranscriptDelta(
              id,
              "assistant",
              (event.delta as string | undefined) ?? "",
            );
            break;
          }
          case REALTIME_EVENT_TYPES.audioTranscriptDone: {
            const id =
              (event.item_id as string | undefined) ?? "assistant";
            store.finalizeTranscript(
              id,
              event.transcript as string | undefined,
            );
            break;
          }
          case "conversation.item.input_audio_transcription.delta": {
            const id =
              (event.item_id as string | undefined) ?? "user";
            store.appendTranscriptDelta(
              id,
              "user",
              (event.delta as string | undefined) ?? "",
            );
            break;
          }
          case "conversation.item.input_audio_transcription.completed": {
            const id =
              (event.item_id as string | undefined) ?? "user";
            store.finalizeTranscript(
              id,
              event.transcript as string | undefined,
            );
            break;
          }
          case REALTIME_EVENT_TYPES.error: {
            const errObj = event.error as
              | { message?: string }
              | undefined;
            store.setError(errObj?.message ?? "unknown error");
            break;
          }
          default:
            break;
        }
      });

      // 割り込み発火 → 直前の streaming assistant 応答に interrupted バッジ
      s.on("audio_interrupted", () => {
        const transcript = useRealtimeStore.getState().transcript;
        const lastStreaming = [...transcript]
          .reverse()
          .find(
            (t) => t.role === "assistant" && t.status === "streaming",
          );
        if (lastStreaming) {
          useRealtimeStore.getState().markInterrupted(lastStreaming.id);
        }
      });

      // tool 開始/終了
      s.on("agent_tool_start", (...args) => {
        const toolCall = args[2] as {
          callId?: string;
          call_id?: string;
          name?: string;
          toolName?: string;
          arguments?: unknown;
          args?: unknown;
        } | undefined;
        if (!toolCall) return;
        store.upsertToolCall({
          callId:
            toolCall.callId ??
            toolCall.call_id ??
            crypto.randomUUID(),
          toolName: toolCall.name ?? toolCall.toolName ?? "(unknown)",
          args: toolCall.arguments ?? toolCall.args,
          startedAt: Date.now(),
        });
      });

      s.on("agent_tool_end", (...args) => {
        const toolCall = args[2] as {
          callId?: string;
          call_id?: string;
        } | undefined;
        const result = args[3];
        if (!toolCall) return;
        store.upsertToolCall({
          callId: toolCall.callId ?? toolCall.call_id ?? "",
          result,
          finishedAt: Date.now(),
        });
      });

      s.on("error", (err) => {
        console.error("[RealtimeTab] session error:", err);
        store.setStatus("error");
        store.setError(formatError(err));
      });
    } catch (e) {
      console.error("[RealtimeTab] start failed:", e);
      store.setStatus("error");
      store.setError(formatError(e));
    }
  }, [store]);

  // Stop 押下時にセッション終了
  const stop = useCallback(() => {
    const session = store.session as unknown as {
      close?: () => void;
    } | null;
    try {
      session?.close?.();
    } catch {
      /* noop */
    }
    // マイクトラックを解放してから state を初期化する
    store.mediaStream?.getTracks().forEach((t) => t.stop());
    store.resetRuntime();
  }, [store]);

  // アンマウント時に session を確実に閉じる
  useEffect(() => {
    return () => {
      const state = useRealtimeStore.getState();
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

  // mic mute の連動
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

  // 初回 enumerateDevices 完了後、未選択なら deviceId="default" を自動選択する
  // (マイクのシステム既定。OS 側で切り替えれば追従する)
  // 注: マイク権限未許可だと deviceId が "" になることがあり、空文字を入れると
  // ストアの selectedMicDeviceId が "" のままで本 effect が無限再実行されるため除外する
  useEffect(() => {
    if (mics.devices.length === 0) return;
    if (useRealtimeStore.getState().selectedMicDeviceId) return;
    const fallback =
      mics.devices.find((d) => d.deviceId === "default") ?? mics.devices[0];
    if (fallback?.deviceId) {
      useRealtimeStore.getState().setSelectedMicDeviceId(fallback.deviceId);
    }
  }, [mics.devices]);

  const isLive = store.status === "live";
  const isConnecting = store.status === "connecting";

  // Generation グループの copy 用 payload
  const generationPayload = {
    reasoningEffort: store.params.reasoningEffort,
    turnDetection: store.params.turnDetection,
  };

  return (
    <div className="grid h-full min-h-0 gap-4 lg:grid-cols-[380px_1fr]">
      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto pr-1 [scrollbar-gutter:stable]">
        <SectionCard
          title="Connection"
          copyPayload={{
            ...store.params,
            muted,
            status: store.status,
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
        </SectionCard>

        <SectionCard
          title="Persona"
          copyPayload={{
            voice: store.params.voice,
            instructions: store.params.instructions,
          }}
        >
          <VoicePicker
            value={store.params.voice}
            onChange={(v) => store.setParams({ voice: v })}
            disabled={isLive}
          />
          <InstructionsEditor
            value={store.params.instructions}
            onChange={(v) => store.setParams({ instructions: v })}
          />
          <p className="text-[10px] text-muted-foreground">
            voice の変更は再接続が必要です。instructions は接続前に編集してください。
          </p>
        </SectionCard>

        <SectionCard title="Generation" copyPayload={generationPayload}>
          <ReasoningEffortSlider
            value={store.params.reasoningEffort}
            onChange={(v) => store.setParams({ reasoningEffort: v })}
          />
          <TurnDetectionPicker
            value={store.params.turnDetection}
            onChange={(v) => store.setParams({ turnDetection: v })}
            disabled={isLive}
          />
        </SectionCard>

        <SectionCard
          title="Tools"
          copyPayload={{
            enabledToolNames: store.params.enabledToolNames,
          }}
        >
          <ToolsChecklist
            enabled={store.params.enabledToolNames}
            onChange={(next) =>
              store.setParams({ enabledToolNames: next })
            }
            disabled={isLive}
          />
        </SectionCard>
      </div>

      <Tabs
        defaultValue="transcript"
        className="flex min-h-0 flex-col gap-2"
      >
        <TabsList className="shrink-0">
          <TabsTrigger value="transcript">Transcript</TabsTrigger>
          <TabsTrigger value="tools">Tool Calls</TabsTrigger>
          <TabsTrigger value="events">Event Log</TabsTrigger>
        </TabsList>
        <TabsContent value="transcript" className="mt-0 min-h-0 flex-1">
          <TranscriptPanel entries={store.transcript} />
        </TabsContent>
        <TabsContent value="tools" className="mt-0 min-h-0 flex-1">
          <ToolCallHistoryPanel records={store.toolCalls} />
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
