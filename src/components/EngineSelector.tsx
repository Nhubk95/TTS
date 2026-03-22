import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "./ui/select";
import { useAppStore } from "../stores/appStore";

const ENGINE_LABELS: Record<string, string> = {
  google: "Google Cloud (Online)",
  offline: "Kokoro v1.0 (Offline)",
};

export function EngineSelector() {
  const { engine, setEngine } = useAppStore();

  return (
    <div className="flex flex-col gap-2 flex-1 min-w-0">
      <label className="text-sm font-medium text-foreground/80">Model</label>
      <Select value={engine} onValueChange={(val) => { if (val) setEngine(val as "google" | "offline") }}>
        <SelectTrigger className="w-full h-10 px-4 py-2 border border-input shadow-sm hover:border-border transition-colors outline-none focus:ring-2 focus:ring-ring focus:border-transparent text-sm">
          <span className="flex flex-1 text-left truncate">{ENGINE_LABELS[engine] ?? engine}</span>
        </SelectTrigger>
        <SelectContent className="border border-border shadow-md rounded-md">
          <SelectItem value="google" className="cursor-pointer text-sm">Google Cloud (Online)</SelectItem>
          <SelectItem value="offline" className="cursor-pointer text-sm">Kokoro v1.0 (Offline)</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}
