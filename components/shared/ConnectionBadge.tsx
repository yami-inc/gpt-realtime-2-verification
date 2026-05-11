"use client";

import { Badge } from "@/components/ui/badge";
import type { ConnectionStatus } from "@/lib/types/session";
import { cn } from "@/lib/utils";

interface ConnectionBadgeProps {
  status: ConnectionStatus;
  className?: string;
}

/** 接続ステータスを色付きの badge で表示 */
export function ConnectionBadge({
  status,
  className,
}: ConnectionBadgeProps) {
  const map: Record<ConnectionStatus, { label: string; cls: string }> = {
    idle: { label: "idle", cls: "bg-zinc-200 text-zinc-700" },
    connecting: {
      label: "connecting...",
      cls: "bg-amber-100 text-amber-800",
    },
    live: {
      label: "● live",
      cls: "bg-emerald-100 text-emerald-700",
    },
    error: { label: "error", cls: "bg-rose-100 text-rose-700" },
  };
  const m = map[status];
  return (
    <Badge
      variant="secondary"
      className={cn("font-mono text-[11px]", m.cls, className)}
    >
      {m.label}
    </Badge>
  );
}
