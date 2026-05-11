"use client";

import { useState } from "react";
import { Copy, Check } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface CopyJsonButtonProps {
  /** クリップボードに JSON 化して書き込む対象オブジェクト */
  payload: unknown;
  /** ボタンのラベル(任意) */
  label?: string;
  /** 追加クラス */
  className?: string;
}

/**
 * Debug GUI のグループごとに必須の「Copy JSON」ボタン。
 * クリックでパラメータ JSON をクリップボードにコピーする。
 */
export function CopyJsonButton({
  payload,
  label = "Copy JSON",
  className,
}: CopyJsonButtonProps) {
  const [copied, setCopied] = useState(false);

  // クリック時にクリップボードへコピーし、2 秒間チェックマーク表示
  const handleClick = async (): Promise<void> => {
    try {
      const text = JSON.stringify(payload, null, 2);
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // navigator.clipboard が使えない環境ではフォールバック警告のみ
      window.alert("クリップボードへのコピーに失敗しました");
    }
  };

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={handleClick}
      className={cn("gap-1.5", className)}
    >
      {copied ? (
        <Check className="size-3.5" />
      ) : (
        <Copy className="size-3.5" />
      )}
      <span className="text-xs">{copied ? "Copied" : label}</span>
    </Button>
  );
}
