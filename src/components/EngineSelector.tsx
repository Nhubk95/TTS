import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "./ui/select";
import { ENGINE_IDS, ENGINE_LABELS, type EngineId } from "@/lib/engines";
import { useEngineSelection } from "@/hooks/useEngineSelection";

/**
 * UI-01 / D-24. Three plain labels and nothing else — no icon, no chip, no subtitle, no
 * install-state decoration: install state is expressed by the Model Manager, not by
 * dressing up an option, and no copy here may imply ranking between engines.
 *
 * The value is fully controlled by the store and only `selectEngine` writes it, so
 * choosing Supertonic without the model leaves the trigger showing the previous engine
 * (D-01/D-13) rather than flipping and then reverting.
 */
export function EngineSelector() {
  const { engine, selectEngine } = useEngineSelection();

  return (
    <div className="flex flex-col gap-2 flex-1 min-w-0">
      <label className="text-sm font-medium text-foreground/80">Model</label>
      <Select value={engine} onValueChange={(val) => { if (val) void selectEngine(val as EngineId) }}>
        <SelectTrigger className="w-full h-10 px-4 py-2 border border-input shadow-sm hover:border-border transition-colors outline-none focus:ring-2 focus:ring-ring focus:border-transparent text-sm">
          <span className="flex flex-1 text-left truncate">{ENGINE_LABELS[engine] ?? engine}</span>
        </SelectTrigger>
        <SelectContent className="border border-border shadow-md rounded-md">
          {ENGINE_IDS.map((id) => (
            <SelectItem key={id} value={id} className="cursor-pointer text-sm">{ENGINE_LABELS[id]}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
