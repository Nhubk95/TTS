import { TriangleAlert } from "lucide-react";
import { useAppStore } from "@/stores/appStore";
import { languageGapMessage } from "@/lib/engines";
import { Button } from "@/components/ui/button";
import { selectEngineTo } from "@/hooks/useEngineSelection";

/**
 * The warning strip below the selector row. Two mutually exclusive variants
 * (UI-SPEC §4):
 *
 * 1. The language gap (UI-04 / D-21 / D-22) — Supertonic with ZH or TH. It blocks
 *    Play, so it is a `role="alert"` and carries the one-click fix.
 * 2. The v1.0 Kokoro Japanese quality note — informational, so it stays a
 *    `role="status"` with no action. Its copy is unchanged; removing it is gated
 *    on Phase 3 (SUPER-FUTURE-02).
 *
 * The gap is checked FIRST so the variants are structurally exclusive rather than
 * exclusive by coincidence of their conditions.
 *
 * The amber `hsl(38 92% 50%)` is inherited verbatim from v1.0 and is an ICON GLYPH
 * colour only — never a background, never text (UI-SPEC §Color, §Accessibility).
 */
export function QualityIndicator() {
  const engine = useAppStore((s) => s.engine);
  const selectedLanguage = useAppStore((s) => s.selectedLanguage);

  // Copy comes from engines.ts, which substitutes SHORT_LANGUAGE_NAME ("Chinese"),
  // not LANGUAGES[].displayName ("Chinese (Mandarin)").
  const gapMessage = languageGapMessage(engine, selectedLanguage);

  if (gapMessage) {
    return (
      <div
        className="flex items-center gap-1 mt-1 px-6 md:px-8 max-w-7xl mx-auto w-full"
        role="alert"
      >
        <TriangleAlert
          className="h-3.5 w-3.5 shrink-0"
          style={{ color: "hsl(38 92% 50%)" }}
          aria-hidden="true"
        />
        <span className="text-sm text-muted-foreground">{gapMessage}</span>
        {/* D-21 locks a SINGLE action. Google Cloud stays reachable through the
            engine selector, which is never disabled, so no second button.

            This goes through `selectEngineTo`, not `setEngine`: it is an engine switch
            like any other, so D-11's release and D-12's stop-playback apply here too. */}
        <Button
          variant="outline"
          size="xs"
          className="ml-2"
          onClick={() => void selectEngineTo("kokoro")}
        >
          Switch to Kokoro
        </Button>
      </div>
    );
  }

  // Only show for the Kokoro engine + Japanese language. (`offline` was renamed
  // to `kokoro` by STATE-01; the condition is otherwise the v1.0 one.)
  if (engine !== "kokoro" || selectedLanguage !== "ja") {
    return null;
  }

  return (
    <div
      className="flex items-center gap-1 mt-1 px-6 md:px-8 max-w-7xl mx-auto w-full"
      role="status"
    >
      <TriangleAlert
        className="h-3.5 w-3.5 shrink-0"
        style={{ color: "hsl(38 92% 50%)" }}
        aria-hidden="true"
      />
      <span className="text-sm text-muted-foreground">
        Offline Japanese quality is limited
      </span>
    </div>
  );
}
