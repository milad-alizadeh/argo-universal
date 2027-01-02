import { existsSync, readdirSync } from 'node:fs';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Readable } from 'node:stream';
import { createRejectionCounter } from '@repo/machine-log';
import { z } from 'zod';
import { type PipedProgram, startPiped } from './peach-process';

const answerTimeoutMs = 10_000;

const killAfterMs = 3_000;

// The page lays the phone out inside this window; the screen is drawn at its own size whatever the window's is.
const windowSize = '900,1300';

const testingApp = 'Google Chrome for Testing';

const installedChrome =
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

// The browsers Playwright keeps, which Peach downloads for its own headless simulators.
const playwrightBrowsers = (): string[] => {
  const folder = join(homedir(), 'Library', 'Caches', 'ms-playwright');

  if (!existsSync(folder)) return [];

  return readdirSync(folder)
    .filter((name) => /^chromium-\d+$/u.test(name))
    .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))
    .map((name) =>
      join(
        folder,
        name,
        `chrome-mac-${process.arch}`,
        `${testingApp}.app`,
        'Contents',
        'MacOS',
        testingApp,
      ),
    );
};

export const browserPath = (): string | undefined =>
  [...playwrightBrowsers(), installedChrome].find((path) => existsSync(path));

const Values = z.record(z.string(), z.json());

export type Values = z.infer<typeof Values>;

const Message = z.object({
  id: z.number().optional(),
  sessionId: z.string().optional(),
  method: z.string().optional(),
  params: Values.optional(),
  result: Values.optional(),
  error: z.object({ message: z.string() }).optional(),
});

type Message = z.infer<typeof Message>;

interface Waiting {
  resolve: (result: Values) => void;
  reject: (error: Error) => void;
}

export interface PageEvent {
  method: string;
  params: Values;
}

// Chrome DevTools commands and events for one page.
export interface DebugTarget {
  send: (method: string, params: Values) => Promise<Values>;
  // Hears the page's events until the connection ends.
  listen: (hear: (event: PageEvent) => void) => void;
  // Settles when the connection ended.
  closed: Promise<void>;
  // Ends the connection; the page stays.
  close: () => void;
}

const Targets = z.object({
  targetInfos: z.array(z.object({ targetId: z.string(), type: z.string() })),
});

const Attached = z.object({ sessionId: z.string() });

const rejections = createRejectionCounter('Peach browser');

// A message Argo does not recognise is reported and counted; the command it was for then times out.
function readMessage(text: string): Message | undefined {
  try {
    return Message.parse(JSON.parse(text));
  } catch (error) {
    rejections.report('unrecognised message', error);

    return undefined;
  }
}

const profilePrefix = 'argo-peach-';

const isRunning = (pid: number): boolean => {
  try {
    process.kill(pid, 0);

    return true;
  } catch (error) {
    // Another user's process answers with a refusal.
    return error instanceof Error && 'code' in error && error.code === 'EPERM';
  }
};

const removeProfile = (path: string): Promise<void> =>
  rm(path, { recursive: true, force: true, maxRetries: 3 }).catch(() => void 0);

// A profile of its own, named after this process. Those of a Server that died without closing its browsers go first.
async function newProfile(): Promise<string> {
  const named = new RegExp(`^${profilePrefix}(\\d+)-`, 'u');

  const left = (await readdir(tmpdir())).filter((name) => {
    const pid = named.exec(name)?.[1];

    return pid !== undefined && !isRunning(Number(pid));
  });

  await Promise.all(left.map((name) => removeProfile(join(tmpdir(), name))));

  return mkdtemp(join(tmpdir(), `${profilePrefix}${process.pid}-`));
}

const gone = (): Error => new Error('The Peach simulator closed.');

/*
 * A headless browser of Argo's own with one page open. It is driven over a pipe, so no other program on the Mac can reach it,
 * and it ends by itself when the pipe does: a Server that dies leaves no simulator behind.
 */
