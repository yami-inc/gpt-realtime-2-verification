"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { CopyJsonButton } from "@/components/shared/CopyJsonButton";
import type { TranscriptEntry } from "@/lib/types/transcript";
import type { ToolCallRecord } from "@/lib/types/tool";
import type { RealtimeEventEnvelope } from "@/lib/realtime/eventTypes";
import { cn } from "@/lib/utils";

/* -------- TranscriptPanel -------- */

interface TranscriptPanelProps {
  entries: TranscriptEntry[];
  /** Translate モードで原文/訳文を 2 列に表示するモード */
  twoColumn?: boolean;
  /** Whisper モードで暫定/確定を区別するモード */
  whisperMode?: boolean;
}

/** トランスクリプト表示 */
export function TranscriptPanel({
  entries,
  twoColumn,
  whisperMode,
}: TranscriptPanelProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);

  // 新規エントリ到着で末尾までスクロール
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [entries.length]);

  if (twoColumn) {
    // 原文/訳文は別エントリで届く(item_id が違う)ため、role ごとに到着順で並べ
    // 同じ index 同士をペアにして 1 行に並べる(典型ケースは 1 発話 = 1 訳)。
    const userEntries = entries
      .filter((e) => e.role === "user")
      .sort((a, b) => a.createdAt - b.createdAt);
    const assistantEntries = entries
      .filter((e) => e.role === "assistant")
      .sort((a, b) => a.createdAt - b.createdAt);
    const rowCount = Math.max(userEntries.length, assistantEntries.length);

    return (
      <ScrollArea className="h-full rounded-md border bg-card">
        <div ref={scrollRef} className="grid grid-cols-2 gap-2 p-3">
          <div className="text-[11px] font-medium text-muted-foreground">
            原文(input)
          </div>
          <div className="text-[11px] font-medium text-muted-foreground">
            訳文(output)
          </div>
          {Array.from({ length: rowCount }, (_, i) => (
            <TranscriptPairRow
              key={i}
              user={userEntries[i]}
              assistant={assistantEntries[i]}
            />
          ))}
          {entries.length === 0 && (
            <div className="col-span-2 py-12 text-center text-xs text-muted-foreground">
              ここに入力音声と訳文が並びます
            </div>
          )}
        </div>
      </ScrollArea>
    );
  }

  return (
    <ScrollArea className="h-full rounded-md border bg-card">
      <div ref={scrollRef} className="flex flex-col gap-3 p-3">
        {entries.length === 0 && (
          <div className="py-12 text-center text-xs text-muted-foreground">
            {whisperMode
              ? "話してみてください。確定済みは黒、暫定は灰色斜体で表示されます。"
              : "Start を押してマイクで話しかけてください"}
          </div>
        )}
        {entries.map((e) => (
          <TranscriptBubble
            key={e.id}
            entry={e}
            whisperMode={whisperMode}
          />
        ))}
      </div>
    </ScrollArea>
  );
}

/** 通常モードの吹き出し表示 */
function TranscriptBubble({
  entry,
  whisperMode,
}: {
  entry: TranscriptEntry;
  whisperMode?: boolean;
}) {
  const isUser = entry.role === "user";
  const isStreaming = entry.status === "streaming";
  const isInterrupted = entry.status === "interrupted";

  return (
    <div
      className={cn(
        "flex flex-col gap-1",
        isUser ? "items-end" : "items-start",
        whisperMode ? "items-start" : "",
      )}
    >
      <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground font-mono">
        <span>{whisperMode ? "stt" : entry.role}</span>
        {entry.isPreamble && (
          <Badge variant="outline" className="h-4 px-1 text-[9px]">
            preamble
          </Badge>
        )}
        {isInterrupted && (
          <Badge
            variant="outline"
            className="h-4 px-1 text-[9px] text-rose-700 border-rose-200"
          >
            interrupted
          </Badge>
        )}
      </div>
      <div
        className={cn(
          "max-w-[85%] rounded-lg px-3 py-1.5 text-sm leading-relaxed whitespace-pre-wrap",
          isUser
            ? "bg-primary text-primary-foreground"
            : "bg-muted text-foreground",
          whisperMode && isStreaming && "italic text-muted-foreground",
          whisperMode && !isStreaming && "italic-none text-foreground",
        )}
      >
        {entry.text || (isStreaming ? "..." : "")}
      </div>
    </div>
  );
}

