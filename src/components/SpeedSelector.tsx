import { useAppStore } from "@/stores/appStore";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select";

const SPEEDS = ["0.5", "0.75", "1.0", "1.25", "1.5", "1.75", "2.0"];

export function SpeedSelector() {
  const selectedLanguage = useAppStore((s) => s.selectedLanguage);
  const speeds = useAppStore((s) => s.speeds);
  const setSpeedForLanguage = useAppStore((s) => s.setSpeedForLanguage);
  const hasApiKey = useAppStore((s) => s.hasApiKey);

  const currentSpeed = (speeds[selectedLanguage] || 1.0).toString();

  return (
    <Select
      value={currentSpeed}
      onValueChange={(value) => {
        if (value) {
          setSpeedForLanguage(selectedLanguage, parseFloat(value));
        }
      }}
      disabled={!hasApiKey}
    >
      <SelectTrigger className="w-full sm:w-28" aria-label="Select speed">
        <span className="flex flex-1 text-left">{currentSpeed}x</span>
      </SelectTrigger>
      <SelectContent>
        {SPEEDS.map((speed) => (
          <SelectItem key={speed} value={speed}>
            {speed}x
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
