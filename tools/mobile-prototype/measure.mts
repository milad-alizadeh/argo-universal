// Times this simulator against the real one, side by side in one run: the leased iOS Simulator
// for iOS, an Android emulator for Android. Both sides run the same app build (iOS) or the same
// app revision (Android), on the app's unpaired screens, and are measured the same way: a
// screenshot is taken again and again until it shows the expected screen.
//
//   node measure.mts ios <udid> <Argo.app> <session id>
//   node measure.mts android <avd> <port> <apk>
//
// The result is printed as JSON and written to .local/measure-<platform>.json. A row whose real
// side could not be measured is left out.
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, loadavg } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { AndroidPhone } from './android.mts';
import {
  closeCompositor,
  IosPhone,
  screen as iosScreen,
  systemRows,
} from './ios.mts';
import { difference, type Margins, readPng } from './picture.mts';
import { centre, type Pair } from './protocol.mts';

const here = dirname(fileURLToPath(import.meta.url));
const scratch = join(here, '.local', 'measure');
mkdirSync(scratch, { recursive: true });
const sleep = (ms: number): Promise<void> =>
  new Promise((done) => setTimeout(done, ms));
const run = (command: string, words: string[]): string =>
  execFileSync(command, words, { encoding: 'utf8', maxBuffer: 1 << 28 });

/** One simulator, ours or the real one, with the app on its unpaired first screen. */
type Side = {
  name: string;
  /** Rows of the picture that hold the clock and other system parts. */
  margins: Margins;
  /** Starts the app from nothing: no process of it is running. */
  start(): Promise<void>;
  picture(path: string): Promise<void>;
  /** Touches the control that opens the second screen, and the one that returns. */
  forward(): Promise<void>;
  back(): Promise<void>;
  stop(): Promise<void>;
  /** Memory of every process of the simulator and the app. */
  memory(): Memory;
};

type Memory = { rssMiB: number; footprintMiB: number; processes: number };

/**
 * Memory of the processes given and all their descendants: the sum of their resident sizes, which
 * counts a page shared by several of them once for each, and the sum of their footprints as
 * Activity Monitor shows them, which does not.
 */
function resident(
  roots: number[],
  skip: number[] = [],
  countRoots = true,
): Memory {
  const rows = run('ps', ['-Ao', 'pid=,ppid=,rss='])
    .trim()
    .split('\n')
    .map(
      (row) => row.trim().split(/\s+/).map(Number) as [number, number, number],
    );
  const wanted = new Set(roots);
  for (let grew = true; grew;) {
    grew = false;
    for (const [pid, parent] of rows) {
      if (wanted.has(parent) && !wanted.has(pid) && !skip.includes(pid)) {
        wanted.add(pid);
        grew = true;
      }
    }
  }
  if (!countRoots) for (const root of roots) wanted.delete(root);
  let rss = 0;
  for (const [pid, , size] of rows) if (wanted.has(pid)) rss += size;
  const units: Record<string, number> = {
    B: 1 / 1048576,
    K: 1 / 1024,
    M: 1,
    G: 1024,
  };
  let footprint = 0;
  for (const row of run('top', ['-l', '1', '-stats', 'pid,mem']).split('\n')) {
    const found = /^(\d+)\*?\s+(\d+)([BKMG])/.exec(row.trim());
    if (found && wanted.has(Number(found[1])))
      footprint += Number(found[2]) * (units[found[3] ?? 'M'] ?? 1);
  }
  return {
    rssMiB: Math.round(rss / 1024),
    footprintMiB: Math.round(footprint),
    processes: wanted.size,
  };
}

function shows(path: string, reference: string, margins: Margins): boolean {
  try {
    return difference(readPng(reference), readPng(path), margins).share < 1;
  } catch {
    // A picture taken while the screen was not ready yet.
    return false;
  }
}

/** Milliseconds from now until a screenshot shows the reference screen. */
async function until(
  side: Side,
  reference: string,
  began: number,
  limitMs = 60_000,
): Promise<number> {
  const path = join(scratch, `${side.name}-poll.png`);
  for (;;) {
    await side.picture(path).catch(() => undefined);
    const now = performance.now();
    if (shows(path, reference, side.margins)) return now - began;
    if (now - began > limitMs)
      throw new Error(`${side.name}: ${reference} never appeared`);
  }
}