/**
 * 2 列モードで原文(user)と訳文(assistant)を 1 行に並べる。
 * 片方が未到着の段階では空セルを描画して列の対応を保つ。
 */
function TranscriptPairRow({
  user,
  assistant,
}: {
  user?: TranscriptEntry;
  assistant?: TranscriptEntry;
}) {
  return (
    <>
      <div className="rounded bg-muted px-2 py-1 text-xs whitespace-pre-wrap min-h-[1.75rem]">
        {user?.text ?? ""}
      </div>
      <div className="rounded bg-primary/10 px-2 py-1 text-xs whitespace-pre-wrap min-h-[1.75rem]">
        {assistant?.text ?? ""}
      </div>
    </>
  );
}

/* -------- ToolCallHistoryPanel -------- */

interface ToolCallHistoryPanelProps {
  records: ToolCallRecord[];
}

/** tool 呼び出し履歴の表示 */
export function ToolCallHistoryPanel({
  records,
}: ToolCallHistoryPanelProps) {
  return (
    <ScrollArea className="h-full rounded-md border bg-card">
      <div className="flex flex-col gap-2 p-3">
        {records.length === 0 ? (
          <div className="py-12 text-center text-xs text-muted-foreground">
            tool call はまだありません
          </div>
        ) : (
          records.map((r) => {
            const elapsed =
              r.finishedAt && r.startedAt ? r.finishedAt - r.startedAt : null;
            return (
              <div
                key={r.callId}
                className="flex flex-col gap-1 rounded-md border p-2"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono font-medium">{r.toolName}</span>
                  <span className="font-mono text-[10px] text-muted-foreground">
                    {elapsed !== null
                      ? `${elapsed} ms`
                      : "running..."}
                  </span>
                </div>
                <pre className="rounded bg-muted px-2 py-1 text-[11px] overflow-x-auto whitespace-pre-wrap">
                  {JSON.stringify(r.args, null, 2)}
                </pre>
                {r.result !== undefined && (
                  <pre className="rounded bg-emerald-50 px-2 py-1 text-[11px] overflow-x-auto whitespace-pre-wrap text-emerald-900">
                    {typeof r.result === "string"
                      ? r.result
                      : JSON.stringify(r.result, null, 2)}
                  </pre>
                )}
                {r.error && (
                  <pre className="rounded bg-rose-50 px-2 py-1 text-[11px] text-rose-900">
                    {r.error}
                  </pre>
                )}
              </div>
            );
          })
        )}
      </div>
    </ScrollArea>
  );
}

/* -------- EventLogPanel -------- */

interface EventLogPanelProps {
  events: RealtimeEventEnvelope[];
  paused: boolean;
  onTogglePause: () => void;
  onClear: () => void;
}

/** server event の生 JSON ログ。フィルタ付き。 */
export function EventLogPanel({
  events,
  paused,
  onTogglePause,
  onClear,
}: EventLogPanelProps) {
  const [filter, setFilter] = useState("");
  const filtered = useMemo(() => {
    if (!filter) return events;
    const f = filter.toLowerCase();
    return events.filter((e) => e.type.toLowerCase().includes(f));
  }, [events, filter]);

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="flex shrink-0 items-center gap-2">
        <input
          type="text"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="filter by event type..."
          className="flex-1 rounded-md border bg-background px-2 py-1 text-xs"
        />
        <Button
          type="button"
          size="sm"
          variant={paused ? "default" : "outline"}
          onClick={onTogglePause}
        >
          {paused ? "Resume" : "Pause"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={onClear}
        >
          Clear
        </Button>
        <CopyJsonButton payload={events} label="Copy events" />
      </div>
      <ScrollArea className="min-h-0 flex-1 rounded-md border bg-card">
        <div className="flex flex-col gap-1 p-2 font-mono text-[11px]">
          {filtered.length === 0 ? (
            <div className="py-12 text-center text-muted-foreground">
              no events
            </div>
          ) : (
            filtered.map((e, i) => (
              <details
                key={(e.event_id as string | undefined) ?? i}
                className="rounded border px-2 py-1"
              >
                <summary className="cursor-pointer">
                  <span className="text-zinc-500">[{i}]</span>{" "}
                  <span className="font-medium">{e.type}</span>
                </summary>
                <pre className="mt-1 overflow-x-auto whitespace-pre-wrap text-[10px] text-muted-foreground">
                  {JSON.stringify(e, null, 2)}
                </pre>
              </details>
            ))
          )}
        </div>
      </ScrollArea>
    </div>
  );
}
