// The agent protocol of the simulator, for both platforms: one JSON object a line on the agent's
// input, one answer a line on its output, in the same order. The iOS host (App.swift), the
// Android host and every driver and test speak these shapes and no others.

export type Platform = 'ios' | 'android';

/** A point or a size pair, in the phone's own points (iOS) or pixels (Android). */
export type Pair = [number, number];

/** One thing on screen that a person could read or touch. */
export type Control = {
  /** The app's test id, or "" when it gave none. */
  id: string;
  label: string;
  value: string;
  /** The platform's class for it. */
  type: string;
  /** Left, top, width and height on the screen. */
  box: [number, number, number, number];
};

/** A control by its id or label, where * stands for any text; or a place on the screen. */
export type Target = { name: string; timeout?: number } | { at: Pair };

export type Request = { id?: number | string } & (
  | { op: 'launch'; platform: 'ios'; app: string; home: string; link?: string }
  | { op: 'launch'; platform: 'android'; scheme?: 'light' | 'dark' }
  | { op: 'check'; platform: Platform }
  | { op: 'inspect' }
  | ({ op: 'tap' } & Target)
  | ({ op: 'hold'; seconds?: number } & Target)
  | { op: 'drag'; from: Pair; to: Pair; seconds?: number }
  | { op: 'type'; text: string }
  | { op: 'open'; link: string }
  | { op: 'wait'; name: string; timeout?: number }
  | { op: 'screenshot'; path: string }
  | { op: 'stop' }
);

export type Op = Request['op'];

/** What `check` reports: the private names a platform's host uses that the installed runtime lacks. */
export type Report = { runtime: string; names: number; missing: string[] };

export type Answer = { id?: number | string; ms?: number } & (
  | {
      ok: true;
      controls?: Control[];
      control?: Control;
      path?: string;
      report?: Report;
    }
  | { error: string }
);

/** What a platform's host must do. `agent.mts` turns requests into these calls. */
export type Phone = {
  controls(): Promise<Control[]>;
  find(name: string, timeoutSeconds?: number): Promise<Control>;
  touch(from: Pair, to: Pair, seconds: number): Promise<void>;
  type(text: string): Promise<void>;
  open(link: string): Promise<void>;
  picture(path: string): Promise<void>;
  close(): Promise<void>;
};

/** Whether a name with * wildcards is the whole of a text. */
export function matches(pattern: string, text: string): boolean {
  const parts = pattern
    .split('*')
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'));
  return new RegExp(`^${parts.join('.*')}$`, 's').test(text);
}

export function centre(control: Control): Pair {
  const [x, y, width, height] = control.box;
  return [x + width / 2, y + height / 2];
}

/** The frontmost control with the name that is at least partly inside a screen of the given size. */
export function pick(
  controls: Control[],
  name: string,
  screen: Pair,
): Control | undefined {
  return controls.findLast((control) => {
    const [x, y, width, height] = control.box;
    const visible =
      width > 0 &&
      height > 0 &&
      x < screen[0] &&
      y < screen[1] &&
      x + width > 0 &&
      y + height > 0;
    return (
      visible && (matches(name, control.id) || matches(name, control.label))
    );
  });
}
