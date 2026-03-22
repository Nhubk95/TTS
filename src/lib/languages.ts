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
  {
    code: "zh",
    displayName: "Chinese (Mandarin)",
    nativeName: "\u4E2D\u6587",
    googleLanguageCode: "cmn-CN",
    defaultVoice: "cmn-CN-Neural2-A",
  },
  {
    code: "ko",
    displayName: "Korean",
    nativeName: "\uD55C\uAD6D\uC5B4",
    googleLanguageCode: "ko-KR",
    defaultVoice: "ko-KR-Neural2-A",
  },
  {
    code: "fr",
    displayName: "French",
    nativeName: "Fran\u00E7ais",
    googleLanguageCode: "fr-FR",
    defaultVoice: "fr-FR-Neural2-A",
  },
  {
    code: "de",
    displayName: "German",
    nativeName: "Deutsch",
    googleLanguageCode: "de-DE",
    defaultVoice: "de-DE-Neural2-A",
  },
  {
    code: "es",
    displayName: "Spanish",
    nativeName: "Espa\u00F1ol",
    googleLanguageCode: "es-ES",
    defaultVoice: "es-ES-Neural2-A",
  },
  {
    code: "vi",
    displayName: "Vietnamese",
    nativeName: "Ti\u1EBFng Vi\u1EC7t",
    googleLanguageCode: "vi-VN",
    defaultVoice: "vi-VN-Neural2-A",
  },
  {
    code: "th",
    displayName: "Thai",
    nativeName: "\u0E44\u0E17\u0E22",
    googleLanguageCode: "th-TH",
    defaultVoice: "th-TH-Neural2-C",
  },
];

export function getLanguage(code: string): LanguageConfig | undefined {
  return LANGUAGES.find((l) => l.code === code);
}
