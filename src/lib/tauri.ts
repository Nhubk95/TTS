import { invoke, Channel } from "@tauri-apps/api/core";

export async function synthesize(
  text: string,
  languageCode: string,
  voiceName: string,
  apiKey: string,
  engine: string
): Promise<ArrayBuffer> {
  return invoke<ArrayBuffer>("synthesize", {
    text,
    languageCode,
    voiceName,
    apiKey,
    engine,
  });
}

export async function testApiKey(apiKey: string): Promise<boolean> {
  return invoke<boolean>("test_api_key", { apiKey });
}

export interface Voice {
  languageCodes: string[];
  name: string;
  ssmlGender: string;
}

export async function tauriGetVoices(apiKey: string): Promise<Voice[]> {
  return invoke<Voice[]>("get_voices", { apiKey });
}

// --- Streaming TTS ---

export type ChunkEvent =
  | {
      event: "audio";
      data: {
        audioBase64: string;
        chunkIndex: number;
        progress: number;
        silenceMs: number;
      };
    }
  | { event: "finished"; data: { totalChunks: number } }
  | { event: "error"; data: { message: string } };

export async function synthesizeStreaming(
  text: string,
  voice: string,
  onChunk: Channel<ChunkEvent>
): Promise<void> {
  return invoke<void>("synthesize_streaming", { text, voice, onChunk });
}

export async function stopSynthesis(): Promise<void> {
  return invoke<void>("stop_synthesis", {});
}

