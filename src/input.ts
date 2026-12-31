export const BUTTON = {
  A: 1 << 0,
  B: 1 << 1,
  SELECT: 1 << 2,
  START: 1 << 3,
  UP: 1 << 4,
  DOWN: 1 << 5,
  LEFT: 1 << 6,
  RIGHT: 1 << 7,
  L: 1 << 8,
  R: 1 << 9,
} as const;

const KEY_MAP: Record<string, number> = {
  KeyZ: BUTTON.A,
  KeyX: BUTTON.B,
  Enter: BUTTON.START,
  ShiftRight: BUTTON.SELECT,
  ShiftLeft: BUTTON.SELECT,
  ArrowUp: BUTTON.UP,
  ArrowDown: BUTTON.DOWN,
  ArrowLeft: BUTTON.LEFT,
  ArrowRight: BUTTON.RIGHT,
  KeyA: BUTTON.L,
  KeyS: BUTTON.R,
  KeyW: BUTTON.UP,
  KeyD: BUTTON.RIGHT,
};

const PAGE_KEYS = new Set([
  ...Object.keys(KEY_MAP),
  "Space",
  "Backspace",
  "Tab",
  "Backquote",
]);

function typingInField(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true;
  return target.isContentEditable;
}

export class InputState {
  private keys = new Set<string>();
  private extra = 0;
  private pad = 0;

  get mask(): number {
    let mask = this.extra | this.pad;
    for (const code of this.keys) mask |= KEY_MAP[code] ?? 0;
    return mask;
  }

  attach(target: Window = window): void {
    target.addEventListener("keydown", (event) => {
      if (typingInField(event.target)) return;
      // Repeat events must still be cancelled. Otherwise a held arrow scrolls the page.
      if (PAGE_KEYS.has(event.code)) event.preventDefault();
      if (event.repeat) return;
      if (KEY_MAP[event.code]) this.keys.add(event.code);
    });
    target.addEventListener("keyup", (event) => {
      if (!typingInField(event.target) && PAGE_KEYS.has(event.code)) event.preventDefault();
      this.keys.delete(event.code);
    });
  }

  setButton(bit: number, down: boolean): void {
    if (down) this.extra |= bit;
    else this.extra &= ~bit;
  }

  pollGamepad(): void {
    const pad = navigator.getGamepads?.()[0];
    if (!pad) {
      this.pad = 0;
      return;
    }
    const pressed = (i: number) => Boolean(pad.buttons[i]?.pressed);
    const axisX = pad.axes[0] ?? 0;
    const axisY = pad.axes[1] ?? 0;
    let mask = 0;
    if (pressed(0)) mask |= BUTTON.A;
    if (pressed(1)) mask |= BUTTON.B;
    if (pressed(8)) mask |= BUTTON.SELECT;
    if (pressed(9)) mask |= BUTTON.START;
    if (pressed(12) || axisY < -0.5) mask |= BUTTON.UP;
    if (pressed(13) || axisY > 0.5) mask |= BUTTON.DOWN;
    if (pressed(14) || axisX < -0.5) mask |= BUTTON.LEFT;
    if (pressed(15) || axisX > 0.5) mask |= BUTTON.RIGHT;
    if (pressed(4)) mask |= BUTTON.L;
    if (pressed(5)) mask |= BUTTON.R;
    this.pad = mask;
  }
}
