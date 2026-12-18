// Runs Argo's Android build on the host in android-layout: one JVM with Layoutlib's Android
// framework, which starts the app's JS itself. This file starts that JVM and speaks to it.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Lines } from './lines.mts';
import {
  type Control,
  type Pair,
  type Phone,
  pick,
  type Report,
} from './protocol.mts';

const here = dirname(fileURLToPath(import.meta.url));

/** The Argo revision whose sources the Android host runs; pin.sh keeps a snapshot of it. */
export const revision = '1dd85ba48ed250626aad988ad9d94e4f1f8be156';

/** The phone's screen in pixels, as LayoutHost has it. */
export const screen: Pair = [786, 1704];

/** What Compose's accessibility reports for one merged node (ComposeHost's `targets`). */
type Node = {
  texts: string[];
  role: string;
  bounds: [number, number, number, number];
  state?: string;
  enabled: boolean;
  selected: boolean | null;
  tag?: number;
};

const kinds: Record<string, string> = {
  Switch: 'switch',
  Input: 'input',
  Test: 'test',
  Link: 'link',
  Outside: 'window',
  Back: 'back',
  Label: 'label',
};

function slug(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * The controls a person could read or touch, from Compose's nodes: the first text is the label,
 * the second the value, as TalkBack reads a row. Ids are `kind.label-in-words`.
 */
export function controls(nodes: Node[]): Control[] {
  const marks = nodes.filter(
    (node) => !node.texts.length && node.selected !== null,
  );
  const listed: Control[] = [];
  for (const node of nodes) {
    const [left, top, right, bottom] = node.bounds;
    if (
      !node.texts.length ||
      node.role === 'Ime' ||
      right <= left ||
      bottom <= top
    )
      continue;
    const [label = '', text = ''] = node.texts;
    // A choice is a labelled row around its own unlabelled radio button.
    const mark = marks.find(
      (each) =>
        left <= each.bounds[0] &&
        each.bounds[2] <= right &&
        top <= each.bounds[1] &&
        each.bounds[3] <= bottom,
    );
    const kind = kinds[node.role] ?? (mark ? 'radio' : 'button');
    const value =
      kind === 'switch'
        ? String(node.state === 'On')
        : kind === 'radio'
          ? String(mark?.selected)
          : text;
    const id =
      kind === 'back'
        ? 'back'
        : `${kind}.${kind === 'label' ? node.tag : slug(label)}`;
    listed.push({
      id,
      label,
      value,
      type: node.enabled
        ? node.role || 'Button'
        : `${node.role || 'Button'} (disabled)`,
      box: [left, top, right - left, bottom - top],
    });
  }
  return listed;
}

/**
 * `scheme` is the device's light or dark style. The app follows it only with a theme store of its
 * own for the run; without one it keeps the choice it saved, which is light.
 */
function environment(scheme?: 'light' | 'dark'): Record<string, string> {
  const source = join(here, '.local', `argo-${revision}`);
  if (!existsSync(source))
    throw new Error(`no snapshot of Argo ${revision}; run: bash pin.sh true`);
  return {
    ...(process.env as Record<string, string>),
    PROBE_ARGO_ACTIVITY: '1',
    PROBE_ANDROID_NAVIGATION: '1',
    PROBE_LAYOUTLIB: '1',
    PROBE_ANDROID_STATE: '1',
    PROBE_COMPOSE: '1',
    ...(scheme
      ? {
          PROBE_APPEARANCE: `appearance-${randomBytes(16).toString('hex')}`,
          PROBE_DEVICE_STYLE: scheme,
        }
      : {}),
    PROBE_SOURCE: source,
    PAIR_RUN: '1',
  };
}

type Reply = {
  ok?: boolean;
  error?: string;
  frame?: number;
  nodes?: Node[];
  timeout?: boolean;
};

/** Argo running on the Android host. */
export class AndroidPhone implements Phone {
  private readonly host: Lines;
  private frame = 0;

  private constructor(host: Lines) {
    this.host = host;
  }

  /** Starts the phone. `log` takes what the JVM and the JS print. */
  static async launch(
    options: { scheme?: 'light' | 'dark'; log?: string } = {},
  ): Promise<AndroidPhone> {
    const env = environment(options.scheme);
    const host = new Lines('bash', ['android-layout/argo/run.sh'], {
      env,
      cwd: here,
      log: options.log ?? join(here, '.local', 'android-host.log'),
    });
    await host.ask();
    return new AndroidPhone(host);
  }

  private async order(order: Record<string, unknown>): Promise<Reply> {
    const reply = (await this.host.ask(order)) as Reply;
    if (reply.error) throw new Error(reply.error);
    if (reply.frame !== undefined) this.frame = reply.frame;
    return reply;
  }

  /** Waits for a frame newer than the last one seen, or until the time is up. */
  async nextFrame(timeoutMs = 5000): Promise<boolean> {
    return !(await this.order({ frame: this.frame, timeout: timeoutMs }))
      .timeout;
  }

  async controls(): Promise<Control[]> {
    return controls((await this.order({ controls: true })).nodes ?? []);
  }

  async find(name: string, timeoutSeconds = 20): Promise<Control> {
    const end = Date.now() + timeoutSeconds * 1000;
    for (;;) {
      const found = pick(await this.controls(), name, screen);
      if (found) return found;
      const left = end - Date.now();
      if (left <= 0) throw new Error(`no control named ${name}`);
      await this.nextFrame(Math.min(left, 1000));
    }
  }

  async touch(from: Pair, to: Pair, seconds: number): Promise<void> {
    if (!(await this.order({ from, to, seconds })).ok)
      throw new Error(`nothing takes a touch at ${from.join(', ')}`);
  }

  async type(text: string): Promise<void> {
    // A keyboard commits one character at a time, and React answers each.
    for (const character of text) {
      if (!(await this.order({ type: character })).ok)
        throw new Error('no text field is in focus');
      await this.nextFrame(2000);
    }
  }

  async back(): Promise<void> {
    await this.order({ back: true });
  }

  async appearance(scheme: 'light' | 'dark'): Promise<void> {
    await this.order({ appearance: scheme });
  }

  open(): Promise<void> {
    return Promise.reject(
      new Error('opening a link is not ported to the Android host yet'),
    );
  }

  async picture(path: string): Promise<void> {
    if (!(await this.order({ picture: resolve(path) })).ok)
      throw new Error('the Android window could not be drawn');
  }

  async close(): Promise<void> {
    await this.host.close();
  }
}

/** Which Layoutlib and framework internals the host uses that the installed ones lack. */
export function check(): Report {
  const env = { ...environment(), PHONE_CHECK: '1' };
  let said: string;
  try {
    said = execFileSync('bash', ['android-layout/argo/run.sh'], {
      env,
      cwd: here,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch (error) {
    said = String((error as { stdout?: string }).stdout ?? '');
  }
  return JSON.parse(said.slice(said.lastIndexOf('{'))) as Report;
}
