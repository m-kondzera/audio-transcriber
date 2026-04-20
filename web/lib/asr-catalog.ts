export type AsrModelId =
  | "parakeet-1.1b-rnnt-multilingual"
  | "whisper-large-v3"
  | "scribe-turbo";

export type AsrModel = {
  id: AsrModelId;
  label: string;
  short: string;
  tagline: string;
  description: string;
  supportsWordTimestamps: boolean;
  supportsDiarization: boolean;
  supportsTranslate: boolean;
  languages: string[];
  speed: 1 | 2 | 3 | 4 | 5;
  quality: 1 | 2 | 3 | 4 | 5;
  badge: "Recommended" | "New" | null;
  available: boolean;
  default?: boolean;
};

// Keep this in sync with api/asr/<backend>.py capability flags.
// When adding a Parakeet-English-only backend in a later phase, register
// it here too. For v1 we ship multilingual-Parakeet + Whisper.
export const ASR_MODELS: AsrModel[] = [
  {
    id: "parakeet-1.1b-rnnt-multilingual",
    label: "Parakeet multilingual",
    short: "Parakeet",
    tagline: "Fast • 25 languages",
    description: "NVIDIA's speedy multilingual model. Best balance of speed & accuracy.",
    supportsWordTimestamps: true,
    supportsDiarization: true,
    supportsTranslate: false,
    speed: 5,
    quality: 4,
    badge: "Recommended",
    available: true,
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
    label: "Whisper Large v3",
    short: "Whisper",
    tagline: "Accurate • 99 languages",
    description: "OpenAI's flagship. Best accuracy, native translation to English.",
    supportsWordTimestamps: false,
    supportsDiarization: false,
    supportsTranslate: true,
    speed: 3,
    quality: 5,
    badge: null,
    available: true,
    languages: [
      "multi", "en", "es", "fr", "de", "it", "pt", "pl", "nl", "ru",
      "uk", "ja", "ko", "zh", "ar", "hi",
    ],
  },
  {
    id: "scribe-turbo",
    label: "Scribe Turbo",
    short: "Turbo",
    tagline: "Ultra-fast • English",
    description: "English-only, fastest option for meetings and notes. Coming soon.",
    supportsWordTimestamps: true,
    supportsDiarization: false,
    supportsTranslate: false,
    speed: 5,
    quality: 3,
    badge: "New",
    available: false,
    languages: ["en"],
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
