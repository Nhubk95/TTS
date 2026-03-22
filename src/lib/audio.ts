let audioContext: AudioContext | null = null;
let currentSource: AudioBufferSourceNode | null = null;
const audioCache = new Map<string, AudioBuffer>();

function getAudioContext(): AudioContext {
  if (!audioContext) {
    audioContext = new AudioContext();
  }
  return audioContext;
}

export async function playAudio(audioBytes: ArrayBuffer | null, cacheKey: string, speed: number = 1.0): Promise<void> {
  stopAudio();
  const ctx = getAudioContext();
  if (ctx.state === "suspended") {
    await ctx.resume();
  }

  let audioBuffer = audioCache.get(cacheKey);

  if (!audioBuffer) {
    if (!audioBytes) {
      throw new Error("Audio bytes required for un-cached playback");
    }
    audioBuffer = await ctx.decodeAudioData(audioBytes.slice(0));
    audioCache.set(cacheKey, audioBuffer);
  }

  return new Promise<void>((resolve) => {
    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.playbackRate.value = speed;
    (source as any).preservesPitch = true;
    source.connect(ctx.destination);
    source.onended = () => {
      currentSource = null;
      resolve();
    };
    source.start();
    currentSource = source;
  });
}

export function hasAudioCached(cacheKey: string): boolean {
  return audioCache.has(cacheKey);
}

export function setPlaybackRate(rate: number): void {
  if (currentSource) {
    currentSource.playbackRate.value = rate;
  }
}

export function stopAudio(): void {
  if (currentSource) {
    try {
      currentSource.stop();
    } catch {
      // Already stopped
    }
    currentSource = null;
  }
}

export function isPlaying(): boolean {
  return currentSource !== null;
}
