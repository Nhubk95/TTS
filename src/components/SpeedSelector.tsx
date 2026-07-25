import { useAppStore } from "@/stores/appStore";
import { SPEED_OPTIONS, clampSpeedForEngine } from "@/lib/engines";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

/** UI-SPEC §Speed clamp. Shown only while Supertonic is active. */
const CLAMP_TOOLTIP = "Supertonic supports 0.7x to 2.0x";

/**
 * v1.0 kept its speeds as the strings `"0.5"`, `"1.0"`, `"2.0"`. `SPEED_OPTIONS`
 * holds numbers, and `(1.0).toString()` is `"1"` — so formatting naively would
 * relabel every whole-number speed from `1.0x` to `1x`. Whole numbers keep one
 * decimal place; fractional values render as-is (`0.7`, `0.75`, `1.25`).
 */
function formatSpeed(speed: number): string {
  return Number.isInteger(speed) ? speed.toFixed(1) : String(speed);
}

export function SpeedSelector() {
  const engine = useAppStore((s) => s.engine);
  const selectedLanguage = useAppStore((s) => s.selectedLanguage);
  const speeds = useAppStore((s) => s.speeds);
  const setSpeedForLanguage = useAppStore((s) => s.setSpeedForLanguage);
  const hasApiKey = useAppStore((s) => s.hasApiKey);

  const options = SPEED_OPTIONS[engine];

  // D-23: clamp on READ so a stored sub-floor value always has a matching option.
  // This is deliberately not a write — the store already rewrites the stored value
  // on `setEngine` / `setSelectedLanguage`, and only for the language in view (D-30).
  // A write here would need an effect, and an effect would be the third clamp site.
  const currentSpeed = clampSpeedForEngine(engine, speeds[selectedLanguage] ?? 1.0);
  const currentValue = formatSpeed(currentSpeed);

  // UI-SPEC §6 bug fix: v1.0 disabled this control whenever no API key was stored,
  // which is meaningless for Kokoro and Supertonic — neither engine calls Google.
  const isDisabled = engine === "google" && !hasApiKey;

  const clampTooltip = engine === "supertonic" ? CLAMP_TOOLTIP : null;

  const triggerElement = (
    <SelectTrigger className="w-full sm:w-28" aria-label="Select speed">
      <span className="flex flex-1 text-left">{currentValue}x</span>
    </SelectTrigger>
  );

  return (
    <Select
      value={currentValue}
      onValueChange={(value) => {
        if (!value) return;
        const parsed = parseFloat(value);
        if (Number.isNaN(parsed)) return;
        setSpeedForLanguage(selectedLanguage, parsed);
      }}
      disabled={isDisabled}
    >
      {clampTooltip ? (
        // `render` merges the tooltip trigger INTO the select trigger rather than
        // wrapping it. TooltipTrigger renders a `<button>` by default, and nesting
        // the select's own button inside it would be invalid markup on an enabled
        // control. One button carries both behaviours.
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger render={triggerElement} />
            <TooltipContent>
              <p>{clampTooltip}</p>
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      ) : (
        triggerElement
      )}
      <SelectContent>
        {options.map((speed) => {
          const label = formatSpeed(speed);
          return (
            <SelectItem key={label} value={label}>
              {label}x
            </SelectItem>
          );
        })}
      </SelectContent>
    </Select>
  );
}