function summary(values: number[]): { median: number; p95: number; n: number } {
  const sorted = [...values].sort((one, other) => one - other);
  const at = (share: number): number =>
    Math.round(
      sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))] ??
        0,
    );
  return { median: at(0.5), p95: at(0.95), n: sorted.length };
}

type Result = Record<string, unknown>;

async function measure(
  side: Side,
  starts: number,
  trips: number,
): Promise<Result> {
  const first = join(scratch, `${side.name}-first.png`);
  const second = join(scratch, `${side.name}-second.png`);
  // References, untimed: what the two screens look like on this side once they are still.
  await side.start();
  await sleep(12_000);
  await side.picture(first);
  await side.forward();
  await sleep(5000);
  await side.picture(second);
  if (shows(second, first, side.margins))
    throw new Error(`${side.name}: the touch did not open the second screen`);
  await side.back();
  await until(side, first, performance.now(), 20_000);
  await side.stop();

  const launches: number[] = [];
  for (let index = 0; index < starts; index++) {
    await sleep(1000);
    const began = performance.now();
    await side.start();
    launches.push(await until(side, first, began));
    if (index < starts - 1) await side.stop();
  }
  await sleep(2000);
  const taps: number[] = [];
  for (let index = 0; index < trips; index++) {
    let began = performance.now();
    await side.forward();
    taps.push(await until(side, second, began, 20_000));
    await sleep(300);
    began = performance.now();
    await side.back();
    taps.push(await until(side, first, began, 20_000));
    await sleep(300);
  }
  const pictures: number[] = [];
  const path = join(scratch, `${side.name}-timed.png`);
  for (let index = 0; index < 20; index++) {
    const began = performance.now();
    await side.picture(path);
    pictures.push(performance.now() - began);
  }
  const memory = side.memory();
  await side.stop();
  return {
    start: summary(launches),
    tap: summary(taps),
    screenshot: summary(pictures),
    memory,
  };
}

/** Argo's own tools on one connection, for touches on the leased Simulator. */
class Argo {
  private readonly child = spawn('argo', ['mcp'], {
    stdio: ['pipe', 'pipe', 'ignore'],
  });
  private readonly waiting = new Map<
    number,
    (value: Record<string, unknown>) => void
  >();
  private next = 1;
  private tool = '';
  readonly pid = this.child.pid ?? 0;

  constructor() {
    createInterface({ input: this.child.stdout }).on('line', (line) => {
      const message = JSON.parse(line) as {
        id?: number;
        result?: Record<string, unknown>;
        error?: unknown;
      };
      if (message.id === undefined) return;
      this.waiting.get(message.id)?.(
        message.result ?? { error: message.error },
      );
      this.waiting.delete(message.id);
    });
  }

  private call(
    method: string,
    params: unknown,
  ): Promise<Record<string, unknown>> {
    const id = this.next++;
    this.child.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`,
    );
    return new Promise((done) => this.waiting.set(id, done));
  }

  async open(): Promise<void> {
    await this.call('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'measure', version: '1' },
    });
    this.child.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`,
    );
    const { tools } = (await this.call('tools/list', {})) as {
      tools: { name: string }[];
    };
    this.tool =
      tools.find((tool) => tool.name.endsWith('operation_run'))?.name ?? '';
    if (!this.tool) throw new Error('Argo offers no operation_run tool');
  }

  async operation(id: string, params: unknown): Promise<void> {
    const result = await this.call('tools/call', {
      name: this.tool,
      arguments: { id, params, wait: true },
    });
    if (result['error'] || result['isError'])
      throw new Error(`${id}: ${JSON.stringify(result).slice(0, 300)}`);
  }

  close(): void {
    this.child.kill();
  }
}

