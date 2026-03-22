import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { AudioStreamQueue } from "./audioQueue";

// Mock AudioContext and related Web Audio API objects
function createMockAudioContext() {
  let time = 0;
  const sources: any[] = [];

  const mockAudioBuffer = {
    duration: 0.5,
    length: 12000,
    numberOfChannels: 1,
    sampleRate: 24000,
    getChannelData: vi.fn(() => new Float32Array(12000)),
    copyFromChannel: vi.fn(),
    copyToChannel: vi.fn(),
  };

  const createMockSource = () => {
    const source: any = {
      buffer: null,
      playbackRate: { value: 1.0 },
      preservesPitch: true,
      connect: vi.fn(),
      start: vi.fn((startAt?: number) => {
        source._startedAt = startAt ?? time;
      }),
      stop: vi.fn(),
      onended: null,
      _startedAt: 0,
      _triggerEnd: () => {
        if (source.onended) source.onended();
      },
    };
    sources.push(source);
    return source;
  };

  const ctx: any = {
    state: "running",
    currentTime: time,
    destination: {},
    resume: vi.fn(async () => {
      ctx.state = "running";
    }),
    close: vi.fn(async () => {}),
    decodeAudioData: vi.fn(async () => ({ ...mockAudioBuffer })),
    createBufferSource: vi.fn(() => createMockSource()),
  };

  const advanceTime = (secs: number) => {
    time += secs;
    ctx.currentTime = time;
  };

  return { ctx, sources, advanceTime, mockAudioBuffer };
}

// Helper: create a minimal WAV file as base64
function makeTestWavBase64(): string {
  const sampleRate = 24000;
  const numSamples = Math.floor(sampleRate * 0.1);
  const dataSize = numSamples * 4;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const encoder = new TextEncoder();

  new Uint8Array(buffer, 0, 4).set(encoder.encode("RIFF"));
  view.setUint32(4, 36 + dataSize, true);
  new Uint8Array(buffer, 8, 4).set(encoder.encode("WAVE"));
  new Uint8Array(buffer, 12, 4).set(encoder.encode("fmt "));
  view.setUint32(16, 16, true);
  view.setUint16(20, 3, true); // IEEE float
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 4, true);
  view.setUint16(32, 4, true);
  view.setUint16(34, 32, true);
  new Uint8Array(buffer, 36, 4).set(encoder.encode("data"));
  view.setUint32(40, dataSize, true);

  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

