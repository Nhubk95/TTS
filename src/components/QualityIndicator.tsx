import { TriangleAlert } from "lucide-react";
import { useAppStore } from "@/stores/appStore";

export function QualityIndicator() {
  const engine = useAppStore((s) => s.engine);
  const selectedLanguage = useAppStore((s) => s.selectedLanguage);

  // Only show for offline engine + Japanese language
  if (engine !== "offline" || selectedLanguage !== "ja") {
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
