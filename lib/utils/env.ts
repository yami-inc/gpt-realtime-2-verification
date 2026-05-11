import { z } from "zod";

/**
 * サーバ専用の環境変数スキーマ。
 * クライアントへ漏らしてはいけない値はここに集約し、必ず server-only ファイルから利用する。
 */
const ServerEnvSchema = z.object({
  OPENAI_API_KEY: z.string().min(1, "OPENAI_API_KEY が未設定です"),
  OPENAI_REALTIME_MODEL: z.string().default("gpt-realtime-2"),
  OPENAI_TRANSLATE_MODEL: z.string().default("gpt-realtime-translate"),
  OPENAI_TRANSCRIBE_MODEL: z.string().default("gpt-realtime-whisper"),
  OPENAI_REALTIME_BASE_URL: z
    .string()
    .url()
    .default("https://api.openai.com/v1"),
});

/** サーバ環境変数の検証済み型 */
export type ServerEnv = z.infer<typeof ServerEnvSchema>;

let cached: ServerEnv | null = null;

/**
 * サーバ側の環境変数を検証して返す。
 * 不正な値があれば即座に例外を投げ、起動時に気付けるようにする。
 */
export function serverEnv(): ServerEnv {
  if (cached) return cached;
  const parsed = ServerEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `- ${i.path.join(".")}: ${i.message}`)
      .join("\n");
    throw new Error(`環境変数の検証に失敗しました:\n${issues}`);
  }
  cached = parsed.data;
  return cached;
}