describe("AudioStreamQueue", () => {
  let originalAudioContext: any;

  beforeEach(() => {
    originalAudioContext = (globalThis as any).AudioContext;
  });

  afterEach(() => {
    if (originalAudioContext) {
      (globalThis as any).AudioContext = originalAudioContext;
    } else {
      delete (globalThis as any).AudioContext;
    }
  });

  it("schedules first chunk to play immediately", async () => {
    const { ctx, sources } = createMockAudioContext();
    (globalThis as any).AudioContext = function () {
      return ctx;
    };

    const queue = new AudioStreamQueue(1.0);
    await queue.scheduleChunk(makeTestWavBase64(), 300);

    expect(sources.length).toBe(1);
    expect(sources[0].start).toHaveBeenCalled();
    const startArg = sources[0].start.mock.calls[0][0];
    expect(startArg).toBe(0);
  });

  it("applies playback speed to source nodes", async () => {
    const { ctx, sources } = createMockAudioContext();
    (globalThis as any).AudioContext = function () {
      return ctx;
    };

    const queue = new AudioStreamQueue(1.5);
    await queue.scheduleChunk(makeTestWavBase64(), 300);

    expect(sources[0].playbackRate.value).toBe(1.5);
  });

  it("schedules subsequent chunks after previous chunk + silence gap", async () => {
    const { ctx, sources, mockAudioBuffer } = createMockAudioContext();
    (globalThis as any).AudioContext = function () {
      return ctx;
    };

    ctx.decodeAudioData = vi.fn(async () => ({
      ...mockAudioBuffer,
      duration: 1.0,
    }));

    const queue = new AudioStreamQueue(1.0);
    await queue.scheduleChunk(makeTestWavBase64(), 300);
    await queue.scheduleChunk(makeTestWavBase64(), 150);

    expect(sources.length).toBe(2);
    // Second chunk: 0 + 1.0 + 0.3 = 1.3
    const secondStartArg = sources[1].start.mock.calls[0][0];
    expect(secondStartArg).toBeCloseTo(1.3, 2);
  });

  it("accounts for playback speed in scheduling", async () => {
    const { ctx, sources, mockAudioBuffer } = createMockAudioContext();
    (globalThis as any).AudioContext = function () {
      return ctx;
    };

    ctx.decodeAudioData = vi.fn(async () => ({
      ...mockAudioBuffer,
      duration: 2.0,
    }));

    const queue = new AudioStreamQueue(2.0);
    await queue.scheduleChunk(makeTestWavBase64(), 300);
    await queue.scheduleChunk(makeTestWavBase64(), 300);

    // At 2x speed: effective duration = 2.0/2.0 = 1.0s
    // Second starts at: 0 + 1.0 + 0.3 = 1.3
    const secondStart = sources[1].start.mock.calls[0][0];
    expect(secondStart).toBeCloseTo(1.3, 2);
  });

  it("stop() prevents further scheduling", async () => {
    const { ctx, sources } = createMockAudioContext();
    (globalThis as any).AudioContext = function () {
      return ctx;
    };

    const queue = new AudioStreamQueue(1.0);
    await queue.scheduleChunk(makeTestWavBase64(), 300);

    queue.stop();
    expect(queue.isStopped()).toBe(true);

    await queue.scheduleChunk(makeTestWavBase64(), 300);
    expect(sources.length).toBe(1); // Still only one source
  });

  it("stop() calls stop on all active sources", async () => {
    const { ctx, sources } = createMockAudioContext();
    (globalThis as any).AudioContext = function () {
      return ctx;
    };

    const queue = new AudioStreamQueue(1.0);
    await queue.scheduleChunk(makeTestWavBase64(), 300);
    await queue.scheduleChunk(makeTestWavBase64(), 300);

    queue.stop();

    expect(sources[0].stop).toHaveBeenCalled();
    expect(sources[1].stop).toHaveBeenCalled();
  });

  it("fires onFinished after synthesis done and all chunks played", async () => {
    const { ctx, sources } = createMockAudioContext();
    (globalThis as any).AudioContext = function () {
      return ctx;
    };

    const onFinished = vi.fn();
    const queue = new AudioStreamQueue(1.0);
    queue.setOnFinished(onFinished);

    await queue.scheduleChunk(makeTestWavBase64(), 300);

    // Synthesis done but chunk still playing
    queue.markSynthesisDone();
    expect(onFinished).not.toHaveBeenCalled();

    // Simulate chunk ends
    sources[0]._triggerEnd();
    expect(onFinished).toHaveBeenCalledTimes(1);
  });

  it("fires onFinished immediately if chunks ended before markSynthesisDone", async () => {
    const { ctx, sources } = createMockAudioContext();
    (globalThis as any).AudioContext = function () {
      return ctx;
    };

    const onFinished = vi.fn();
    const queue = new AudioStreamQueue(1.0);
    queue.setOnFinished(onFinished);

    await queue.scheduleChunk(makeTestWavBase64(), 300);

    sources[0]._triggerEnd();
    expect(onFinished).not.toHaveBeenCalled();

    queue.markSynthesisDone();
    expect(onFinished).toHaveBeenCalledTimes(1);
  });

  it("resumes suspended AudioContext", async () => {
    const { ctx } = createMockAudioContext();
    ctx.state = "suspended";
    (globalThis as any).AudioContext = function () {
      return ctx;
    };

    const queue = new AudioStreamQueue(1.0);
    await queue.resume();

    expect(ctx.resume).toHaveBeenCalled();
    expect(ctx.state).toBe("running");
  });
});
