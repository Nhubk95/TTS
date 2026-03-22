export interface LanguageConfig {
  code: string;
  displayName: string;
  nativeName: string;
  googleLanguageCode: string;
  defaultVoice: string;
}

export const LANGUAGES: LanguageConfig[] = [
  {
    code: "en",
    displayName: "English",
    nativeName: "English",
    googleLanguageCode: "en-US",
    defaultVoice: "en-US-Neural2-A",
  },
  {
    code: "ja",
    displayName: "Japanese",
    nativeName: "\u65E5\u672C\u8A9E",
    googleLanguageCode: "ja-JP",
    defaultVoice: "ja-JP-Neural2-B",
  },
];

export function getLanguage(code: string): LanguageConfig | undefined {
  return LANGUAGES.find((l) => l.code === code);
}
