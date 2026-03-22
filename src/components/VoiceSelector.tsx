import { useAppStore } from "@/stores/appStore";
import { getLanguage } from "@/lib/languages";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select";
import { useMemo } from "react";

export function VoiceSelector() {
  const selectedLanguage = useAppStore((s) => s.selectedLanguage);
  const cachedVoicesList = useAppStore((s) => s.cachedVoicesList);
  const selectedVoices = useAppStore((s) => s.selectedVoices);
  const setSelectedVoiceForLanguage = useAppStore((s) => s.setSelectedVoiceForLanguage);
  const hasApiKey = useAppStore((s) => s.hasApiKey);

  // Derive available voices for current language
  const availableVoices = useMemo(() => {
    const langConfig = getLanguage(selectedLanguage);
    if (!langConfig) return [];
    
    // Filter voices that support this Google language code
    return cachedVoicesList.filter((voice) =>
      voice.languageCodes.includes(langConfig.googleLanguageCode)
    ).sort((a, b) => a.name.localeCompare(b.name));
  }, [selectedLanguage, cachedVoicesList]);

  // Determine current voice
  const langConfig = getLanguage(selectedLanguage);
  const defaultVoice = langConfig ? langConfig.defaultVoice : "";
  const currentVoice = selectedVoices[selectedLanguage] || defaultVoice;

  return (
    <Select
      value={currentVoice}
      onValueChange={(value) => {
        if (value) {
          setSelectedVoiceForLanguage(selectedLanguage, value);
        }
      }}
      disabled={!hasApiKey}
    >
      <SelectTrigger className="w-full min-w-0" aria-label="Select voice">
        <span className="flex flex-1 text-left truncate">
          {availableVoices.length === 0 && currentVoice === defaultVoice 
            ? "Default Voice" 
            : currentVoice.replace(/^[^-]+-[^-]+-/, '')} 
        </span>
      </SelectTrigger>
      <SelectContent>
        {availableVoices.length > 0 ? (
          availableVoices.map((voice) => (
            <SelectItem key={voice.name} value={voice.name}>
              {voice.name.replace(/^[^-]+-[^-]+-/, '')} ({voice.ssmlGender})
            </SelectItem>
          ))
        ) : (
          <SelectItem value={defaultVoice}>
            {defaultVoice.replace(/^[^-]+-[^-]+-/, '')} (Default)
          </SelectItem>
        )}
      </SelectContent>
    </Select>
  );
}
