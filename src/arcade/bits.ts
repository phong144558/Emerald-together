export const ARCADE_BUTTON = {
  UP: 1 << 0,
  DOWN: 1 << 1,
  LEFT: 1 << 2,
  RIGHT: 1 << 3,
  A: 1 << 4,
  B: 1 << 5,
  C: 1 << 6,
  D: 1 << 7,
  START: 1 << 8,
  COIN: 1 << 9,
} as const;

export const DEFAULT_KEYS: Record<string, number> = {
  ArrowUp: ARCADE_BUTTON.UP,
  ArrowDown: ARCADE_BUTTON.DOWN,
  ArrowLeft: ARCADE_BUTTON.LEFT,
  ArrowRight: ARCADE_BUTTON.RIGHT,
  KeyZ: ARCADE_BUTTON.A,
  KeyX: ARCADE_BUTTON.B,
  KeyC: ARCADE_BUTTON.C,
  KeyV: ARCADE_BUTTON.D,
  Enter: ARCADE_BUTTON.START,
  ShiftLeft: ARCADE_BUTTON.COIN,
  ShiftRight: ARCADE_BUTTON.COIN,
};

export function autoDelayFrames(pingMs: number): number {
  if (!Number.isFinite(pingMs) || pingMs <= 0) return 2;
  return Math.max(1, Math.min(8, Math.ceil(pingMs / 16.67) + 1));
}
