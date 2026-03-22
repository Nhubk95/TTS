import { Play, Square } from "lucide-react";
import { useAppStore } from "@/stores/appStore";
import { useTts } from "@/hooks/useTts";
import { Button } from "@/components/ui/button";

function Spinner() {
  return (
    <span
      className="inline-block size-4 animate-spin rounded-full border-2 border-white border-t-transparent"
      style={{ animationDuration: "0.6s", animationTimingFunction: "linear" }}
    />
  );
}

export function PlayButton() {
  const playbackState = useAppStore((s) => s.playbackState);
  const { handlePlay } = useTts();

  const ariaLabel =
    playbackState === "idle"
      ? "Play speech"
      : playbackState === "loading"
        ? "Loading speech"
        : "Stop speech";

  return (
    <Button
      onClick={handlePlay}
      aria-label={ariaLabel}
      className="w-[120px] bg-zinc-900 text-white hover:bg-zinc-800"
      disabled={playbackState === "loading"}
    >
      {playbackState === "idle" && (
        <>
          <Play className="size-4" />
          Play
        </>
      )}
      {playbackState === "loading" && (
        <>
          <Spinner />
          Loading...
        </>
      )}
      {playbackState === "playing" && (
        <>
          <Square className="size-3.5" />
          Stop
        </>
      )}
    </Button>
  );
}
