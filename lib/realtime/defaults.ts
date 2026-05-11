/**
 * Realtime / Translate / Transcribe で使う既定の instructions を一元管理する。
 * server / client 両方から import できる "isomorphic" モジュールとして扱う。
 */

/** Realtime モードの初期 instructions(検証用に preamble を出すよう仕込む) */
export const REALTIME_DEFAULT_INSTRUCTIONS = `あなたは検証用の音声アシスタントです。

- 必ず日本語で簡潔に応答してください。
- ツールが必要な場合は、まず短い preamble("ちょっと確認しますね"等)を 1 文だけ発話してから tool を呼び出してください。
- ツールが失敗した場合は素直に「うまく取得できませんでした」と返してください。
- 不明な点はユーザーに聞き返してください。`;

/** Translate モードの初期 instructions */
export const TRANSLATE_DEFAULT_INSTRUCTIONS = `あなたはライブ翻訳アシスタントです。
入力音声を、指定された出力言語に忠実に翻訳して読み上げてください。原文の補足や解説は不要で、訳文のみを返してください。`;

/** Transcribe モードでは instructions は通常不要 */
export const TRANSCRIBE_DEFAULT_INSTRUCTIONS = "";

/**
 * Translate 用の出力言語候補(ISO 639-1 言語コード)。
 * gpt-realtime-translate は audio.output.language にこれを渡す必要がある。
 * 公式アナウンスにある対応 13 言語(GA 時点)を中心に列挙。
 */
export const TRANSLATE_OUTPUT_LANGUAGES = [
  "en",
  "ja",
  "zh",
  "ko",
  "es",
  "fr",
  "de",
  "it",
  "pt",
  "ru",
  "ar",
  "hi",
  "vi",
] as const;

export type TranslateOutputLanguage =
  (typeof TRANSLATE_OUTPUT_LANGUAGES)[number];

/** 出力言語コードに対する UI 表示用ラベル */
export const TRANSLATE_LANGUAGE_LABELS: Record<TranslateOutputLanguage, string> =
  {
    en: "English",
    ja: "日本語",
    zh: "中文(简体)",
    ko: "한국어",
    es: "Español",
    fr: "Français",
    de: "Deutsch",
    it: "Italiano",
    pt: "Português (Brasil)",
    ru: "Русский",
    ar: "العربية",
    hi: "हिन्दी",
    vi: "Tiếng Việt",
  };
