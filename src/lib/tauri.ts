import { invoke, Channel } from "@tauri-apps/api/core";

/**
 * One-shot synthesis for every engine (plan 02-06's `EngineId` dispatcher).
 *
 * `languageCode` and `lang` are BOTH required and are NOT interchangeable: Google needs
 * `"cmn-CN"`, Supertonic needs `"zh"`, and `"cmn-CN".split("-")[0]` is `"cmn"`. Dropping
 * `lang` does not fail loudly — 02-06 measured that Supertonic silently phonemizes as
 * English when the bare code is missing.
 */
export async function synthesize(
  text: string,
  languageCode: string,
  lang: string,
  voiceName: string,
  apiKey: string,
  engine: string
): Promise<ArrayBuffer> {
  return invoke<ArrayBuffer>("synthesize", {
    text,
    languageCode,
    lang,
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

/**
 * Sentence-by-sentence synthesis. Offline engines only — Rust answers google with
 * `Err("Streaming is only available for offline engines")`.
 *
 * `lang` is the bare app code (`"ja"`), never Google's (`"ja-JP"`); see `synthesize`.
 */
export async function synthesizeStreaming(
  text: string,
  voice: string,
  lang: string,
  engine: string,
  onChunk: Channel<ChunkEvent>
): Promise<void> {
  return invoke<void>("synthesize_streaming", {
    text,
    voice,
    lang,
    engine,
    onChunk,
  });
}

export async function stopSynthesis(): Promise<void> {
  return invoke<void>("stop_synthesis", {});
}

/**
 * D-11/D-12: aborts in-flight synthesis then drops the resident offline engine.
 * Idempotent — calling it with no engine loaded is a no-op, so every engine switch
 * (including a switch to Google Cloud) can call it unconditionally.
 */
export async function releaseOfflineEngine(): Promise<void> {
  return invoke<void>("release_offline_engine", {});
}

// --- Model manager (plan 02-08's five commands, DL-01..DL-06) ---

/**
 * One call answers "is the model here?" and carries BOTH of D-29's size figures, so no UI
 * surface ever hardcodes 123 or 139.
 */
export interface ModelStatusInfo {
  state: "missing" | "partial" | "installed";
  /** Bytes already in the `.part` file — the numerator of "Resume (55 MB of 123 MB)". */
  downloadedBytes: number;
  /** The tarball on the wire. 128,774,318 -> 123 MB. TRANSFER figure: progress denominator and resume label only. */
  archiveBytes: number;
  /** The extracted model. 145,316,356 -> 139 MB. DISK figure: CTA, prompt body, detail row, Settings row, removal confirm. */
  extractedBytes: number;
  /** What is actually on disk right now (0 when nothing is installed). */
  bytesOnDisk: number;
}

/** D-06's precheck. `ok === false` is a fact about the machine, never an error. */
export interface FreeSpaceInfo {
  ok: boolean;
  availableBytes: number;
  requiredBytes: number;
}

/**
 * Mirrors `commands::models::DownloadEvent` (tag `event`, content `data`, camelCase).
 *
 * `kind` is one of "network" | "disk" | "integrity" | "cancelled" | "unknown". Consumers
 * MUST switch on `kind`, never on `message` — the message is diagnostic text, not a contract.
 * Note that `progress.totalBytes` is always the archive (123 MB) figure.
 */
export type DownloadEvent =
  | { event: "progress"; data: { downloadedBytes: number; totalBytes: number } }
  | { event: "verifying" }
  | { event: "installing" }
  | { event: "done"; data: { bytesOnDisk: number } }
  | { event: "failed"; data: { kind: string; message: string } };

export async function modelStatus(): Promise<ModelStatusInfo> {
  return invoke<ModelStatusInfo>("model_status", {});
}

export async function checkModelFreeSpace(): Promise<FreeSpaceInfo> {
  return invoke<FreeSpaceInfo>("check_model_free_space", {});
}

/**
 * The returned promise stays PENDING for the whole download. Its owner must `.catch()` it —
 * a failure arrives twice by design (once as a `failed` channel event, once as a rejected
 * promise) so a consumer that only awaits still learns it failed. Render it once.
 */
export async function startModelDownload(
  onEvent: Channel<DownloadEvent>
): Promise<number> {
  return invoke<number>("start_model_download", { onEvent });
}

export async function cancelModelDownload(): Promise<void> {
  return invoke<void>("cancel_model_download", {});
}

/** Returns bytes reclaimed. Releases the resident engine before deleting a single file. */
export async function removeModel(): Promise<number> {
  return invoke<number>("remove_model", {});
}

