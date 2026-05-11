"use client";

import type { RealtimeEventEnvelope } from "@/lib/realtime/eventTypes";
import { Pcm16Player } from "@/lib/realtime/audio/pcm16Player";

/** WebSocket 接続先(translate 専用エンドポイント) */
const TRANSLATE_WS_URL =
  "wss://api.openai.com/v1/realtime/translations?model=";

/** AudioWorklet processor の URL(public/worklets/ から配信) */
const PCM16_WORKLET_URL = "/worklets/pcm16-worklet.js";

/** translate サーバが返す転写・音声 delta event 名(通常 Realtime と異なる) */
const EVENT = {
  sessionCreated: "session.created",
  sessionUpdated: "session.updated",
  sessionClosed: "session.closed",
  inputTranscriptDelta: "session.input_transcript.delta",
  inputTranscriptDone: "session.input_transcript.done",
  outputTranscriptDelta: "session.output_transcript.delta",
  outputTranscriptDone: "session.output_transcript.done",
  outputAudioDelta: "session.output_audio.delta",
  error: "error",
} as const;

/**
 * translateClient のコールバック。
 * 全 server event は `onEvent` でも素通り(Event Log 表示用)、
 * 主要な転写は専用コールバックでも届くようにする。
 */
export interface TranslateClientCallbacks {
  /** すべての server event を渡す(Event Log 用) */
  onEvent?: (event: RealtimeEventEnvelope) => void;
  /** 原文の transcript delta(累積前のデルタテキスト) */
  onInputTranscriptDelta?: (id: string, delta: string) => void;
  /** 原文の transcript 完了 */
  onInputTranscriptDone?: (id: string, full?: string) => void;
  /** 訳文の transcript delta */
  onOutputTranscriptDelta?: (id: string, delta: string) => void;
  /** 訳文の transcript 完了 */
  onOutputTranscriptDone?: (id: string, full?: string) => void;
  /** 接続が確立し session.created を受信 */
  onConnected?: () => void;
  /** WebSocket クローズ */
  onClose?: (ev: CloseEvent) => void;
  /** クライアント側エラー(取得処理失敗・WebSocket error 等) */
  onError?: (e: unknown) => void;
}

export interface StartTranslateSessionOpts {
  /** ek_ ephemeral token(/api/translate-session で取得) */
  clientSecret: string;
  /** モデル名("gpt-realtime-translate" 等) */
  model: string;
  /** 出力言語コード ISO 639-1(再接続不要なら不要) */
  outputLanguage: string;
  /** 使う Mic stream(呼び出し側で取得済みのものを渡す) */
  mediaStream: MediaStream;
  /** コールバック */
  callbacks: TranslateClientCallbacks;
}

/**
 * gpt-realtime-translate を WebSocket で直接駆動するクライアント。
 * `@openai/agents-realtime` SDK は内部で session.update 時に
 * `session.type: "realtime"` を強制送信するため、translate エンドポイントでは
 * 即エラーになる。本実装は SDK を介さず仕様通りの payload だけ送る。
 */
export class TranslateClient {
  private ws: WebSocket | null = null;
  private audioCtx: AudioContext | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private mediaStream: MediaStream | null = null;
  private player: Pcm16Player | null = null;
  private callbacks: TranslateClientCallbacks = {};
  private muted = false;
  private closed = false;

  /** 接続を開始し、session.update を投げて Mic 送信を始める。 */
  async start(opts: StartTranslateSessionOpts): Promise<void> {
    this.callbacks = opts.callbacks;
    this.mediaStream = opts.mediaStream;

    // 1) WebSocket 接続(subprotocol 経由で ek_ 認証)
    const url = `${TRANSLATE_WS_URL}${encodeURIComponent(opts.model)}`;
    // GA 版 ek_ client secret では "openai-beta.realtime-v1" subprotocol を
    // 付けると api_version_mismatch エラーになるため、付けない。
    const ws = new WebSocket(url, [
      "realtime",
      `openai-insecure-api-key.${opts.clientSecret}`,
    ]);
    this.ws = ws;

    ws.addEventListener("message", (ev) => this.handleMessage(ev));
    ws.addEventListener("error", (ev) => {
      // WebSocket の error event は詳細を出さないので可能な範囲で形式化
      this.callbacks.onError?.(ev);
    });
    ws.addEventListener("close", (ev) => {
      this.cleanupAudio();
      this.callbacks.onClose?.(ev);
    });

    // open を待ってから初期 session.update を送る
    await new Promise<void>((resolve, reject) => {
      const onOpen = () => {
        ws.removeEventListener("open", onOpen);
        ws.removeEventListener("error", onErrorOnce);
        resolve();
      };
      const onErrorOnce = (e: Event) => {
        ws.removeEventListener("open", onOpen);
        ws.removeEventListener("error", onErrorOnce);
        reject(new Error(`translate WebSocket open failed: ${e.type}`));
      };
      ws.addEventListener("open", onOpen);
      ws.addEventListener("error", onErrorOnce);
    });

    // 2) 初期 session.update payload(session.type は付けない!)
    this.send({
      type: "session.update",
      session: {
        audio: {
          input: {
            transcription: { model: "gpt-realtime-whisper" },
            noise_reduction: { type: "near_field" },
          },
          output: { language: opts.outputLanguage },
        },
      },
    });

    // 3) Player 起動 → Mic を AudioWorklet 経由で送信開始
    this.player = new Pcm16Player({ sampleRate: 24000 });
    await this.player.resume();
    await this.startMicPipeline(opts.mediaStream);
  }

