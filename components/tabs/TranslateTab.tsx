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
  LanguagePicker,
  MicPicker,
  MicToggle,
} from "@/components/controls/Controls";
import {
  EventLogPanel,
  TranscriptPanel,
} from "@/components/panels/Panels";
import {
  acquireMicStream,
  fetchSessionToken,
} from "@/lib/realtime/createSession";
import { TranslateClient } from "@/lib/realtime/translateClient";
import { useMicDevices } from "@/lib/hooks/useMicDevices";
import { useTranslateStore } from "@/lib/stores/translateStore";
import { formatError } from "@/lib/utils/formatError";

/**
 * gpt-realtime-translate を検証するタブ。
 * SDK 経由は使えない(session.type:"realtime" を強制送信して translate が拒否)ため、
 * 自前 WebSocket クライアント `TranslateClient` で接続する。
 */
export function TranslateTab() {
  const store = useTranslateStore();
  const [muted, setMuted] = useState(false);
  const mics = useMicDevices();

  // 接続を開始する
  const start = useCallback(async () => {
    store.mediaStream?.getTracks().forEach((t) => t.stop());
    store.resetRuntime();
    // 新しい session の transcript / events だけが残るように、Start 時にクリアする
    store.clearLogs();
    store.setStatus("connecting");
    let mediaStream: MediaStream | null = null;
    let client: TranslateClient | null = null;
    try {
      // 1) ek_ token 発行
      const token = await fetchSessionToken("/api/translate-session", {
        outputLanguage: store.outputLanguage,
      });
      // 2) Mic 取得
      mediaStream = await acquireMicStream(
        store.selectedMicDeviceId || undefined,
      );
      // 3) WebSocket 接続 + Mic 送信開始
      client = new TranslateClient();
      await client.start({
        clientSecret: token.clientSecret,
        model: token.model,
        outputLanguage: store.outputLanguage,
        mediaStream,
        callbacks: {
          onEvent: (event) => store.pushEvent(event),
          onConnected: () => store.setStatus("live"),
          onInputTranscriptDelta: (id, delta) => {
            store.appendTranscriptDelta(id, "user", delta);
          },
          onInputTranscriptDone: (id, full) => {
            store.finalizeTranscript(id, full);
          },
          onOutputTranscriptDelta: (id, delta) => {
            store.appendTranscriptDelta(id, "assistant", delta);
          },
          onOutputTranscriptDone: (id, full) => {
            store.finalizeTranscript(id, full);
          },
          onError: (err) => {
            console.error("[TranslateTab] server error:", err);
            useTranslateStore.getState().setStatus("error");
            useTranslateStore.getState().setError(formatError(err));
          },
          onClose: (ev) => {
            console.warn("[TranslateTab] WebSocket closed:", ev);
            const s = useTranslateStore.getState();
            // ユーザー操作で stop 済みなら再 reset しない
            if (s.status === "live" || s.status === "connecting") {
              s.setStatus("idle");
            }
          },
        },
      });
      store.setClient(client);
      store.setMediaStream(mediaStream);
    } catch (e) {
      console.error("[TranslateTab] start failed:", e);
      mediaStream?.getTracks().forEach((t) => t.stop());
      await client?.close();
      store.setStatus("error");
      store.setError(formatError(e));
    }
  }, [store]);

  // 接続を終了する
  const stop = useCallback(() => {
    void store.client?.close();
    store.mediaStream?.getTracks().forEach((t) => t.stop());
    store.resetRuntime();
  }, [store]);

  // ページ離脱時の解放処理
  useEffect(() => {
    return () => {
      const state = useTranslateStore.getState();
      void state.client?.close();
      state.mediaStream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  // mute 切り替え
  useEffect(() => {
    store.client?.setMuted(muted);
  }, [muted, store.client]);

  // 初回 enumerateDevices 完了後、未選択なら deviceId="default" を自動選択
  // 注: マイク権限未許可だと deviceId が "" になることがあり、空文字を入れると
  // ストアの selectedMicDeviceId が "" のままで本 effect が無限再実行されるため除外する
  useEffect(() => {
    if (mics.devices.length === 0) return;
    if (useTranslateStore.getState().selectedMicDeviceId) return;
    const fallback =
      mics.devices.find((d) => d.deviceId === "default") ?? mics.devices[0];
    if (fallback?.deviceId) {
      useTranslateStore.getState().setSelectedMicDeviceId(fallback.deviceId);
    }
  }, [mics.devices]);

  const isLive = store.status === "live";
  const isBusy = store.status === "connecting" || isLive;

  return (
    <div className="grid h-full min-h-0 gap-4 lg:grid-cols-[340px_1fr]">
      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto pr-1 [scrollbar-gutter:stable]">
        <SectionCard
          title="Connection"
          copyPayload={{
            outputLanguage: store.outputLanguage,
            muted,
            status: store.status,
            selectedMicDeviceId: store.selectedMicDeviceId,
          }}
        >
          <MicPicker
            devices={mics.devices}
            value={store.selectedMicDeviceId}
            onChange={store.setSelectedMicDeviceId}
            disabled={isBusy}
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
            {isBusy ? (
              <Button
                onClick={stop}
                variant="destructive"
                size="sm"
                className="flex-1"
              >
                Stop
              </Button>
            ) : (
              <Button onClick={start} size="sm" className="flex-1">
                Start
              </Button>
            )}
          </div>
          <div className="rounded border border-sky-200 bg-sky-50 p-2 text-[11px] leading-relaxed text-sky-900">
            <p className="font-medium">ℹ Translate は WebSocket 直結で動作</p>
            <p className="mt-1">
              <code className="font-mono">@openai/agents-realtime</code> SDK は
              session.update 時に
              <code className="font-mono"> session.type:&quot;realtime&quot; </code>
              を強制送信し translate 専用エンドポイントで弾かれるため、
              本タブのみ SDK を介さず{" "}
              <code className="font-mono">/v1/realtime/translations</code>
              {" "}に自前 WebSocket で接続します(PCM16 / 24kHz)。
            </p>
          </div>
          {store.errorMessage && (
            <p className="text-xs text-rose-600 break-all">
              {store.errorMessage}
            </p>
          )}
        </SectionCard>

        <SectionCard
          title="Language"
          copyPayload={{ outputLanguage: store.outputLanguage }}
        >
          <LanguagePicker
            value={store.outputLanguage}
            onChange={store.setOutputLanguage}
            disabled={isBusy}
          />
          <p className="text-[10px] text-muted-foreground">
            出力言語を変更したら、Stop → Start で再接続してください。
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
          <TranscriptPanel entries={store.transcript} twoColumn />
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
