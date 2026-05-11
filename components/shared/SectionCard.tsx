"use client";

import type { ReactNode } from "react";

import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { CopyJsonButton } from "@/components/shared/CopyJsonButton";
import { cn } from "@/lib/utils";

interface SectionCardProps {
  title: string;
  /** Copy JSON ボタンに渡すパラメータ。指定されたら右上にボタンを表示する */
  copyPayload?: unknown;
  className?: string;
  children: ReactNode;
}

/**
 * パラメータグループ用のセクションカード。
 * CLAUDE.md ルールに従い、グループの右上に Copy JSON ボタンを設置できる。
 */
export function SectionCard({
  title,
  copyPayload,
  className,
  children,
}: SectionCardProps) {
  return (
    <Card className={cn("gap-3", className)}>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1">
        <CardTitle className="text-sm font-medium tracking-tight">
          {title}
        </CardTitle>
        {copyPayload !== undefined ? (
          <CopyJsonButton payload={copyPayload} />
        ) : null}
      </CardHeader>
      <CardContent className="flex flex-col gap-3">{children}</CardContent>
    </Card>
  );
}
