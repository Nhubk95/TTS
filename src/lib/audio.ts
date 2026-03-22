let audioContext: AudioContext | null = null;
let currentSource: AudioBufferSourceNode | null = null;

function getAudioContext(): AudioContext {
  if (!audioContext) {
    audioContext = new AudioContext();
  }
  return audioContext;
}

export async function playAudio(audioBytes: ArrayBuffer): Promise<void> {
  stopAudio();
  const ctx = getAudioContext();
  if (ctx.state === "suspended") {
    await ctx.resume();
  }
  const audioBuffer = await ctx.decodeAudioData(audioBytes.slice(0));
  return new Promise<void>((resolve) => {
    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(ctx.destination);
    source.onended = () => {
      currentSource = null;
      resolve();
    };
    source.start();
    currentSource = source;
  });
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