  /** Mic mute / unmute(WS は閉じない) */
  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  /** 出力言語切替には再接続が必要(translate 仕様)なので close するだけ */
  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    this.cleanupAudio();
    if (this.ws) {
      try {
        // 可能なら綺麗にサーバ側でも終わらせる(失敗しても TCP close は走る)
        if (this.ws.readyState === WebSocket.OPEN) {
          this.send({ type: "session.close" });
        }
        this.ws.close();
      } catch {
        /* noop */
      }
      this.ws = null;
    }
  }

  /** 内部: 任意の client event を JSON で送信 */
  private send(event: Record<string, unknown>): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify(event));
  }

  /** 内部: server message ハンドラ。JSON parse → 既知 event を割り振る */
  private handleMessage(ev: MessageEvent): void {
    let parsed: RealtimeEventEnvelope;
    try {
      parsed = JSON.parse(typeof ev.data === "string" ? ev.data : "") as RealtimeEventEnvelope;
    } catch {
      return;
    }
    this.callbacks.onEvent?.(parsed);

    switch (parsed.type) {
      case EVENT.sessionCreated:
        this.callbacks.onConnected?.();
        break;
      case EVENT.inputTranscriptDelta: {
        const id = (parsed.item_id as string | undefined) ?? "user";
        const delta = (parsed.delta as string | undefined) ?? "";
        if (delta) this.callbacks.onInputTranscriptDelta?.(id, delta);
        break;
      }
      case EVENT.inputTranscriptDone: {
        const id = (parsed.item_id as string | undefined) ?? "user";
        const transcript = parsed.transcript as string | undefined;
        this.callbacks.onInputTranscriptDone?.(id, transcript);
        break;
      }
      case EVENT.outputTranscriptDelta: {
        const id = (parsed.item_id as string | undefined) ?? "assistant";
        const delta = (parsed.delta as string | undefined) ?? "";
        if (delta) this.callbacks.onOutputTranscriptDelta?.(id, delta);
        break;
      }
      case EVENT.outputTranscriptDone: {
        const id = (parsed.item_id as string | undefined) ?? "assistant";
        const transcript = parsed.transcript as string | undefined;
        this.callbacks.onOutputTranscriptDone?.(id, transcript);
        break;
      }
      case EVENT.outputAudioDelta: {
        const audio = parsed.delta as string | undefined;
        if (audio && this.player) this.player.enqueueBase64(audio);
        break;
      }
      case EVENT.error:
        this.callbacks.onError?.(parsed);
        break;
      default:
        break;
    }
  }

  /** 内部: AudioWorklet を立ち上げ Mic → PCM16 → WS append のパイプを作る */
  private async startMicPipeline(stream: MediaStream): Promise<void> {
    const ctx = new AudioContext({ sampleRate: 24000 });
    this.audioCtx = ctx;

    await ctx.audioWorklet.addModule(PCM16_WORKLET_URL);
    const node = new AudioWorkletNode(ctx, "pcm16-worklet");
    const source = ctx.createMediaStreamSource(stream);
    source.connect(node);
    // worklet は副作用が出力依存なので、output に dummy 接続してプロセッサを駆動する
    // ※ destination に直接繋ぐとマイクのループバックが発生するため、ゲイン 0 を経由する
    const silentGain = ctx.createGain();
    silentGain.gain.value = 0;
    node.connect(silentGain).connect(ctx.destination);

    node.port.onmessage = (e) => {
      const data = e.data as Int16Array;
      if (!data || data.length === 0) return;
      if (this.muted) return;
      const base64 = int16ToBase64(data);
      // translate エンドポイントは client event 名も "session." プレフィックス必須
      this.send({
        type: "session.input_audio_buffer.append",
        audio: base64,
      });
    };

    this.workletNode = node;
    this.micSource = source;
  }

  /** 内部: Audio パイプライン解放(WS は別) */
  private cleanupAudio(): void {
    try {
      this.workletNode?.port.close();
      this.workletNode?.disconnect();
    } catch {
      /* noop */
    }
    try {
      this.micSource?.disconnect();
    } catch {
      /* noop */
    }
    if (this.audioCtx && this.audioCtx.state !== "closed") {
      this.audioCtx.close().catch(() => {});
    }
    this.audioCtx = null;
    this.workletNode = null;
    this.micSource = null;

    void this.player?.dispose();
    this.player = null;

    // mediaStream は呼び出し側で stop() する設計(他 tab と共通)
    this.mediaStream = null;
  }
}

/**
 * Int16Array を base64 文字列に変換する。
 * 大きな配列でも String.fromCharCode の引数上限を超えないようチャンク分割する。
 */
function int16ToBase64(i16: Int16Array): string {
  const u8 = new Uint8Array(i16.buffer, i16.byteOffset, i16.byteLength);
  let bin = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < u8.length; i += CHUNK) {
    const sub = u8.subarray(i, Math.min(i + CHUNK, u8.length));
    bin += String.fromCharCode(...sub);
  }
  return btoa(bin);
}
