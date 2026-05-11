import { NextResponse } from "next/server";
import { issueTranscribeToken } from "@/lib/realtime/sessionConfig";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * gpt-realtime-whisper 用の ephemeral token を発行する Route Handler。
 * transcription 専用 session タイプとして発行する。
 */
export async function POST(): Promise<Response> {
  try {
    const data = await issueTranscribeToken();
    return NextResponse.json(data, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
