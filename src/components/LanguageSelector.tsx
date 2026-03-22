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
    <Select
      value={selectedLanguage}
      onValueChange={(value) => { if (value) setSelectedLanguage(value); }}
    >
      <SelectTrigger className="w-full" aria-label="Select language">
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
  );
}
