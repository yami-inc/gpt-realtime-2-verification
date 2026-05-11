"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { MIC_PERMISSION_GRANTED_EVENT } from "@/lib/hooks/useMicDevices";

/** マイク権限の判定状態。 */
type MicPermissionState =
  /** 権限状態を初期判定中 */
  | "checking"
  /** 既に許可済み */
  | "granted"
  /** 未許可(プロンプト可能) */
  | "prompt"
  /** ブラウザ側で拒否されている */
  | "denied"
  /** 環境がサポートしていない(SSR / 古いブラウザ) */
  | "unsupported";

/**
 * 現在のマイク権限状態を判定する。
 * Permissions API が使える環境では優先的に使い、Safari など未対応環境では
 * `enumerateDevices()` の結果からラベルが取れているかで代替判定する。
 */
async function probeMicPermission(): Promise<MicPermissionState> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices) {
    return "unsupported";
  }

  // Permissions API 経由(Chromium / Firefox)
  const perms = (
    navigator as Navigator & {
      permissions?: {
        query: (q: PermissionDescriptor) => Promise<PermissionStatus>;
      };
    }
  ).permissions;
  if (perms?.query) {
    try {
      const status = await perms.query({
        name: "microphone" as PermissionName,
      });
      if (status.state === "granted") return "granted";
      if (status.state === "denied") return "denied";
      return "prompt";
    } catch {
      // Safari 等は "microphone" を未対応とすることがあるため fallback へ
    }
  }

  // フォールバック: enumerateDevices にラベルが含まれていれば許可済みと判定
  try {
    const list = await navigator.mediaDevices.enumerateDevices();
    const audios = list.filter(
      (d) => d.kind === "audioinput" && d.deviceId !== "",
    );
    if (audios.length > 0 && audios.some((d) => d.label)) return "granted";
    return "prompt";
  } catch {
    return "unsupported";
  }
}

/**
 * ページアクセス時にマイク権限の状態を判定し、未許可ならモーダルを出す。
 * 許可後は自動的にモーダルを閉じ、`devicechange` 経由で各 Tab の
 * `useMicDevices` に label が反映される想定。
 */
export function MicPermissionDialog() {
  const [state, setState] = useState<MicPermissionState>("checking");
  const [requesting, setRequesting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // permissions.onchange 用のリスナを片付けるための参照
  const permissionStatusRef = useRef<PermissionStatus | null>(null);

  // 初回マウント時に権限状態をプローブする
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const next = await probeMicPermission();
      if (!cancelled) setState(next);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Permissions API が使えるなら onchange でリアルタイム反映する
  useEffect(() => {
    if (typeof navigator === "undefined") return;
    const perms = (
      navigator as Navigator & {
        permissions?: {
          query: (q: PermissionDescriptor) => Promise<PermissionStatus>;
        };
      }
    ).permissions;
    if (!perms?.query) return;

    let cancelled = false;
    void (async () => {
      try {
        const status = await perms.query({
          name: "microphone" as PermissionName,
        });
        if (cancelled) return;
        permissionStatusRef.current = status;
        const handler = (): void => {
          if (status.state === "granted") setState("granted");
          else if (status.state === "denied") setState("denied");
          else setState("prompt");
        };
        status.addEventListener("change", handler);
      } catch {
        // 未対応環境は無視
      }
    })();

    return () => {
      cancelled = true;
      permissionStatusRef.current = null;
    };
  }, []);

  // ブラウザ標準の許可ダイアログを起動する
  const requestPermission = useCallback(async () => {
    setRequesting(true);
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: false,
      });
      // 一覧取得目的なので即座にトラックを止める
      stream.getTracks().forEach((t) => t.stop());
      setState("granted");
      // 各 Tab の useMicDevices に refresh を促す
      // (devicechange が発火しないブラウザでも一覧が更新されるよう保険)
      window.dispatchEvent(new Event(MIC_PERMISSION_GRANTED_EVENT));
    } catch (e) {
      const err = e as Error;
      // NotAllowedError = 拒否、SecurityError = HTTPS でない/iframe 制約 等
      if (err.name === "NotAllowedError") {
        setState("denied");
        setError(
          "マイクが拒否されました。ブラウザのアドレスバーから許可し直してください。",
        );
      } else if (err.name === "NotFoundError") {
        setError("マイクデバイスが見つかりません。接続を確認してください。");
      } else {
        setError(err.message || "マイクの許可に失敗しました");
      }
    } finally {
      setRequesting(false);
    }
  }, []);

  // 表示条件: 未許可 or 拒否済みのときだけ出す
  const open = state === "prompt" || state === "denied";
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="mic-permission-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
    >
      <div className="w-full max-w-sm rounded-lg border bg-background p-6 shadow-lg">
        <h2
          id="mic-permission-title"
          className="text-base font-semibold tracking-tight"
        >
          マイクの利用を許可してください
        </h2>
        <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
          このツールは音声入力を使うため、マイクへのアクセス許可が必要です。
        </p>
        {state === "denied" && (
          <p className="mt-2 text-xs text-rose-700 leading-relaxed">
            現在ブラウザで拒否されています。アドレスバー左のサイト設定アイコン
            からこのサイトの「マイク」を「許可」に変更し、ページを再読み込みしてください。
          </p>
        )}
        {error && state !== "denied" && (
          <p className="mt-2 text-xs text-rose-600 break-all">{error}</p>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <Button
            type="button"
            onClick={() => void requestPermission()}
            disabled={requesting || state === "denied"}
          >
            {requesting ? "リクエスト中..." : "マイクを許可する"}
          </Button>
        </div>
      </div>
    </div>
  );
}
