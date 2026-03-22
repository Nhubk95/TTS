import { useAppStore } from "@/stores/appStore";
import { LANGUAGES } from "@/lib/languages";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export function LanguageSelector() {
  const selectedLanguage = useAppStore((s) => s.selectedLanguage);
  const setSelectedLanguage = useAppStore((s) => s.setSelectedLanguage);

  return (
    <Select
      value={selectedLanguage}
      onValueChange={(value) => { if (value) setSelectedLanguage(value); }}
    >
      <SelectTrigger className="w-full" aria-label="Select language">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {LANGUAGES.map((lang) => (
          <SelectItem key={lang.code} value={lang.code}>
            {lang.nativeName === lang.displayName
              ? lang.displayName
              : `${lang.nativeName} (${lang.displayName})`}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
