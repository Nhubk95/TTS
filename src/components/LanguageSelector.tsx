import { useAppStore } from "@/stores/appStore";
import { LANGUAGES, getLanguage } from "@/lib/languages";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select";

function getDisplayName(code: string): string {
  const lang = getLanguage(code);
  if (!lang) return code;
  return lang.nativeName === lang.displayName
    ? lang.displayName
    : `${lang.nativeName} (${lang.displayName})`;
}

export function LanguageSelector() {
  const selectedLanguage = useAppStore((s) => s.selectedLanguage);
  const setSelectedLanguage = useAppStore((s) => s.setSelectedLanguage);

  return (
    <div className="flex flex-col gap-2 flex-1 min-w-0">
      <label className="text-sm font-medium text-foreground/80">Language</label>
      <Select
        value={selectedLanguage}
        onValueChange={(value) => { if (value) setSelectedLanguage(value); }}
      >
        <SelectTrigger className="w-full h-10 px-4 py-2 border border-input shadow-sm hover:border-border transition-colors outline-none focus:ring-2 focus:ring-ring focus:border-transparent text-sm" aria-label="Select language">
          <span className="flex flex-1 text-left">{getDisplayName(selectedLanguage)}</span>
        </SelectTrigger>
        <SelectContent>
          {LANGUAGES.map((lang) => (
            <SelectItem key={lang.code} value={lang.code}>
              {getDisplayName(lang.code)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
