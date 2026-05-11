"use client";

import { useCallback, useEffect, useState } from "react";

/**
 * マイク権限が獲得できたタイミングで dispatch される window イベント名。
 * MicPermissionDialog 側から発火し、各 Tab の useMicDevices が購読して refresh する。
 * Permissions API 非対応環境(Safari 等)や devicechange が発火しないブラウザの保険。
 */
export const MIC_PERMISSION_GRANTED_EVENT = "mic-permission-granted";

/** UI に出すための音声入力デバイス情報 */
export interface MicDeviceInfo {
  deviceId: string;
  label: string;
  /** label が空の場合(=getUserMedia 未許可)は true */
  isAnonymous: boolean;
}

/** useMicDevices() の戻り値 */
export interface UseMicDevicesResult {
  devices: MicDeviceInfo[];
  /** ラベルが取得できているか(getUserMedia の許可済みフラグの代用) */
  hasLabels: boolean;
  /** マイク許可をリクエストし、成功なら true を返す */
  requestPermission: () => Promise<boolean>;
  /** デバイス一覧を再列挙する */
  refresh: () => Promise<void>;
}

/**
 * 使用可能な audioinput デバイスを列挙し、UI から扱えるようにする hook。
 * 許可前は label が空なので、必要に応じて requestPermission() を呼ぶ。
 */
export function useMicDevices(): UseMicDevicesResult {
  const [devices, setDevices] = useState<MicDeviceInfo[]>([]);
  const [hasLabels, setHasLabels] = useState(false);

  // デバイス一覧を取得して整形する
  const refresh = useCallback(async (): Promise<void> => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices) {
      return;
    }
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      // 本番 HTTPS では権限未取得時に deviceId="" の "ゴーストエントリ"
      // のみ返すブラウザがあり、これを SelectItem に渡すと radix-ui が
      // 例外を投げて UI が壊れるため、空 deviceId は除外する。
      const audios = list
        .filter((d) => d.kind === "audioinput")
        .filter((d) => d.deviceId !== "")
        .map<MicDeviceInfo>((d, i) => {
          const isAnonymous = !d.label;
          return {
            deviceId: d.deviceId,
            label: d.label || `(未認可マイク #${i + 1})`,
            isAnonymous,
          };
        });
      setDevices(audios);
      setHasLabels(audios.length > 0 && audios.some((d) => !d.isAnonymous));
    } catch (e) {
      console.error("enumerateDevices failed", e);
    }
  }, []);

  // 一度だけ getUserMedia を要求してラベル取得用の許可を得る
  const requestPermission = useCallback(async (): Promise<boolean> => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: false,
      });
      // 一覧取得目的なので即座に track を止める
      stream.getTracks().forEach((t) => t.stop());
      await refresh();
      return true;
    } catch (e) {
      console.error("requestPermission failed", e);
      return false;
    }
  }, [refresh]);

  // 初回 + デバイス着脱 + 権限変更 + 外部からの許可イベントで再取得
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
    if (typeof navigator === "undefined" || !navigator.mediaDevices) {
      return;
    }

    const handler = (): void => {
      void refresh();
    };

    // 物理デバイス着脱
    navigator.mediaDevices.addEventListener("devicechange", handler);
    // モーダル等から許可成功時に発火されるカスタムイベント
    // (devicechange が発火しないブラウザのフォールバック)
    window.addEventListener(MIC_PERMISSION_GRANTED_EVENT, handler);

    // Permissions API onchange でも追従(Chromium / Firefox)
    let permissionStatus: PermissionStatus | null = null;
    const perms = (
      navigator as Navigator & {
        permissions?: {
          query: (q: PermissionDescriptor) => Promise<PermissionStatus>;
        };
      }
    ).permissions;
    if (perms?.query) {
      void perms
        .query({ name: "microphone" as PermissionName })
        .then((status) => {
          permissionStatus = status;
          status.addEventListener("change", handler);
        })
        .catch(() => {
          // Safari 等 "microphone" 未対応は無視
        });
    }

    return () => {
      navigator.mediaDevices.removeEventListener("devicechange", handler);
      window.removeEventListener(MIC_PERMISSION_GRANTED_EVENT, handler);
      permissionStatus?.removeEventListener("change", handler);
    };
  }, [refresh]);

  return { devices, hasLabels, requestPermission, refresh };
}
