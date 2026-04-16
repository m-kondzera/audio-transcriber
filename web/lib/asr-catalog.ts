export type AsrModelId =
  | "parakeet-1.1b-rnnt-multilingual"
  | "parakeet-1.1b-ctc-en-us"
  | "whisper-large-v3";

export type AsrModel = {
  id: AsrModelId;
  label: string;
  description: string;
  supportsWordTimestamps: boolean;
  supportsDiarization: boolean;
  supportsTranslate: boolean;
  languages: string[]; // "multi" means auto-detect
  default?: boolean;
};

// Keep this in sync with api/asr/<backend>.py capability flags.
// When adding a Parakeet-English-only backend in a later phase, register
// it here too. For v1 we ship multilingual-Parakeet + Whisper.
export const ASR_MODELS: AsrModel[] = [
  {
    id: "parakeet-1.1b-rnnt-multilingual",
    label: "Parakeet multilingual",
    description: "25 languages, word timestamps, diarization",
    supportsWordTimestamps: true,
    supportsDiarization: true, // flip to false if Task A11 finds Parakeet ignores diarization config
    supportsTranslate: false,
    // Mirror api/asr/parakeet.py PARAKEET_LANGUAGES exactly.
    languages: [
      "multi",
      "en-US", "es-ES", "fr-FR", "de-DE", "it-IT", "pt-BR", "pt-PT",
      "nl-NL", "pl-PL", "ru-RU", "uk-UA", "cs-CZ", "sk-SK", "sv-SE",
      "da-DK", "nb-NO", "fi-FI", "el-GR", "hu-HU", "ro-RO", "bg-BG",
      "hr-HR", "et-EE", "lv-LV", "lt-LT", "mt-MT",
    ],
    default: true,
  },
  {
    id: "whisper-large-v3",
    label: "Whisper multilingual",
    description: "Legacy / translate-to-English",
    supportsWordTimestamps: false,
    supportsDiarization: false,
    supportsTranslate: true,
    languages: [
      "multi", "en", "es", "fr", "de", "it", "pt", "pl", "nl", "ru",
      "uk", "ja", "ko", "zh", "ar", "hi",
    ],
  },
];

export const LANGUAGE_LABELS: Record<string, string> = {
  multi: "Auto-detect",
  // short codes (Whisper)
  en: "English", es: "Spanish", fr: "French", de: "German", it: "Italian",
  pt: "Portuguese", pl: "Polish", nl: "Dutch", ru: "Russian", uk: "Ukrainian",
  ja: "Japanese", ko: "Korean", zh: "Chinese", ar: "Arabic", hi: "Hindi",
  // locale codes (Parakeet)
  "en-US": "English", "es-ES": "Spanish", "fr-FR": "French",
  "de-DE": "German", "it-IT": "Italian", "pt-BR": "Portuguese (BR)",
  "pt-PT": "Portuguese (PT)", "nl-NL": "Dutch", "pl-PL": "Polish",
  "ru-RU": "Russian", "uk-UA": "Ukrainian", "cs-CZ": "Czech",
  "sk-SK": "Slovak", "sv-SE": "Swedish", "da-DK": "Danish",
  "nb-NO": "Norwegian", "fi-FI": "Finnish", "el-GR": "Greek",
  "hu-HU": "Hungarian", "ro-RO": "Romanian", "bg-BG": "Bulgarian",
  "hr-HR": "Croatian", "et-EE": "Estonian", "lv-LV": "Latvian",
  "lt-LT": "Lithuanian", "mt-MT": "Maltese",
};

export function getModel(id: string): AsrModel {
  return ASR_MODELS.find((m) => m.id === id) ?? ASR_MODELS.find((m) => m.default)!;
}

export const DEFAULT_MODEL_ID: AsrModelId = (ASR_MODELS.find((m) => m.default)?.id ?? "parakeet-1.1b-rnnt-multilingual") as AsrModelId;
