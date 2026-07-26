import { useCallback } from "react";
import { toast } from "sonner";
import { Channel } from "@tauri-apps/api/core";
import { useAppStore } from "@/stores/appStore";
import { useSettings } from "./useSettings";
import { synthesize, synthesizeStreaming, stopSynthesis } from "@/lib/tauri";
import type { ChunkEvent } from "@/lib/tauri";
import { playAudio, stopAudio, hasAudioCached } from "@/lib/audio";
import { AudioStreamQueue } from "@/lib/audioQueue";
import { getLanguage } from "@/lib/languages";
import {
  hasLanguageGap,
  isOfflineEngine,
  streamingThresholdFor,
} from "@/lib/engines";

// Track the active stream queue for stop support
let activeStreamQueue: AudioStreamQueue | null = null;

/**
 * Stops whatever streaming playback is in flight, if any.
 *
 * Exported because the queue handle lives at module scope and `stopAudio()` cannot reach
 * it: the queue schedules its own chunks, so stopping the shared source leaves already
 * scheduled audio playing. D-12 requires an engine switch to stop playback *and* abort
 * in-flight synthesis before releasing, so `useEngineSelection` calls this too.
 */
export function stopActiveStream(): void {
  if (activeStreamQueue) {
    activeStreamQueue.stop();
    activeStreamQueue = null;
  }
}

