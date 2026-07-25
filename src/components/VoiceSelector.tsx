import { useAppStore } from "@/stores/appStore";
import { getLanguage } from "@/lib/languages";
import { getVoicesFor, formatVoiceName } from "@/lib/offlineVoices";
import { isOfflineEngine } from "@/lib/engines";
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

interface VoiceSelectorProps {
  /**
   * UI-SPEC "Empty / disabled states": when Supertonic is active but its model is
   * not on disk, the control reads `—` and explains itself. Defaults to `true`
   * because the state is only transiently reachable — the engine selector does not
   * commit to Supertonic until install succeeds (D-01). Plan 02-12 passes the real
   * value.
   */
  modelInstalled?: boolean;
}

export function VoiceSelector({ modelInstalled = true }: VoiceSelectorProps) {
  const engine = useAppStore((s) => s.engine);
  const selectedLanguage = useAppStore((s) => s.selectedLanguage);
  const cachedVoicesList = useAppStore((s) => s.cachedVoicesList);
  const hasApiKey = useAppStore((s) => s.hasApiKey);
  const getVoiceFor = useAppStore((s) => s.getVoiceFor);
  const setSelectedVoiceForLanguage = useAppStore((s) => s.setSelectedVoiceForLanguage);
  // `getVoiceFor` reads through the store's `get()`, so its identity is stable and
  // subscribing to it alone would NOT re-render this component when the remembered
  // voice changes. These two subscriptions are what make the read reactive; the
  // read itself still goes through `getVoiceFor` so D-20's carry-over lives in one
  // place (the store) rather than being reimplemented here.
  const selectedVoices = useAppStore((s) => s.selectedVoices);
  const lastSupertonicVoice = useAppStore((s) => s.lastSupertonicVoice);

  const isOffline = isOfflineEngine(engine);
  const langConfig = getLanguage(selectedLanguage);
  const langCode = langConfig?.code ?? "";

  // Google voices: filter from cached list
  const googleVoices = useMemo(() => {
    if (!langConfig) return [];
    return cachedVoicesList
      .filter((voice) => voice.languageCodes.includes(langConfig.googleLanguageCode))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [selectedLanguage, cachedVoicesList, langConfig]);

  // Offline voices: Kokoro's per-language JSON or Supertonic's language-independent
  // ten (D-18). `getVoicesFor` returns [] for Google, so this is inert there.
  const offlineVoices = useMemo(() => {
    return getVoicesFor(engine, langCode);
  }, [engine, langCode]);

  const defaultVoice = langConfig ? langConfig.defaultVoice : "";

  // D-20 read path. `getVoiceFor` already falls back to `lastSupertonicVoice` for
  // Supertonic; `isValidOfflineVoice` then corrects a carried-over id that is not in
  // the current list, and the component supplies the first-in-list fallback.
  const rememberedOfflineVoice = isOffline
    ? getVoiceFor(engine, selectedLanguage)
    : undefined;
  const isValidOfflineVoice =
    rememberedOfflineVoice != null &&
    offlineVoices.some((v) => String(v.id) === rememberedOfflineVoice);

  // Auto-select a valid voice when the active engine's list does not contain the
  // remembered id. This is what makes plan 02-01's migration safe: the v1 flat map
  // was copied into both buckets, so it can hold an id that is invalid for whichever
  // engine ends up active.
  useEffect(() => {
    if (isOffline && offlineVoices.length > 0 && !isValidOfflineVoice) {
      setSelectedVoiceForLanguage(selectedLanguage, String(offlineVoices[0].id));
    }
  }, [
    isOffline,
    offlineVoices,
    isValidOfflineVoice,
    selectedLanguage,
    setSelectedVoiceForLanguage,
  ]);

  // Auto-select first Google voice when switching to Google engine
  useEffect(() => {
    if (!isOffline && googleVoices.length > 0) {
      const currentSelection = getVoiceFor("google", selectedLanguage);
      const isValidGoogleVoice =
        currentSelection != null && googleVoices.some((v) => v.name === currentSelection);
      if (!currentSelection || !isValidGoogleVoice) {
        setSelectedVoiceForLanguage(selectedLanguage, googleVoices[0].name);
      }
    }
  }, [
    isOffline,
    googleVoices,
    selectedLanguage,
    getVoiceFor,
    setSelectedVoiceForLanguage,
    selectedVoices,
    lastSupertonicVoice,
  ]);

  if (isOffline) {
    // Offline voice selector (Kokoro + Supertonic)
    const currentVoice = isValidOfflineVoice
      ? rememberedOfflineVoice!
      : offlineVoices.length > 0
        ? String(offlineVoices[0].id)
        : "";

    const modelMissing = engine === "supertonic" && modelInstalled === false;
    const hasNoVoices = offlineVoices.length === 0;
    const isDisabled = modelMissing || offlineVoices.length <= 1;

    const tooltipMessage = modelMissing
      ? "Download Supertonic 3 to choose a voice."
      : hasNoVoices
        ? "This language is not supported in offline mode. Switch to Google Cloud."
        : "Only one voice available for this language offline";

    const displayText = modelMissing
      ? "—"
      : hasNoVoices
        ? "No offline voices"
        : (() => {
            const selected = offlineVoices.find((v) => String(v.id) === currentVoice);
            return formatVoiceName(engine, selected ?? offlineVoices[0]);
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
                {formatVoiceName(engine, voice)}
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
  let currentVoice = getVoiceFor("google", selectedLanguage) ?? defaultVoice;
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