async function ios(
  udid: string,
  bundle: string,
  session: string,
): Promise<Result> {
  const app = resolve(bundle);
  const id = run('plutil', [
    '-extract',
    'CFBundleIdentifier',
    'raw',
    join(app, 'Info.plist'),
  ]).trim();
  const name = run('plutil', [
    '-extract',
    'CFBundleExecutable',
    'raw',
    join(app, 'Info.plist'),
  ]).trim();
  const margins = systemRows;
  const home = join(scratch, 'ios-home');
  const argo = new Argo();
  const simctl = (...words: string[]): string =>
    run('xcrun', ['simctl', ...words]);

  let phone: IosPhone | undefined;
  let points: { forward: Pair; back: Pair } | undefined;
  const ours: Side = {
    name: 'ios-ours',
    margins,
    async start() {
      // A new home each time, so the app starts unpaired as the reinstalled one does.
      rmSync(home, { recursive: true, force: true });
      mkdirSync(home, { recursive: true });
      phone = await IosPhone.launch(join(app, name), home);
    },
    picture: (path) =>
      phone?.picture(path) ?? Promise.reject(new Error('not started')),
    async forward() {
      if (!phone) throw new Error('not started');
      points ??= {
        forward: await phone.place('Enter code instead', 30),
        back: [0, 0],
      };
      await phone.touch(points.forward, points.forward, 0.06);
      if (points.back[0] === 0)
        points.back = await phone.place('Scan instead', 30);
    },
    async back() {
      if (!phone || !points) throw new Error('not started');
      await phone.touch(points.back, points.back, 0.06);
    },
    async stop() {
      await phone?.close();
      phone = undefined;
    },
    memory: () => resident([process.pid], [argo.pid], false),
  };

  const device = run('pgrep', ['-f', `launchd_sim .*${udid}`])
    .trim()
    .split('\n')
    .map(Number);
  // Where the two controls are on the real screen, as shares of it; found from its screenshots.
  const [width, height] = iosScreen;
  const real: Side = {
    name: 'ios-real',
    margins,
    async start() {
      simctl('launch', udid, id);
      await Promise.resolve();
    },
    async picture(path) {
      simctl('io', udid, 'screenshot', '--type=png', path);
      await Promise.resolve();
    },
    forward: () =>
      argo.operation('simulator.tap', {
        sessionId: session,
        x: 201 / width,
        y: 775 / height,
      }),
    back: () =>
      argo.operation('simulator.tap', {
        sessionId: session,
        x: 201 / width,
        y: 556 / height,
      }),
    async stop() {
      try {
        simctl('terminate', udid, id);
      } catch {
        // Not running.
      }
      await Promise.resolve();
    },
    memory: () => resident(device),
  };
  try {
    await argo.open();
    simctl('uninstall', udid, id);
    simctl('install', udid, app);
    const result: Result = {
      real: await measure(real, 5, 12),
      ours: await measure(ours, 5, 12),
    };
    simctl('uninstall', udid, id);
    return result;
  } finally {
    await ours.stop();
    await closeCompositor();
    argo.close();
  }
}

