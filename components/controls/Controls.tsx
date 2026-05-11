"use client";

import { Mic, MicOff } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  REASONING_EFFORTS,
  REASONING_LABELS,
  type ReasoningEffort,
} from "@/lib/realtime/reasoning";
import { VOICE_OPTIONS, type VoiceName } from "@/lib/realtime/voices";
import {
  TRANSLATE_LANGUAGE_LABELS,
  TRANSLATE_OUTPUT_LANGUAGES,
} from "@/lib/realtime/defaults";
import type { TurnDetectionType } from "@/lib/types/session";
import { ALL_FUNCTION_TOOL_NAMES } from "@/lib/realtime/tools";

/* -------- Mic toggle -------- */

interface MicToggleProps {
  muted: boolean;
  disabled?: boolean;
  onToggle: (next: boolean) => void;
}

/** マイクのミュートトグル。disabled 時は接続前の状態。 */
export function MicToggle({ muted, disabled, onToggle }: MicToggleProps) {
  return (
    <Button
      type="button"
      variant={muted ? "outline" : "default"}
      size="sm"
      disabled={disabled}
      onClick={() => onToggle(!muted)}
      className="gap-2"
    >
      {muted ? (
        <MicOff className="size-4" />
      ) : (
        <Mic className="size-4" />
      )}
      {muted ? "Mic OFF" : "Mic ON"}
    </Button>
  );
}

/* -------- Mic picker(デバイス選択) -------- */

interface MicPickerProps {
  devices: ReadonlyArray<{
    deviceId: string;
    label: string;
    isAnonymous: boolean;
  }>;
  /** 空文字 = システム既定 */
  value: string;
  onChange: (deviceId: string) => void;
  /** 接続中は変更不可 */
  disabled?: boolean;
  /** マイクラベルが取れていない場合に許可ボタンを表示する */
  hasLabels: boolean;
  onRequestPermission: () => void;
}

/**
 * 入力マイクの選択 UI。
 * `enumerateDevices` が常に返す `deviceId === "default"` のエントリ
 * (例: "既定 - Wireless microphone")がシステム既定に相当するため、
 * 独自の sentinel は持たず devices の配列だけで完結させる。
 * label が取得できていない場合は許可ボタンを出して getUserMedia を促す。
 */
