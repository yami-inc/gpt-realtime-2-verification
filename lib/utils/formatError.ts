/**
 * 任意の例外オブジェクトから人間が読めるメッセージを取り出す。
 * Error / Event / 非 enumerable プロパティを持つ object など、
 * 単純な `String(e)` だと "[object Object]" になるケースを潰す。
 */
export function formatError(e: unknown): string {
  // Error: name + message
  if (e instanceof Error) {
    return e.message ? `${e.name}: ${e.message}` : e.name;
  }

  // ブラウザの Event(WebSocket の close/error など)
  if (typeof Event !== "undefined" && e instanceof Event) {
    const parts: string[] = [`${e.type} event`];
    const ev = e as Event & {
      code?: number;
      reason?: string;
      message?: string;
      error?: unknown;
    };
    if (typeof ev.code === "number") parts.push(`code=${ev.code}`);
    if (typeof ev.reason === "string" && ev.reason) {
      parts.push(`reason=${ev.reason}`);
    }
    if (typeof ev.message === "string" && ev.message) {
      parts.push(`message=${ev.message}`);
    }
    if (ev.error) parts.push(`inner=${formatError(ev.error)}`);
    return parts.join(" ");
  }

  // 通常の object: 既知のキーを優先しつつ JSON 化
  if (e && typeof e === "object") {
    const o = e as Record<string, unknown>;
    if (typeof o.message === "string" && o.message.length > 0) {
      const code = typeof o.code === "string" ? ` [${o.code}]` : "";
      return `${o.message}${code}`;
    }
    if (typeof o.error === "string") return o.error;
    if (o.error && typeof o.error === "object") {
      const err = o.error as Record<string, unknown>;
      if (typeof err.message === "string") {
        const code = typeof err.code === "string" ? ` [${err.code}]` : "";
        return `${err.message}${code}`;
      }
    }
    try {
      const obj: Record<string, unknown> = {};
      for (const key of Object.getOwnPropertyNames(o)) {
        obj[key] = o[key];
      }
      const json = JSON.stringify(obj);
      if (json && json !== "{}") return json;
    } catch {
      /* fall through */
    }
  }

  return String(e);
}
