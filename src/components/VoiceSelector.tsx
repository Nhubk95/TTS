import { useAppStore } from "@/stores/appStore";
import { getLanguage } from "@/lib/languages";
import { getOfflineVoices, formatOfflineVoiceName } from "@/lib/offlineVoices";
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
import { useMemo, useEffect } from "react";

export function VoiceSelector() {
  const selectedLanguage = useAppStore((s) => s.selectedLanguage);
  const cachedVoicesList = useAppStore((s) => s.cachedVoicesList);
  const selectedVoices = useAppStore((s) => s.selectedVoices);
  const setSelectedVoiceForLanguage = useAppStore((s) => s.setSelectedVoiceForLanguage);
  const hasApiKey = useAppStore((s) => s.hasApiKey);
  const engine = useAppStore((s) => s.engine);

  const isOffline = engine === "offline";
  const langConfig = getLanguage(selectedLanguage);
  const langCode = langConfig?.code ?? "";

  // Google voices: filter from cached list
  const googleVoices = useMemo(() => {
    if (!langConfig) return [];
    return cachedVoicesList
      .filter((voice) => voice.languageCodes.includes(langConfig.googleLanguageCode))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [selectedLanguage, cachedVoicesList, langConfig]);

  // Offline voices: from bundled JSON config
  const offlineVoices = useMemo(() => {
    return getOfflineVoices(langCode);
  }, [langCode]);

  const defaultVoice = langConfig ? langConfig.defaultVoice : "";

  // Auto-select first offline voice when switching to offline engine
  useEffect(() => {
    if (isOffline && offlineVoices.length > 0) {
      const currentSelection = selectedVoices[selectedLanguage];
      const isValidOfflineVoice = currentSelection != null && offlineVoices.some((v) => String(v.id) === currentSelection);
      if (!currentSelection || !isValidOfflineVoice) {
        setSelectedVoiceForLanguage(selectedLanguage, String(offlineVoices[0].id));
      }
    }
  }, [isOffline, offlineVoices, selectedLanguage, selectedVoices, setSelectedVoiceForLanguage]);

  // Auto-select first Google voice when switching to Google engine
  useEffect(() => {
    if (!isOffline && googleVoices.length > 0) {
      const currentSelection = selectedVoices[selectedLanguage];
      const isValidGoogleVoice = currentSelection != null && googleVoices.some((v) => v.name === currentSelection);
      if (!currentSelection || !isValidGoogleVoice) {
        setSelectedVoiceForLanguage(selectedLanguage, googleVoices[0].name);
      }
    }
  }, [isOffline, googleVoices, selectedLanguage, setSelectedVoiceForLanguage, selectedVoices]);

  if (isOffline) {
    // Offline voice selector
    let currentVoice = selectedVoices[selectedLanguage] || (offlineVoices.length > 0 ? String(offlineVoices[0].id) : "");
    if (currentVoice && !offlineVoices.some((v) => String(v.id) === currentVoice)) {
      currentVoice = offlineVoices.length > 0 ? String(offlineVoices[0].id) : "";
    }
    const isDisabled = offlineVoices.length <= 1;
    const hasNoVoices = offlineVoices.length === 0;

    const tooltipMessage = hasNoVoices
      ? "This language is not supported in offline mode. Switch to Google Cloud."
      : "Only one voice available for this language offline";

    const displayText = hasNoVoices
      ? "No offline voices"
      : offlineVoices.length === 1
        ? formatOfflineVoiceName(offlineVoices[0])
        : (() => {
            const selected = offlineVoices.find((v) => String(v.id) === currentVoice);
            return selected ? formatOfflineVoiceName(selected) : formatOfflineVoiceName(offlineVoices[0]);
          })();

    const selectElement = (
      <Select
        value={currentVoice}
        onValueChange={(value) => {
          if (value) {
            setSelectedVoiceForLanguage(selectedLanguage, value);
          }
        }}
        disabled={isDisabled}
      >
        <SelectTrigger
          className="w-full h-10 px-4 py-2 border border-input shadow-sm hover:border-border transition-colors outline-none flex items-center justify-between bg-background focus:ring-2 focus:ring-ring focus:border-transparent text-sm min-w-0"
          aria-label="Select voice"
          title={isDisabled ? tooltipMessage : undefined}
        >
          <span className="flex flex-1 text-left truncate">
            {displayText}
          </span>
        </SelectTrigger>
        <SelectContent className="max-h-80 border border-border shadow-md rounded-md p-1">
          {offlineVoices.length > 0 ? (
            offlineVoices.map((voice) => (
              <SelectItem key={voice.id} value={String(voice.id)} className="cursor-pointer text-sm">
                {formatOfflineVoiceName(voice)}
              </SelectItem>
            ))
          ) : (
            <div className="px-2 py-2 text-sm text-muted-foreground text-center">
              No offline voices available
            </div>
          )}
        </SelectContent>
      </Select>
    );

    return (
      <div className="flex flex-col gap-2 flex-1 min-w-0">
        <label className="text-sm font-medium text-foreground/80 flex justify-between items-center shrink-0">
          <span>Voice</span>
        </label>
        {isDisabled ? (
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger>
                {selectElement}
              </TooltipTrigger>
              <TooltipContent>
                <p>{tooltipMessage}</p>
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        ) : (
          selectElement
        )}
      </div>
    );
  }

  // Google voice selector (existing behavior)
  let currentVoice = selectedVoices[selectedLanguage] || defaultVoice;
  if (!googleVoices.some((v) => v.name === currentVoice)) {
    currentVoice = googleVoices.length > 0 ? googleVoices[0].name : defaultVoice;
  }
  const isDisabled = !hasApiKey || googleVoices.length === 0;

  return (
    <div className="flex flex-col gap-2 flex-1 min-w-0">
      <label className="text-sm font-medium text-foreground/80 flex justify-between items-center shrink-0">
        <span>Voice</span>
      </label>
      <Select
        value={currentVoice}
        onValueChange={(value) => {
          if (value) {
            setSelectedVoiceForLanguage(selectedLanguage, value);
          }
        }}
        disabled={isDisabled}
      >
        <SelectTrigger className="w-full h-10 px-4 py-2 border border-input shadow-sm hover:border-border transition-colors outline-none flex items-center justify-between bg-background focus:ring-2 focus:ring-ring focus:border-transparent text-sm min-w-0" aria-label="Select voice">
          <span className="flex flex-1 text-left truncate">
            {googleVoices.length === 0 && currentVoice === defaultVoice
              ? "Default Voice"
              : currentVoice.replace(/^[^-]+-[^-]+-/, '')}
          </span>
        </SelectTrigger>
        <SelectContent className="max-h-80 border border-border shadow-md rounded-md p-1">
          {googleVoices.length > 0 ? (
            googleVoices.map((voice) => (
              <SelectItem key={voice.name} value={voice.name} className="cursor-pointer text-sm">
                {voice.name.replace(/^[^-]+-[^-]+-/, '')} ({voice.ssmlGender})
              </SelectItem>
            ))
          ) : (
            <div className="px-2 py-2 text-sm text-muted-foreground text-center">
              API Key Required
            </div>
          )}
        </SelectContent>
      </Select>
    </div>
  );
}