export function useTts() {
  const { text, selectedLanguage, playbackState, hasApiKey } = useAppStore();
  const speeds = useAppStore((s) => s.speeds);
  const getVoiceFor = useAppStore((s) => s.getVoiceFor);
  const engine = useAppStore((s) => s.engine);
  const setPlaybackState = useAppStore((s) => s.setPlaybackState);
  const setShowApiKeyPrompt = useAppStore((s) => s.setShowApiKeyPrompt);
  const { getApiKey } = useSettings();

  const handlePlay = useCallback(async () => {
    if (playbackState === "playing") {
      // Stop both streaming and non-streaming playback
      stopAudio();
      stopActiveStream();
      await stopSynthesis().catch(() => {});
      setPlaybackState("idle");
      return;
    }

    if (engine === "google" && !hasApiKey) {
      setShowApiKeyPrompt(true);
      return;
    }

    if (!text.trim()) {
      toast.error("Enter some text before pressing Play.");
      return;
    }

    const lang = getLanguage(selectedLanguage);
    if (!lang) {
      toast.error("Please select a language.");
      return;
    }

    // UI-04: Play is disabled in this state, but guard the hook too — the disabled
    // attribute is not a security boundary and a keyboard/programmatic path could still
    // reach here.
    if (hasLanguageGap(engine, selectedLanguage)) return;

    setPlaybackState("loading");

    try {
      // For offline engine, skip API key retrieval entirely
      let apiKey = "";
      if (engine === "google") {
        apiKey = (await getApiKey()) || "";
        if (!apiKey) {
          setShowApiKeyPrompt(true);
          setPlaybackState("idle");
          return;
        }
      }

      // UI-05 / D-19: voice memory is per engine, per language. `lang.defaultVoice` stays
      // the last-resort fallback; for offline engines VoiceSelector's auto-select effect
      // has already written a valid id by the time Play is reachable.
      const currentVoice =
        getVoiceFor(engine, selectedLanguage) ?? lang.defaultVoice;
      const currentSpeed = speeds[selectedLanguage] || 1.0;
      const cacheKey = `${engine}|${text}|${selectedLanguage}|${currentVoice}`;

      if (hasAudioCached(cacheKey)) {
        setPlaybackState("playing");
        await playAudio(null, cacheKey, currentSpeed);
        setPlaybackState("idle");
        return;
      }

      // Streaming path for long offline text. D-16: the threshold is per-engine
      // AND, for Supertonic, per script — kokoro 100, supertonic 50 for Latin
      // and 22 for CJK. Measured in plan 02-13; Japanese carries ~2.3x more
      // audio per character than Latin, so a single constant put one script or
      // the other outside the ~1 s first-audio budget.
      if (
        isOfflineEngine(engine) &&
        text.trim().length >= streamingThresholdFor(engine, selectedLanguage)
      ) {
        const queue = new AudioStreamQueue(currentSpeed);
        activeStreamQueue = queue;
        await queue.resume();

        setPlaybackState("playing");

        const onChunk = new Channel<ChunkEvent>();
        onChunk.onmessage = async (msg: ChunkEvent) => {
          if (queue.isStopped()) return;

          if (msg.event === "audio") {
            await queue.scheduleChunk(
              msg.data.audioBase64,
              msg.data.silenceMs
            );
          } else if (msg.event === "finished") {
            queue.markSynthesisDone();
          } else if (msg.event === "error") {
            queue.stop();
            activeStreamQueue = null;
            setPlaybackState("idle");
            toast.error(msg.data.message);
          }
        };

        queue.setOnFinished(() => {
          activeStreamQueue = null;
          setPlaybackState("idle");
        });

        try {
          await synthesizeStreaming(
            text,
            currentVoice,
            selectedLanguage,
            engine,
            onChunk
          );
        } catch (error) {
          if (!queue.isStopped()) {
            queue.stop();
            activeStreamQueue = null;
            setPlaybackState("idle");
            toast.error(
              "Offline speech generation failed. Try again or switch to Google Cloud."
            );
          }
        }
        return; // Skip the non-streaming path below
      }

      // Non-streaming path: short offline text or Google Cloud
      const audioBytes = await synthesize(
        text,
        lang.googleLanguageCode,
        selectedLanguage,
        currentVoice,
        apiKey,
        engine
      );

      setPlaybackState("playing");
      await playAudio(audioBytes, cacheKey, currentSpeed);
      setPlaybackState("idle");
    } catch (error) {
      setPlaybackState("idle");
      const message = error instanceof Error ? error.message : String(error);

      if (isOfflineEngine(engine)) {
        // Offline-specific error handling. Every fragment below is a verbatim slice of a
        // string Rust actually emits — the pairs are, in order:
        //   engine.rs / streaming.rs  "The offline speech model could not be loaded..."
        //   supertonic.rs            "Supertonic engine not initialized..."
        //   commands/tts.rs          "Supertonic model directory not found at ..."
        //   supertonic.rs            "Missing Supertonic model file: <path>"
        //   offline.rs               "Missing Kokoro model file: <path>"
        if (
          message.includes("model could not be loaded") ||
          message.includes("not initialized") ||
          message.includes("model directory not found") ||
          message.includes("Missing Supertonic model file")
        ) {
          if (engine === "supertonic") {
            // D-14: no silent fallback. The selection stays on Supertonic — a different
            // voice than the one chosen is confusing in a pronunciation app — and we
            // offer a re-download instead.
            toast.error("Supertonic failed to load — the model may be corrupted", {
              action: {
                label: "Re-download",
                onClick: () => useAppStore.getState().setShowModelManager(true),
              },
            });
          } else {
            toast.error(
              "The offline speech model could not be loaded. Try restarting the app."
            );
          }
        } else if (
          // `Missing Kokoro model file` is the real string for a bundled-model gap; the
          // v1.0 matcher looked only for "model not found"/"reinstalled", which that
          // string does not contain, so this fell through to the generic copy the moment
          // engine loading became lazy (02-06) and the error became reachable.
          message.includes("Missing Kokoro model file") ||
          message.includes("model not found") ||
          message.includes("reinstalled")
        ) {
          toast.error(
            "Offline speech model not found. The app may need to be reinstalled."
          );
        } else {
          toast.error(
            "Offline speech generation failed. Try again or switch to Google Cloud."
          );
        }
      } else {
        // Google-specific error handling
        if (message.includes("Network error") || message.includes("connect")) {
          toast.error(
            "Could not connect to the speech service. Check your internet connection and try again."
          );
        } else if (
          message.includes("401") ||
          message.includes("403") ||
          message.includes("API key")
        ) {
          toast.error(
            "Your API key was not accepted. Open Settings to verify your key."
          );
        } else if (message.includes("429")) {
          toast.error("Too many requests. Wait a moment and try again.");
        } else {
          toast.error(
            "Something went wrong generating speech. Try again in a moment."
          );
        }
      }
    }
  }, [
    text,
    selectedLanguage,
    playbackState,
    hasApiKey,
    speeds,
    getVoiceFor,
    engine,
    getApiKey,
    setPlaybackState,
    setShowApiKeyPrompt,
  ]);

  return { handlePlay, playbackState };
}