export class PeachBrowser {
  private next = 0;
  private running = true;
  private readonly waiting = new Map<number, Waiting>();
  private readonly listeners = new Map<string, (event: PageEvent) => void>();
  public readonly closed: Promise<void>;

  private constructor(
    private readonly program: PipedProgram,
    profile: string,
  ) {
    // Writing to a browser that just ended fails here; its end tells everyone who waits.
    program.input.on('error', () => {});
    program.output.on('error', () => {});
    this.read(program.output);

    this.closed = program.ended.then(async () => {
      this.end();
      await removeProfile(profile);
    });
  }

  public static async open(path: string, url: string): Promise<PeachBrowser> {
    const profile = await newProfile();

    return new PeachBrowser(
      startPiped(path, [
        '--headless=new',
        '--remote-debugging-pipe',
        `--user-data-dir=${profile}`,
        `--window-size=${windowSize}`,
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-sync',
        '--disable-extensions',
        '--mute-audio',
        // Without these, Chrome asks the person to unlock its keychain item.
        '--use-mock-keychain',
        '--password-store=basic',
        url,
      ]),
      profile,
    );
  }

  // Each caller gets a connection of its own to the page.
  public async page(): Promise<DebugTarget> {
    const { targetInfos } = Targets.parse(
      await this.send('Target.getTargets', {}),
    );

    const target = targetInfos.find(({ type }) => type === 'page');

    if (!target) throw new Error('The Peach simulator has no page.');

    const { sessionId } = Attached.parse(
      await this.send('Target.attachToTarget', {
        targetId: target.targetId,
        flatten: true,
      }),
    );

    const left = Promise.withResolvers<void>();

    return {
      send: (method, params) => this.send(method, params, sessionId),
      listen: (hear) => void this.listeners.set(sessionId, hear),
      closed: Promise.race([left.promise, this.closed]),
      close: () => {
        this.listeners.delete(sessionId);
        this.send('Target.detachFromTarget', { sessionId }).catch(() => {});
        left.resolve();
      },
    };
  }

  public async close(): Promise<void> {
    this.program.kill();

    const kill = setTimeout(() => this.program.kill('SIGKILL'), killAfterMs);

    await this.closed;
    clearTimeout(kill);
  }

  private end(): void {
    this.running = false;

    for (const { reject } of this.waiting.values()) reject(gone());

    this.waiting.clear();
  }

  private send(
    method: string,
    params: Values,
    sessionId?: string,
  ): Promise<Values> {
    if (!this.running) return Promise.reject(gone());

    this.next += 1;

    const id = this.next;

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiting.delete(id);
        reject(new Error('The Peach simulator did not answer.'));
      }, answerTimeoutMs);

      const settled =
        <Value>(settle: (value: Value) => void) =>
        (value: Value): void => {
          clearTimeout(timer);
          settle(value);
        };

      this.waiting.set(id, {
        resolve: settled(resolve),
        reject: settled(reject),
      });
      this.program.input.write(
        `${JSON.stringify({ id, method, params, sessionId })}\0`,
      );
    });
  }

  // Messages end with a zero byte, and one can arrive in several pieces.
  private read(output: Readable): void {
    let pieces: string[] = [];

    output.setEncoding('utf8');
    output.on('data', (text: string) => {
      const [first = '', ...others] = text.split('\0');

      pieces.push(first);

      for (const other of others) {
        this.receive(pieces.join(''));
        pieces = [other];
      }
    });
  }

  private receive(text: string): void {
    const message = readMessage(text);

    if (!message) return;

    const { id, sessionId, method, params = {}, result, error } = message;

    // The simulator is the page, so one that crashed is over and its browser ends with it.
    if (method === 'Inspector.targetCrashed') this.program.kill();

    if (id === undefined) {
      if (method !== undefined && sessionId !== undefined)
        this.listeners.get(sessionId)?.({ method, params });

      return;
    }

    const waiting = this.waiting.get(id);

    this.waiting.delete(id);

    if (error) waiting?.reject(new Error(error.message));
    else waiting?.resolve(result ?? {});
  }
}
