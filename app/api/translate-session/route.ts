import { NextResponse } from "next/server";
import { z } from "zod";
import { issueTranslateToken } from "@/lib/realtime/sessionConfig";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Translate Route が受け付けるリクエストボディ(ISO 639-1 言語コード) */
const BodySchema = z.object({
  outputLanguage: z
    .string()
    .min(2)
    .max(8)
    .default("en"),
});

/**
 * gpt-realtime-translate 用の ephemeral token を発行する Route Handler。
 * 出力言語(ISO コード)をリクエストボディから受け取り
 * `session.audio.output.language` に渡す。
 */
export async function POST(req: Request): Promise<Response> {
  try {
    const raw = await req.json().catch(() => ({}));
    const parsed = BodySchema.safeParse(raw);
    const outputLanguage = parsed.success ? parsed.data.outputLanguage : "en";

    const data = await issueTranslateToken({ outputLanguage });
    return NextResponse.json(data, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
