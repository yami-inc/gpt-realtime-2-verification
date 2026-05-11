"use client";

import { useEffect, useState } from "react";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import { RealtimeTab } from "@/components/tabs/RealtimeTab";
import { TranslateTab } from "@/components/tabs/TranslateTab";
import { WhisperTab } from "@/components/tabs/WhisperTab";
import { MicPermissionDialog } from "@/components/shared/MicPermissionDialog";

/** 選択中のタブを保持する sessionStorage キー。 */
const ACTIVE_TAB_STORAGE_KEY = "gpt-realtime-verification:active-tab";

/** タブの識別子として許容する値。 */
const TAB_VALUES = ["realtime", "translate", "whisper"] as const;
type TabValue = (typeof TAB_VALUES)[number];

/**
 * 任意の値が TabValue として有効かを判定する型ガード。
 * @param value - sessionStorage から読み出した未検証の文字列
 * @returns TabValue として扱える場合は true
 */
function isTabValue(value: unknown): value is TabValue {
  return (
    typeof value === "string" && (TAB_VALUES as readonly string[]).includes(value)
  );
}

/**
 * 検証ツールのトップページ。
 * gpt-realtime-2 / gpt-realtime-translate / gpt-realtime-whisper の 3 つを
 * タブで切り替えられるシンプルな構成。
 * 選択中のタブは sessionStorage に保持し、リロード時に復元する。
 */
export default function Home() {
  // SSR とのハイドレーション不一致を避けるため、初期値はデフォルトに固定し
  // マウント後の useEffect 内で sessionStorage から復元する。
  const [activeTab, setActiveTab] = useState<TabValue>("realtime");

  // 初回マウント時に sessionStorage から前回の選択タブを復元する。
  useEffect(() => {
    try {
      const stored = window.sessionStorage.getItem(ACTIVE_TAB_STORAGE_KEY);
      if (isTabValue(stored)) {
        setActiveTab(stored);
      }
    } catch {
      // プライベートブラウジング等で sessionStorage が使えない場合は無視する。
    }
  }, []);

  /**
   * タブ切り替え時のハンドラ。状態更新と sessionStorage への保存を行う。
   * @param value - base-ui の Tabs から渡される新しいタブ値
   */
  const handleTabChange = (value: unknown) => {
    if (!isTabValue(value)) return;
    setActiveTab(value);
    try {
      window.sessionStorage.setItem(ACTIVE_TAB_STORAGE_KEY, value);
    } catch {
      // 保存に失敗してもアプリ動作は継続させる。
    }
  };

  return (
    <main className="container mx-auto flex h-screen flex-col gap-4 overflow-hidden p-6">
      <MicPermissionDialog />
      <header className="flex shrink-0 flex-col gap-1">
        <h1 className="text-xl font-semibold tracking-tight">
          gpt-realtime2検証
        </h1>
        <p className="text-xs text-muted-foreground">
          OpenAI 2026/05 発表の Realtime 音声モデル群を手元で検証するツール。
          各タブの「Copy JSON」でその時点のセッション設定を控えられます。
        </p>
      </header>

      <Tabs
        value={activeTab}
        onValueChange={handleTabChange}
        className="flex min-h-0 flex-1 flex-col gap-3"
      >
        <TabsList className="w-fit shrink-0">
          <TabsTrigger value="realtime">gpt-realtime-2</TabsTrigger>
          <TabsTrigger value="translate">translate</TabsTrigger>
          <TabsTrigger value="whisper">whisper</TabsTrigger>
        </TabsList>
        <TabsContent value="realtime" className="mt-0 min-h-0 flex-1">
          <RealtimeTab />
        </TabsContent>
        <TabsContent value="translate" className="mt-0 min-h-0 flex-1">
          <TranslateTab />
        </TabsContent>
        <TabsContent value="whisper" className="mt-0 min-h-0 flex-1">
          <WhisperTab />
        </TabsContent>
      </Tabs>
    </main>
  );
}
