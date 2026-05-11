"use client";

/**
 * gpt-realtime-translate サーバから降ってくる
 * `session.output_audio.delta`(base64 PCM16 24kHz mono、200ms フレーム)を
 * AudioContext のスケジューラに連続で積んで再生するヘルパ。
 *
 * - delta は連続して飛んでくるので、`AudioBufferSourceNode` を都度生成して
 *   `nextStartTime` で繋ぎ合わせる(隙間ができないようにする)。
 * - クライアント割り込み(`stop()`)で内部スケジュール時刻をリセットし、
 *   既に start 済みの source は immediate stop。
 */
export class Pcm16Player {
  /** 24kHz mono を前提に AudioContext を作る(降ってくる音声仕様) */
  private readonly ctx: AudioContext;
  private readonly destination: AudioNode;
  /** スケジュール済みの末尾時刻(ctx.currentTime ベース) */
  private nextStartTime = 0;
  /** start() 済みで再生待ち/再生中の Source 一覧(stop で全停止する) */
  private readonly active = new Set<AudioBufferSourceNode>();

  constructor(opts?: { sampleRate?: number; destination?: AudioNode }) {
    const sampleRate = opts?.sampleRate ?? 24000;
    // Safari は型上 AudioContext しか持たないが、ここでは標準の AudioContext で十分
    this.ctx = new AudioContext({ sampleRate });
    this.destination = opts?.destination ?? this.ctx.destination;
  }

  /**
   * ユーザー操作直後に呼んで AudioContext の suspended を解除する。
   * (autoplay policy 対応)
   */
  async resume(): Promise<void> {
    if (this.ctx.state === "suspended") {
      await this.ctx.resume();
    }
  }

  /**
   * base64 エンコードされた PCM16 little-endian モノラルチャンクを
   * デコードしてキューに積む。
   */
  enqueueBase64(base64: string): void {
    const i16 = base64ToInt16(base64);
    if (i16.length === 0) return;

    const buffer = this.ctx.createBuffer(1, i16.length, this.ctx.sampleRate);
    const f32 = buffer.getChannelData(0);
    for (let i = 0; i < i16.length; i++) {
      // Int16 → Float32([-1, 1])
      f32[i] = i16[i] / 0x8000;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(this.destination);

    const now = this.ctx.currentTime;
    const startAt = Math.max(this.nextStartTime, now);
    src.start(startAt);
    this.nextStartTime = startAt + buffer.duration;
    this.active.add(src);
    src.onended = () => {
      this.active.delete(src);
    };
  }

  /**
   * 現在キューに積まれた音声を全て即停止する(割り込み時に呼ぶ)。
   */
  stop(): void {
    for (const src of this.active) {
      try {
        src.stop();
      } catch {
        /* already stopped */
      }
    }
    this.active.clear();
    this.nextStartTime = this.ctx.currentTime;
  }

  /**
   * AudioContext を破棄する。close 後は再利用不可。
   */
  async dispose(): Promise<void> {
    this.stop();
    if (this.ctx.state !== "closed") {
      try {
        await this.ctx.close();
      } catch {
        /* noop */
      }
    }
  }
}

/**
 * base64 文字列を Int16Array(little-endian PCM16)に変換する。
 */
function base64ToInt16(base64: string): Int16Array {
  const bin = atob(base64);
  const len = bin.length;
  const u8 = new Uint8Array(len);
  for (let i = 0; i < len; i++) u8[i] = bin.charCodeAt(i);
  // PCM16 LE を直接 Int16Array として読む
  return new Int16Array(u8.buffer, u8.byteOffset, Math.floor(len / 2));
}
