/**
 * AudioStreamQueue — Web Audio API scheduled playback queue for streaming TTS chunks.
 *
 * Schedules decoded audio buffers to play at precise times with configurable silence
 * gaps between chunks (per D-05 punctuation rules).
 */
export class AudioStreamQueue {
  private ctx: AudioContext;
  private nextStartTime: number = 0;
  private sources: AudioBufferSourceNode[] = [];
  private speed: number;
  private stopped: boolean = false;
  private onFinishedCb: (() => void) | null = null;
  private pendingChunks: number = 0;
  private synthesisDone: boolean = false;

  constructor(speed: number = 1.0) {
    this.speed = speed;
    this.ctx = new AudioContext();
  }

  async resume(): Promise<void> {
    if (this.ctx.state === "suspended") {
      await this.ctx.resume();
    }
  }

  async scheduleChunk(
    audioBase64: string,
    silenceMs: number
  ): Promise<void> {
    if (this.stopped) return;

    // Decode base64 to ArrayBuffer
    const binary = atob(audioBase64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }

    const audioBuffer = await this.ctx.decodeAudioData(bytes.buffer.slice(0));
    if (this.stopped) return;

    const source = this.ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.playbackRate.value = this.speed;
    // preservesPitch for natural sound at different speeds
    (source as any).preservesPitch = true;
    source.connect(this.ctx.destination);

    // Schedule: first chunk plays immediately, subsequent chunks queue after previous
    const startAt =
      this.nextStartTime <= this.ctx.currentTime
        ? this.ctx.currentTime
        : this.nextStartTime;

    source.start(startAt);
    this.sources.push(source);

    // Account for playback speed in scheduling: duration at speed X = duration / X
    const effectiveDuration = audioBuffer.duration / this.speed;
    this.nextStartTime = startAt + effectiveDuration + silenceMs / 1000;

    // Track when last source ends for onFinished callback
    this.pendingChunks++;
    source.onended = () => {
      this.pendingChunks--;
      // Remove from sources array
      const idx = this.sources.indexOf(source);
      if (idx !== -1) this.sources.splice(idx, 1);
      // If synthesis is done AND no more chunks playing, call onFinished
      if (
        this.synthesisDone &&
        this.pendingChunks <= 0 &&
        this.onFinishedCb
      ) {
        this.onFinishedCb();
      }
    };
  }

  markSynthesisDone(): void {
    this.synthesisDone = true;
    // If no chunks are pending (e.g., all already played), fire immediately
    if (this.pendingChunks <= 0 && this.onFinishedCb) {
      this.onFinishedCb();
    }
  }

  setOnFinished(cb: () => void): void {
    this.onFinishedCb = cb;
  }

  stop(): void {
    this.stopped = true;
    for (const source of this.sources) {
      try {
        source.stop();
      } catch {
        /* already stopped */
      }
    }
    this.sources = [];
    this.ctx.close().catch(() => {});
  }

  isStopped(): boolean {
    return this.stopped;
  }
}
