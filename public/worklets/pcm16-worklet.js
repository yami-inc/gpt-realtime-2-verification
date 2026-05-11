/**
 * Mic から流れてくる Float32 サンプルを PCM16(Int16) に変換し
 * 親スレッドへ port.postMessage で送る AudioWorklet processor。
 *
 * AudioContext を 24kHz で作っておけば、ブラウザ側のリサンプラ任せで
 * 24kHz の Float32 が流れてくる(Web Audio の仕様)。
 *
 * 1 chunk = 約 128 frame(AudioWorklet 標準)。OpenAI Realtime API の
 * input_audio_buffer.append は任意サイズで受けてくれるが、極端に小さい
 * パケットを大量送信するのを避けるため、約 100ms 単位(2400 sample)に
 * 内部でバッファリングしてから flush する。
 */
const TARGET_FLUSH_SAMPLES = 2400; // 24000Hz * 0.1s

class Pcm16Worklet extends AudioWorkletProcessor {
  /** @type {Int16Array} */
  _buffer = new Int16Array(TARGET_FLUSH_SAMPLES);
  /** @type {number} */
  _filled = 0;

  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0) return true;
    const ch = input[0];
    if (!ch || ch.length === 0) return true;

    for (let i = 0; i < ch.length; i++) {
      const s = Math.max(-1, Math.min(1, ch[i]));
      this._buffer[this._filled++] = s < 0 ? s * 0x8000 : s * 0x7fff;

      if (this._filled >= this._buffer.length) {
        // copy to a fresh Int16Array(transferable) before postMessage
        const out = new Int16Array(this._filled);
        out.set(this._buffer.subarray(0, this._filled));
        this.port.postMessage(out, [out.buffer]);
        this._filled = 0;
      }
    }
    return true;
  }
}

registerProcessor("pcm16-worklet", Pcm16Worklet);
