import { useAppStore } from "@/stores/appStore";
import { Textarea } from "@/components/ui/textarea";

export function TextInput() {
  const text = useAppStore((s) => s.text);
  const setText = useAppStore((s) => s.setText);

  return (
    <div className="flex h-full flex-col">
      <label htmlFor="text-input" className="sr-only">
        Text to speak
      </label>
      <Textarea
        id="text-input"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Type or paste text here..."
        className="w-full flex-1 resize-none text-base focus-visible:border-zinc-900 focus-visible:ring-zinc-900/50"
      />
    </div>
  );
}
