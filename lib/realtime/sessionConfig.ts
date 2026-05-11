import "server-only";

import { serverEnv } from "@/lib/utils/env";
import { createDefaultRegistry } from "@/lib/realtime/tools";
import { DEFAULT_VOICE, VOICE_OPTIONS, type VoiceName } from "@/lib/realtime/voices";
import {
  DEFAULT_REASONING_EFFORT,
  REASONING_EFFORTS,
  type ReasoningEffort,
} from "@/lib/realtime/reasoning";
import {
  REALTIME_DEFAULT_INSTRUCTIONS,
  TRANSLATE_DEFAULT_INSTRUCTIONS,
  TRANSCRIBE_DEFAULT_INSTRUCTIONS,
} from "@/lib/realtime/defaults";
import type {
  SessionParams,
  SessionTokenResponse,
  TurnDetectionType,
} from "@/lib/types/session";

/** turn_detection の許容値 */
const TURN_DETECTION_TYPES: readonly TurnDetectionType[] = [
  "server_vad",
  "semantic_vad",
  "none",
];

/**
 * OpenAI の `/v1/realtime/client_secrets` エンドポイントが返す JSON。
 * 仕様変更に追従しやすいよう、複数バリアントを許容して読み取る。
 */
interface ClientSecretsRaw {
  value?: string;
  expires_at?: number;
  client_secret?: { value: string; expires_at?: number };
  session?: { id?: string; model?: string };
}

/**
 * 内部用: OpenAI の Realtime client_secrets API へリクエストを投げ、
 * ek_... を抽出して整形した形で返す。
 */
async function callClientSecrets(
  payload: Record<string, unknown>,
  fallbackModel: string,
  /** 既定は通常の Realtime セッション。translate などは別エンドポイントを指定 */
  endpointPath: string = "/realtime/client_secrets",
): Promise<{ clientSecret: string; expiresAt: number; model: string }> {
  const env = serverEnv();
  const url = `${env.OPENAI_REALTIME_BASE_URL}${endpointPath}`;

  const r = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.OPENAI_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
    cache: "no-store",
  });

  if (!r.ok) {
    const text = await r.text();
    throw new Error(
      `OpenAI client_secrets API error ${r.status}: ${text.slice(0, 1000)}`,
    );
  }

  const json = (await r.json()) as ClientSecretsRaw;
  const clientSecret = json.value ?? json.client_secret?.value;
  const expiresAt =
    json.expires_at ??
    json.client_secret?.expires_at ??
    Math.floor(Date.now() / 1000) + 600;
  const model = json.session?.model ?? fallbackModel;

  if (!clientSecret) {
    throw new Error(
      `client_secret value not found in response: ${JSON.stringify(json).slice(0, 500)}`,
    );
  }

  return { clientSecret, expiresAt, model };
}

/**
 * 入力された任意の voice 値を検証して許可リストにあれば返し、
 * そうでなければ DEFAULT_VOICE にフォールバックする。
 */
function resolveVoice(input: unknown): VoiceName {
  if (typeof input !== "string") return DEFAULT_VOICE;
  return (VOICE_OPTIONS as readonly string[]).includes(input)
    ? (input as VoiceName)
    : DEFAULT_VOICE;
}

/**
 * 入力された turnDetection 値を検証して許可リストにあれば返す。
 */
function resolveTurnDetection(
  input: unknown,
  fallback: TurnDetectionType,
): TurnDetectionType {
  if (typeof input !== "string") return fallback;
  return (TURN_DETECTION_TYPES as readonly string[]).includes(input)
    ? (input as TurnDetectionType)
    : fallback;
}

/**
 * 入力された reasoningEffort 値を検証して許可リストにあれば返す。
 */
function resolveReasoningEffort(input: unknown): ReasoningEffort {
  if (typeof input !== "string") return DEFAULT_REASONING_EFFORT;
  return (REASONING_EFFORTS as readonly string[]).includes(input)
    ? (input as ReasoningEffort)
    : DEFAULT_REASONING_EFFORT;
}

/**
 * gpt-realtime-2 用の ephemeral token を発行する。
 * UI から渡された SessionParams を受け取り、token 発行可能なフィールドだけを
 * payload に乗せる(reasoning は接続後の session.update で適用されるため、
 * ここでは defaults として返すだけ)。
 */
