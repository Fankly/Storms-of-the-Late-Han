/** Preserve the v1 JSON representation in snapshots and replays. */
export function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

export function rule(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}
export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function keys<T extends object>(record:T) {
  return Object.keys(record) as Extract<keyof T, string>[];
}
