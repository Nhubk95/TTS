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

// Track the active stream queue for stop support
let activeStreamQueue: AudioStreamQueue | null = null;

export function useTts() {
  const { text, selectedLanguage, playbackState, hasApiKey } = useAppStore();
  const speeds = useAppStore((s) => s.speeds);
  const selectedVoices = useAppStore((s) => s.selectedVoices);
  const engine = useAppStore((s) => s.engine);
  const setPlaybackState = useAppStore((s) => s.setPlaybackState);
  const setShowApiKeyPrompt = useAppStore((s) => s.setShowApiKeyPrompt);
  const { getApiKey } = useSettings();

  const handlePlay = useCallback(async () => {
    if (playbackState === "playing") {
      // Stop both streaming and non-streaming playback
      stopAudio();
      if (activeStreamQueue) {
        activeStreamQueue.stop();
        activeStreamQueue = null;
      }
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

      const currentVoice = selectedVoices[selectedLanguage] || lang.defaultVoice;
      const currentSpeed = speeds[selectedLanguage] || 1.0;
      const cacheKey = `${engine}|${text}|${selectedLanguage}|${currentVoice}`;

      if (hasAudioCached(cacheKey)) {
        setPlaybackState("playing");
        await playAudio(null, cacheKey, currentSpeed);
        setPlaybackState("idle");
        return;
      }

      // Streaming path for long offline text (per D-03: threshold 100 chars)
      if (engine === "offline" && text.trim().length >= 100) {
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
          await synthesizeStreaming(text, currentVoice, onChunk);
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

      if (engine === "offline") {
        // Offline-specific error handling
        if (
          message.includes("model could not be loaded") ||
          message.includes("not initialized")
        ) {
          toast.error(
            "The offline speech model could not be loaded. Try restarting the app."
          );
        } else if (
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
    selectedVoices,
    engine,
    getApiKey,
    setPlaybackState,
    setShowApiKeyPrompt,
  ]);

  return { handlePlay, playbackState };
}