export async function issueRealtimeToken(opts?: {
  voice?: unknown;
  instructions?: unknown;
  turnDetection?: unknown;
  enabledToolNames?: unknown;
  reasoningEffort?: unknown;
}): Promise<SessionTokenResponse> {
  const env = serverEnv();
  const registry = createDefaultRegistry();

  // 値の正規化
  const voice = resolveVoice(opts?.voice);
  const instructions =
    typeof opts?.instructions === "string" && opts.instructions.trim() !== ""
      ? opts.instructions
      : REALTIME_DEFAULT_INSTRUCTIONS;
  const turnDetection = resolveTurnDetection(opts?.turnDetection, "semantic_vad");
  const reasoningEffort = resolveReasoningEffort(opts?.reasoningEffort);

  // tools フィルタリング: クライアントから来た enabledToolNames に含まれる物だけ送る
  const allTools = registry.listFunctionTools().map((t) => t.name);
  const requestedNames = Array.isArray(opts?.enabledToolNames)
    ? (opts.enabledToolNames as unknown[]).filter(
        (n): n is string => typeof n === "string",
      )
    : null;
  const enabledToolNames = requestedNames
    ? allTools.filter((n) => requestedNames.includes(n))
    : allTools;
  const filteredToolsSchema = registry
    .toRawSchema()
    .filter((t) => enabledToolNames.includes(t.name));

  // turn_detection: "none" は OpenAI 側で `null` に渡すと VAD 無効になる
  const turnDetectionField =
    turnDetection === "none" ? null : { type: turnDetection };

  const payload: Record<string, unknown> = {
    session: {
      type: "realtime",
      model: env.OPENAI_REALTIME_MODEL,
      instructions,
      audio: {
        input: {
          turn_detection: turnDetectionField,
        },
        output: {
          voice,
        },
      },
      output_modalities: ["audio"],
      tools: filteredToolsSchema,
      tool_choice: "auto",
    },
    expires_after: { anchor: "created_at", seconds: 600 },
  };

  const { clientSecret, expiresAt, model } = await callClientSecrets(
    payload,
    env.OPENAI_REALTIME_MODEL,
  );

  const defaults: SessionParams = {
    voice,
    instructions,
    reasoningEffort,
    turnDetection,
    enabledToolNames,
  };

  return { clientSecret, model, expiresAt, defaults };
}

/**
 * gpt-realtime-translate 用の ephemeral token を発行する。
 * 専用エンドポイント `/v1/realtime/translations/client_secrets` を使い、
 * `session.audio.output.language` で ISO 639-1 コードの出力言語を指定する。
 * voice / instructions / tools は translate モデルでは未対応。
 */
export async function issueTranslateToken(opts: {
  /** ISO 639-1 言語コード(例: "en", "ja", "es") */
  outputLanguage: string;
}): Promise<SessionTokenResponse> {
  const env = serverEnv();

  const payload: Record<string, unknown> = {
    session: {
      model: env.OPENAI_TRANSLATE_MODEL,
      audio: {
        input: {
          transcription: { model: "gpt-realtime-whisper" },
          noise_reduction: { type: "near_field" },
        },
        output: { language: opts.outputLanguage },
      },
    },
  };

  const { clientSecret, expiresAt, model } = await callClientSecrets(
    payload,
    env.OPENAI_TRANSLATE_MODEL,
    "/realtime/translations/client_secrets",
  );

  const defaults: SessionParams = {
    voice: DEFAULT_VOICE,
    instructions: `${TRANSLATE_DEFAULT_INSTRUCTIONS}\n出力言語: ${opts.outputLanguage}`,
    reasoningEffort: DEFAULT_REASONING_EFFORT,
    turnDetection: "semantic_vad",
    enabledToolNames: [],
  };

  return { clientSecret, model, expiresAt, defaults };
}

/**
 * gpt-realtime-whisper 用の ephemeral token を発行する。
 * transcription 専用 session タイプとして発行する。
 */
export async function issueTranscribeToken(): Promise<SessionTokenResponse> {
  const env = serverEnv();

  // gpt-realtime-whisper は transcription model 側で発話区切りを判定するため、
  // session.audio.input.turn_detection は非対応(指定すると 400 になる)。
  const payload: Record<string, unknown> = {
    session: {
      type: "transcription",
      audio: {
        input: {
          transcription: { model: env.OPENAI_TRANSCRIBE_MODEL },
        },
      },
    },
    expires_after: { anchor: "created_at", seconds: 600 },
  };

  const { clientSecret, expiresAt, model } = await callClientSecrets(
    payload,
    env.OPENAI_TRANSCRIBE_MODEL,
  );

  const defaults: SessionParams = {
    voice: DEFAULT_VOICE,
    instructions: TRANSCRIBE_DEFAULT_INSTRUCTIONS,
    reasoningEffort: DEFAULT_REASONING_EFFORT,
    // transcription model 側が境界判定するため UI 上は "none" 扱い
    turnDetection: "none",
    enabledToolNames: [],
  };

  return { clientSecret, model, expiresAt, defaults };
}
