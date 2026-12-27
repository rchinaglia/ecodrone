import { NEUTRAL_STICKS, type Sticks } from "@ecodrone/core";

/** Keyboard and gamepad to sticks and actions. Pure functions, tested without a browser. */

export type Action = "takeOff" | "land" | "photo" | "view" | "report" | "pause" | "help";

/** Physical key codes, so the layout of the keyboard does not matter. */
export const KEY_ACTIONS: Readonly<Partial<Record<string, Action>>> = {
  KeyT: "takeOff",
  KeyL: "land",
  Space: "photo",
  KeyV: "view",
  Enter: "report",
  KeyP: "pause",
  KeyH: "help",
};

export const STICK_KEYS: ReadonlySet<string> = new Set([
  ...["KeyW", "KeyA", "KeyS", "KeyD", "KeyR", "KeyF"],
  ...["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"],
]);

export function keyboardSticks(pressed: ReadonlySet<string>): Sticks {
  const axis = (positive: string, negative: string) =>
    Number(pressed.has(positive)) - Number(pressed.has(negative));
  return {
    forward: axis("KeyW", "KeyS"),
    right: axis("KeyD", "KeyA"),
    climb: axis("ArrowUp", "ArrowDown"),
    yaw: axis("ArrowRight", "ArrowLeft"),
    gimbal: axis("KeyR", "KeyF"),
  };
}

/** The part of the browser's Gamepad that is used here. */
export interface PadState {
  readonly axes: readonly number[];
  readonly buttons: readonly { readonly pressed: boolean; readonly value: number }[];
}

const DEAD_ZONE = 0.12;

/** Ignore the noise around the center, then soften small movements for fine control. */
export function shapeAxis(value: number): number {
  const size = Math.abs(value);
  if (size <= DEAD_ZONE) return 0;
  const k = Math.min(1, (size - DEAD_ZONE) / (1 - DEAD_ZONE));
  return Math.sign(value) * (0.4 * k + 0.6 * k ** 3);
}

/** Drone transmitter "mode 2": left stick climbs and turns, right stick moves. */
export function gamepadSticks(pad: PadState): Sticks {
  const axis = (i: number) => shapeAxis(pad.axes[i] ?? 0);
  const trigger = (i: number) => pad.buttons[i]?.value ?? 0;
  // Gamepad vertical axes are negative when pushed away. `|| 0` avoids -0.
  return {
    forward: -axis(3) || 0,
    right: axis(2),
    climb: -axis(1) || 0,
    yaw: axis(0),
    gimbal: trigger(7) - trigger(6),
  };
}

/** Button numbers of the "standard" gamepad mapping. */
const PAD_ACTIONS: readonly (readonly [number, Action])[] = [
  [0, "photo"],
  [1, "land"],
  [2, "view"],
  [3, "takeOff"],
  [9, "report"],
];

/** Actions whose button went down since the last call. `held` is updated in place. */
export function gamepadActions(pad: PadState, held: Set<number>): Action[] {
  return PAD_ACTIONS.filter(([button]) => {
    const pressed = pad.buttons[button]?.pressed ?? false;
    const isNew = pressed && !held.has(button);
    if (pressed) held.add(button);
    else held.delete(button);
    return isNew;
  }).map(([, action]) => action);
}

/** Use both devices at once: the stronger input wins on each axis. */
export function mergeSticks(a: Sticks, b: Sticks = NEUTRAL_STICKS): Sticks {
  const stronger = (x: number, y: number) => (Math.abs(x) >= Math.abs(y) ? x : y);
  return {
    forward: stronger(a.forward, b.forward),
    right: stronger(a.right, b.right),
    climb: stronger(a.climb, b.climb),
    yaw: stronger(a.yaw, b.yaw),
    gimbal: stronger(a.gimbal, b.gimbal),
  };
}
