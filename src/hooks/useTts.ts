import { useCallback } from "react";
import { toast } from "sonner";
import { useAppStore } from "@/stores/appStore";
import { useSettings } from "./useSettings";
import { synthesize } from "@/lib/tauri";
import { playAudio, stopAudio } from "@/lib/audio";
import { getLanguage } from "@/lib/languages";

export function useTts() {
  const { text, selectedLanguage, playbackState, hasApiKey } = useAppStore();
  const setPlaybackState = useAppStore((s) => s.setPlaybackState);
  const setShowApiKeyPrompt = useAppStore((s) => s.setShowApiKeyPrompt);
  const { getApiKey } = useSettings();

  const handlePlay = useCallback(async () => {
    if (playbackState === "playing") {
      stopAudio();
      setPlaybackState("idle");
      return;
    }

    if (!hasApiKey) {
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
      const apiKey = await getApiKey();
      if (!apiKey) {
        setShowApiKeyPrompt(true);
        setPlaybackState("idle");
        return;
      }

      const audioBytes = await synthesize(
        text,
        lang.googleLanguageCode,
        lang.defaultVoice,
        apiKey
      );

      setPlaybackState("playing");
      await playAudio(audioBytes);
      setPlaybackState("idle");
    } catch (error) {
      setPlaybackState("idle");
      const message = error instanceof Error ? error.message : String(error);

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
  }, [
    text,
    selectedLanguage,
    playbackState,
    hasApiKey,
    getApiKey,
    setPlaybackState,
    setShowApiKeyPrompt,
  ]);

  return { handlePlay, playbackState };
}