export function MicPicker({
  devices,
  value,
  onChange,
  disabled,
  hasLabels,
  onRequestPermission,
}: MicPickerProps) {
  // 初回 render(value === "")でも常に文字列を渡し、controlled 状態を維持する。
  // sentinel "__none__" は disabled な placeholder として SelectContent に置く。
  const PLACEHOLDER = "__none__";
  const selectValue = value === "" ? PLACEHOLDER : value;
  const isEmpty = devices.length === 0;
  const needsPermission = isEmpty || !hasLabels;

  return (
    <div className="flex flex-col gap-1.5">
      <Label className="text-xs text-muted-foreground">
        マイクデバイス
      </Label>
      <Select
        value={selectValue}
        onValueChange={(v) => {
          if (typeof v === "string" && v !== PLACEHOLDER) onChange(v);
        }}
        disabled={disabled || isEmpty}
      >
        <SelectTrigger className="w-full">
          {/* selected item の label を明示的に表示する(raw value が漏れるのを防ぐ) */}
          <span className="truncate">
            {value
              ? (devices.find((d) => d.deviceId === value)?.label ??
                "(不明なデバイス)")
              : isEmpty
                ? "(許可してください)"
                : "マイクを選択してください"}
          </span>
        </SelectTrigger>
        <SelectContent>
          {value === "" && (
            <SelectItem value={PLACEHOLDER} disabled>
              {isEmpty
                ? "(許可してください)"
                : "マイクを選択してください"}
            </SelectItem>
          )}
          {devices.map((d) => (
            <SelectItem key={d.deviceId} value={d.deviceId}>
              {d.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {needsPermission && (
        <>
          {isEmpty && (
            <p className="text-[10px] text-muted-foreground leading-relaxed">
              本番(HTTPS)ではマイクの一覧取得に許可が必要です。下のボタンを押してください。
            </p>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onRequestPermission}
            className="text-xs"
          >
            {isEmpty
              ? "マイクの利用を許可する"
              : "マイクラベル取得のため許可する"}
          </Button>
        </>
      )}
    </div>
  );
}

/* -------- Voice picker -------- */

interface VoicePickerProps {
  value: VoiceName;
  onChange: (v: VoiceName) => void;
  disabled?: boolean;
}

/** voice 選択。再接続が必要なため、live 中は disabled にして注意書きを足す想定。 */
export function VoicePicker({ value, onChange, disabled }: VoicePickerProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label className="text-xs text-muted-foreground">voice</Label>
      <Select
        value={value}
        onValueChange={(v) => onChange(v as VoiceName)}
        disabled={disabled}
      >
        <SelectTrigger className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {VOICE_OPTIONS.map((v) => (
            <SelectItem key={v} value={v}>
              {v}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/* -------- Reasoning effort slider -------- */

interface ReasoningEffortSliderProps {
  value: ReasoningEffort;
  onChange: (v: ReasoningEffort) => void;
}

/** reasoning effort スライダー(5 段階) */
export function ReasoningEffortSlider({
  value,
  onChange,
}: ReasoningEffortSliderProps) {
  const idx = REASONING_EFFORTS.indexOf(value);
  return (
    <div className="flex flex-col gap-1.5">
      <Label className="text-xs text-muted-foreground">
        reasoning effort:{" "}
        <span className="font-mono">{REASONING_LABELS[value]}</span>
      </Label>
      <Slider
        min={0}
        max={REASONING_EFFORTS.length - 1}
        step={1}
        value={[idx === -1 ? 0 : idx]}
        onValueChange={(value) => {
          const arr = Array.isArray(value) ? value : [value];
          const i = arr[0] ?? 0;
          const v = REASONING_EFFORTS[i];
          if (v) onChange(v);
        }}
      />
    </div>
  );
}

/* -------- Turn detection picker -------- */

interface TurnDetectionPickerProps {
  value: TurnDetectionType;
  onChange: (v: TurnDetectionType) => void;
  disabled?: boolean;
}

const TURN_DETECTION_OPTIONS: TurnDetectionType[] = [
  "semantic_vad",
  "server_vad",
  "none",
];

/** turn detection 種別の選択 */
export function TurnDetectionPicker({
  value,
  onChange,
  disabled,
}: TurnDetectionPickerProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label className="text-xs text-muted-foreground">turn detection</Label>
      <Select
        value={value}
        onValueChange={(v) => onChange(v as TurnDetectionType)}
        disabled={disabled}
      >
        <SelectTrigger className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {TURN_DETECTION_OPTIONS.map((v) => (
            <SelectItem key={v} value={v}>
              {v}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/* -------- Instructions textarea -------- */

interface InstructionsEditorProps {
  value: string;
  onChange: (v: string) => void;
}

/** instructions(system prompt 相当)を編集する textarea */
export function InstructionsEditor({
  value,
  onChange,
}: InstructionsEditorProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label className="text-xs text-muted-foreground">instructions</Label>
      <Textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={6}
        className="font-mono text-xs"
      />
    </div>
  );
}

/* -------- Tools checklist -------- */

interface ToolsChecklistProps {
  enabled: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
}

/** function tool の有効化チェックリスト */
export function ToolsChecklist({
  enabled,
  onChange,
  disabled,
}: ToolsChecklistProps) {
  const toggle = (name: string, on: boolean): void => {
    if (on) {
      if (!enabled.includes(name)) onChange([...enabled, name]);
    } else {
      onChange(enabled.filter((n) => n !== name));
    }
  };
  return (
    <div className="flex flex-col gap-2">
      {ALL_FUNCTION_TOOL_NAMES.map((name) => {
        const on = enabled.includes(name);
        return (
          <div
            key={name}
            className="flex items-center justify-between rounded-md border border-border px-2 py-1.5"
          >
            <Label
              htmlFor={`tool-${name}`}
              className="text-xs font-mono"
            >
              {name}
            </Label>
            <Switch
              id={`tool-${name}`}
              checked={on}
              onCheckedChange={(v) => toggle(name, v)}
              disabled={disabled}
            />
          </div>
        );
      })}
      <Button type="button" variant="ghost" size="sm" disabled>
        + MCP server を追加(準備中)
      </Button>
    </div>
  );
}

/* -------- Language picker(Translate) -------- */

interface LanguagePickerProps {
  value: (typeof TRANSLATE_OUTPUT_LANGUAGES)[number];
  onChange: (v: (typeof TRANSLATE_OUTPUT_LANGUAGES)[number]) => void;
  disabled?: boolean;
}

/** Translate モードの出力言語選択(値は ISO 639-1、表示は日本語/英語ラベル) */
export function LanguagePicker({
  value,
  onChange,
  disabled,
}: LanguagePickerProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label className="text-xs text-muted-foreground">出力言語</Label>
      <Select
        value={value}
        onValueChange={(v) =>
          onChange(v as (typeof TRANSLATE_OUTPUT_LANGUAGES)[number])
        }
        disabled={disabled}
      >
        <SelectTrigger className="w-full">
          <span className="truncate">
            {TRANSLATE_LANGUAGE_LABELS[value] ?? value}
            <span className="ml-2 text-[10px] text-muted-foreground font-mono">
              ({value})
            </span>
          </span>
        </SelectTrigger>
        <SelectContent>
          {TRANSLATE_OUTPUT_LANGUAGES.map((lang) => (
            <SelectItem key={lang} value={lang}>
              {TRANSLATE_LANGUAGE_LABELS[lang]}{" "}
              <span className="text-[10px] text-muted-foreground font-mono">
                ({lang})
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

