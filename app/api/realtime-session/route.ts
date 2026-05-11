import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { issueRealtimeToken } from "@/lib/realtime/sessionConfig";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * gpt-realtime-2 用の ephemeral token を発行する Route Handler。
 * クライアント(WebRTC)はこのトークンで OpenAI に直接接続する。
 * リクエストボディで voice / instructions を上書きできる(任意)。
 */
export async function POST(req: NextRequest): Promise<Response> {
  try {
    // ボディは空でも OK。JSON でなければ無視して既定値で発行する。
    const body = (await req.json().catch(() => ({}))) as {
      voice?: unknown;
      instructions?: unknown;
      turnDetection?: unknown;
      enabledToolNames?: unknown;
      reasoningEffort?: unknown;
    };
    const data = await issueRealtimeToken({
      voice: body.voice,
      instructions: body.instructions,
      turnDetection: body.turnDetection,
      enabledToolNames: body.enabledToolNames,
      reasoningEffort: body.reasoningEffort,
    });
    return NextResponse.json(data, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
