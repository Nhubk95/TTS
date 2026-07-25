import { Play, Square } from "lucide-react";
import { useAppStore } from "@/stores/appStore";
import { useTts } from "@/hooks/useTts";
import { languageGapTooltip } from "@/lib/engines";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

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
  const engine = useAppStore((s) => s.engine);
  const selectedLanguage = useAppStore((s) => s.selectedLanguage);
  const { handlePlay } = useTts();

  // UI-04 / D-21: `null` while the active engine covers the selected language, so
  // Play re-enables the instant either one changes. No new loading state is added
  // here — D-10 reserves the existing `loading` state for the first-Play engine load.
  const gapTooltip = languageGapTooltip(engine, selectedLanguage);
  const isDisabled = playbackState === "loading" || gapTooltip !== null;

  const ariaLabel =
    playbackState === "idle"
      ? "Play speech"
      : playbackState === "loading"
        ? "Loading speech"
        : "Stop speech";

  const button = (
    <Button
      onClick={handlePlay}
      aria-label={ariaLabel}
      className="w-[120px] bg-zinc-900 text-white hover:bg-zinc-800"
      disabled={isDisabled}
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

  if (!gapTooltip) return button;

  return (
    // A disabled control emits no pointer events, so the explanation has to live on
    // a wrapper (the pattern VoiceSelector already uses). The trigger renders a
    // `<span>` rather than its default `<button>`: nesting the Play button inside a
    // button would be invalid markup.
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger
          render={<span className="inline-flex" title={gapTooltip} />}
        >
          {button}
        </TooltipTrigger>
        <TooltipContent>
          <p>{gapTooltip}</p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
