"use client";

import {
  OpenAIRealtimeWebRTC,
  RealtimeAgent,
  RealtimeSession,
  tool,
} from "@openai/agents-realtime";
import type { ToolRegistry } from "@/lib/realtime/tools/registry";
import type { SessionTokenResponse } from "@/lib/types/session";

/**
 * `/api/<mode>-session` から ephemeral token を取得する。
 * 失敗時はステータスとレスポンス本文を含めて例外を投げる。
 */
export async function fetchSessionToken(
  apiPath: string,
  body?: unknown,
): Promise<SessionTokenResponse> {
  const r = await fetch(apiPath, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });
  if (!r.ok) {
    const text = await r.text();
    throw new Error(
      `token fetch failed (${r.status}): ${text.slice(0, 800)}`,
    );
  }
  return (await r.json()) as SessionTokenResponse;
}

/**
 * 指定された deviceId(あるいは指定なし=既定)で Mic から `MediaStream` を取得する。
 * 失敗時は分かりやすい日本語エラーで例外化する。
 */
export async function acquireMicStream(
  deviceId?: string,
): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: deviceId ? { deviceId: { exact: deviceId } } : true,
      video: false,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    throw new Error(`マイクの取得に失敗しました: ${msg}`);
  }
}

/**
 * RealtimeSession を生成して WebRTC で接続する。tool は ToolRegistry から取り込む。
 * micDeviceId が指定された場合はそのマイクを使い、未指定なら既定のマイクが使われる。
 * Translate モードは SDK が `session.type:"realtime"` を強制送信するため使えない。
 * 翻訳タブは `lib/realtime/translateClient.ts` の自前 WebSocket 実装を使う。
 * 戻り値の `mediaStream` は呼び出し側で stop() を確実に呼ぶこと。
 */
export async function startRealtimeSession(opts: {
  apiPath: string;
  registry?: ToolRegistry;
  body?: unknown;
  modelOverride?: string;
  micDeviceId?: string;
}): Promise<{
  session: RealtimeSession;
  token: SessionTokenResponse;
  mediaStream: MediaStream;
}> {
  const token = await fetchSessionToken(opts.apiPath, opts.body);

  // 選択された Mic デバイスから音声 stream を取得する
  const mediaStream = await acquireMicStream(opts.micDeviceId);

  // Agents SDK の tool() は parameters に ZodObject を期待するが、
  // FunctionToolDef は ZodTypeAny で受けているため型を narrow できない。
  // 実態としてデモ tool は z.object(...) で必ず ZodObject なので、
  // ここでは ts-expect-error で SDK 側のオーバーロード要件を明示的に許容する。
  // token.defaults.enabledToolNames(=サーバ側で正規化済の有効 tool 名)で絞り込み、
  // SDK 側の自動 session.update でも有効 tool だけが反映されるようにする。
  const enabledNames = new Set(token.defaults.enabledToolNames);
  const sdkTools =
    opts.registry
      ?.listFunctionTools()
      .filter((t) => enabledNames.has(t.name))
      .map((t) =>
        tool({
          name: t.name,
          description: t.description,
          // @ts-expect-error parameters は実態として ZodObject だが TS で narrow できない
          parameters: t.parameters,
          execute: async (args: unknown) => {
            const result = await t.handler(args as never, {
              callId: "",
              startedAt: Date.now(),
            });
            return typeof result === "string" ? result : JSON.stringify(result);
          },
        }),
      ) ?? [];

  const agent = new RealtimeAgent({
    name: "realtime-verifier",
    instructions: token.defaults.instructions,
    voice: token.defaults.voice,
    tools: sdkTools,
  });

  const model = opts.modelOverride ?? token.model;
  // turn_detection: "none" は SDK config 側に null を渡して VAD を無効化する。
  const turnDetectionConfig =
    token.defaults.turnDetection === "none"
      ? null
      : { type: token.defaults.turnDetection };

  const session = new RealtimeSession(agent, {
    model,
    transport: new OpenAIRealtimeWebRTC({ mediaStream }),
    config: {
      audio: {
        input: { turnDetection: turnDetectionConfig },
        output: { voice: token.defaults.voice },
      },
    },
  });

  try {
    await session.connect({ apiKey: token.clientSecret });
  } catch (e) {
    // 接続失敗時は確保した stream を確実に解放する
    mediaStream.getTracks().forEach((t) => t.stop());
    throw e;
  }

  // reasoning は token 発行時の payload に乗せられないため、接続後の
  // session.update で適用する。SDK の typed config には無いため transport 経由で
  // raw event を送る。失敗しても主機能には影響しないので例外は握りつぶす。
  try {
    const transport = (
      session as unknown as {
        transport?: { sendEvent?: (e: Record<string, unknown>) => void };
      }
    ).transport;
    if (transport?.sendEvent) {
      transport.sendEvent({
        type: "session.update",
        session: {
          type: "realtime",
          // gpt-realtime-2 はネストした reasoning.effort で受け取る
          // (旧 session.reasoning_effort はサポート外)。
          reasoning: { effort: token.defaults.reasoningEffort },
        },
      });
    }
  } catch (e) {
    console.warn(
      "[createSession] post-connect session.update (reasoning) failed:",
      e,
    );
  }

  return { session, token, mediaStream };
}