async function android(
  avd: string,
  port: string,
  apk: string,
): Promise<Result> {
  const sdk = join(homedir(), 'Library', 'Android', 'sdk');
  const serial = `emulator-${port}`;
  const adb = (...words: string[]): string =>
    run(join(sdk, 'platform-tools', 'adb'), ['-s', serial, ...words]);
  const badge = run('bash', [
    '-c',
    `ls "${sdk}"/build-tools/*/aapt2 | tail -1`,
  ]).trim();
  const id =
    /package: name='([^']+)'/.exec(
      run(badge, ['dump', 'badging', resolve(apk)]),
    )?.[1] ?? '';
  if (!id) throw new Error('no package name in the APK');

  // Where a control with this text is on the emulator's screen.
  const place = (text: string): Pair => {
    adb('shell', 'uiautomator', 'dump', '/sdcard/window.xml');
    const xml = adb('exec-out', 'cat', '/sdcard/window.xml');
    const found = new RegExp(
      `(?:text|content-desc)="${text}"[^>]*bounds="\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]"`,
    ).exec(xml);
    if (!found) throw new Error(`the emulator shows no ${text}`);
    const [left, top, right, bottom] = found.slice(1).map(Number) as [
      number,
      number,
      number,
      number,
    ];
    return [(left + right) / 2, (top + bottom) / 2];
  };
  let emulator: ReturnType<typeof spawn> | undefined;
  const boot = async (): Promise<number> => {
    const began = performance.now();
    emulator = spawn(
      join(sdk, 'emulator', 'emulator'),
      ['-avd', avd, '-port', port, '-no-window', '-no-snapshot', '-no-audio'],
      { stdio: 'ignore' },
    );
    for (;;) {
      await sleep(500);
      try {
        if (adb('shell', 'getprop', 'sys.boot_completed').trim() === '1')
          return performance.now() - began;
      } catch {
        // Not on adb yet.
      }
      if (performance.now() - began > 600_000)
        throw new Error('the emulator did not boot');
    }
  };
  const shutdown = async (): Promise<void> => {
    if (!emulator || emulator.exitCode !== null) return;
    const gone = new Promise((done) => emulator?.once('exit', done));
    adb('emu', 'kill');
    await gone;
    emulator = undefined;
  };

  let points: { forward: Pair; back: Pair } | undefined;
  let activity = '';
  /** Waits until the booted device can list the app: its package service starts after boot completes. */
  const installed = async (): Promise<void> => {
    for (let tries = 0; tries < 120; tries++) {
      try {
        if (adb('shell', 'pm', 'path', id).includes('package:')) return;
      } catch {
        // The package service is not up yet.
      }
      await sleep(1000);
    }
    throw new Error(`the emulator never listed ${id}`);
  };
  const real: Side = {
    name: 'android-real',
    margins: { top: 120, bottom: 120 },
    async start() {
      activity ||=
        adb('shell', 'cmd', 'package', 'resolve-activity', '--brief', id)
          .trim()
          .split('\n')
          .pop() ?? '';
      adb('shell', 'am', 'start', '-n', activity);
      await Promise.resolve();
    },
    async picture(path) {
      writeFileSync(
        path,
        execFileSync(
          join(sdk, 'platform-tools', 'adb'),
          ['-s', serial, 'exec-out', 'screencap', '-p'],
          { maxBuffer: 1 << 28 },
        ),
      );
      await Promise.resolve();
    },
    async forward() {
      points ??= { forward: place('Enter code instead'), back: [0, 0] };
      adb(
        'shell',
        'input',
        'tap',
        String(points.forward[0]),
        String(points.forward[1]),
      );
      if (points.back[0] === 0) {
        await sleep(3000);
        points.back = place('Scan instead');
      }
    },
    async back() {
      if (!points) throw new Error('not started');
      adb(
        'shell',
        'input',
        'tap',
        String(points.back[0]),
        String(points.back[1]),
      );
      await Promise.resolve();
    },
    async stop() {
      adb('shell', 'am', 'force-stop', id);
      await Promise.resolve();
    },
    memory: () => resident([emulator?.pid ?? -1]),
  };

  let phone: AndroidPhone | undefined;
  let taps: { forward: Pair; back: Pair } | undefined;
  process.env['PROBE_FIRST_SCREEN'] = '1';
  const ours: Side = {
    name: 'android-ours',
    margins: { top: 48, bottom: 48 },
    async start() {
      phone = await AndroidPhone.launch({
        log: join(scratch, 'android-host.log'),
      });
    },
    picture: (path) =>
      phone?.picture(path) ?? Promise.reject(new Error('not started')),
    async forward() {
      if (!phone) throw new Error('not started');
      taps ??= {
        forward: centre(await phone.find('button.enter-code-instead', 30)),
        back: [0, 0],
      };
      await phone.touch(taps.forward, taps.forward, 0.06);
      if (taps.back[0] === 0)
        taps.back = centre(await phone.find('button.scan-instead', 30));
    },
    async back() {
      if (!phone || !taps) throw new Error('not started');
      await phone.touch(taps.back, taps.back, 0.06);
    },
    async stop() {
      await phone?.close();
      phone = undefined;
    },
    memory: () => resident([process.pid], [emulator?.pid ?? -1], false),
  };
  try {
    // Time a boot with the app already installed. A new device gets it first, and boots again.
    let booted = await boot();
    await sleep(5000);
    if (!adb('shell', 'pm', 'list', 'packages', id).includes(id)) {
      adb('install', '-r', resolve(apk));
      await installed();
      adb('shell', 'sync');
      await shutdown();
      booted = await boot();
      await installed();
    }
    // One untimed launch, so the first timed one is not the app's first run after install.
    await real.start();
    await sleep(15_000);
    await real.stop();
    const measured = await measure(real, 5, 12);
    const own = await measure(ours, 5, 12);
    return { real: { ...measured, bootMs: Math.round(booted) }, ours: own };
  } finally {
    await ours.stop();
    await shutdown().catch(() => undefined);
  }
}

const [platform, one = '', two = '', three = ''] = process.argv.slice(2);
const before = loadavg()[0];
const result =
  platform === 'ios'
    ? await ios(one, two, three)
    : await android(one, two, three);
const report = {
  platform,
  at: new Date().toISOString(),
  load: {
    before: Number(before?.toFixed(1)),
    after: Number(loadavg()[0]?.toFixed(1)),
  },
  ...result,
};
writeFileSync(
  join(here, '.local', `measure-${platform}.json`),
  `${JSON.stringify(report, null, 2)}\n`,
);
console.log(JSON.stringify(report, null, 2));
