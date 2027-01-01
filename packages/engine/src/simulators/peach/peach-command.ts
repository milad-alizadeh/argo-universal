import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';
import { z } from 'zod';
import { shellEnvironment } from '../../agents';
import { PeachBrowser } from './peach-browser';
import { connectPage } from './peach-page';
import type { Peach, PeachSim } from './peach-ports';
import { runCommand } from './peach-process';

const deviceModel = 'iphone-16';

// An open loads Peach's whole runtime in a new browser, on a Mac that may be busy.
const openTimeoutMs = 120_000;

// The first open of an app compiles its native modules on this Mac, which takes minutes; later opens reuse them.
const openAppTimeoutMs = 900_000;

// Where Peach's installer puts its CLI, for a Server that starts without it on the PATH.
const installedPath = join(homedir(), '.local', 'bin', 'peach');

export const peachPath = (): string | undefined =>
  [
    process.env['ARGO_PEACH'],
    installedPath,
    ...(process.env['PATH'] ?? '')
      .split(delimiter)
      .map((folder: string) => join(folder, 'peach')),
  ].find((path) => path !== undefined && path !== '' && existsSync(path));

/*
 * Nothing Argo runs may stream a device to Peach's cloud, whatever the person's own setting is, and a shell's cloud session
 * must not redirect a command.
 */
const peachEnvironment = (identity: string): NodeJS.ProcessEnv => {
  const { PEACH_CLOUD_SESSION: _, ...environment } = process.env;

  return {
    ...environment,
    PEACH_CLI_IDENTITY: identity,
    PEACH_ALWAYS_STREAM: 'off',
    PEACH_HINTS: 'off',
    PEACH_UPDATE_CHECK: 'off',
  };
};

const ListedSims = z.array(
  z.object({ id: z.string(), readyState: z.string(), url: z.string() }),
);

// The link `--print-url` prints, on Peach's own service on this Mac. Peach names each open in it.
const printedLink = /http:\/\/\S*localhost:\d+\/\S*[?&]inspectOpen=[\w-]+\S*/u;

const openName = (url: string): string | null =>
  URL.canParse(url) ? new URL(url).searchParams.get('inspectOpen') : null;

const browserEnded = async (browser: PeachBrowser): Promise<never> => {
  await browser.closed;

  throw new Error('The browser for Peach closed while it started.');
};

const runningIn = (browser: PeachBrowser, sim: string): PeachSim => ({
  sim,
  connect: async () => connectPage(await browser.page()),
  closed: browser.closed,
  close: () => browser.close(),
});

// A simulator Peach prepared: the link that starts it, and when it answers from the browser that opened the link.
interface PreparedLink {
  url: string;
  connected: Promise<string>;
}

// Where the CLI and the browser are now; the person can install or remove either while the Server runs.
interface PeachPrograms {
  cli: () => string | undefined;
  browser: () => string | undefined;
}

const installed = (path: string | undefined, missing: string): string => {
  if (path === undefined) throw new Error(missing);

  return path;
};

interface CommandChoices {
  timeout?: number;
  signal?: AbortSignal;
  onOutput?: (printed: string) => void;
  environment?: Partial<NodeJS.ProcessEnv>;
}

/*
 * The person's installed and signed-in Peach CLI, run once per call as its docs describe. It runs in a folder of Argo's own, as
 * Peach keeps a selected simulator per folder and Argo must not change the one the person's project uses.
 */
export class PeachCommand implements Peach {
  private readonly folder: string;
  // Each running simulator's end, which ends what its CLI commands still do.
  private readonly ends = new Map<string, AbortSignal>();

  public constructor(
    home: string,
    private readonly identity: string,
    private readonly programs: PeachPrograms,
  ) {
    this.folder = join(home, 'simulator-backends', 'peach');
  }

  public installed(): boolean {
    return this.programs.cli() !== undefined;
  }

  /*
   * Peach prepares a simulator and prints a local link, and the simulator runs in whatever browser opens it. Argo opens it in a
   * headless browser of its own, because the page of the one Peach starts never draws, so it has no video to take.
   */
  public async open(signal: AbortSignal): Promise<PeachSim> {
    const path = installed(
      this.programs.browser(),
      'Peach needs Google Chrome on this Server Device to show its Simulator.',
    );

    const stopped = new AbortController();
    const wanted = AbortSignal.any([signal, stopped.signal]);
    const link = await this.link(wanted);
    const browser = await PeachBrowser.open(path, link.url);

    try {
      return await this.startedIn(browser, link, wanted);
    } catch (error) {
      stopped.abort();
      await browser.close();

      throw error;
    }
  }

  public async claim(sim: string): Promise<void> {
    await this.peach(['claim', sim]);
  }

  public async home(sim: string): Promise<void> {
    await this.peach(['shell', 'home', '0', '--sim', sim]);
  }

  public async openApp(sim: string, metroPort: number): Promise<void> {
    // Peach reads an Expo app's config with Node.js, which only the person's login shell is sure to find.
    const { PATH } = await shellEnvironment(this.folder);

    await this.peach(['open', String(metroPort), '--sim', sim, '--no-stream'], {
      timeout: openAppTimeoutMs,
      environment: { PATH },
      signal: this.ends.get(sim),
    });
  }

  private async startedIn(
    browser: PeachBrowser,
    { url, connected }: PreparedLink,
    wanted: AbortSignal,
  ): Promise<PeachSim> {
    await Promise.race([connected, browserEnded(browser)]);

    const sim = await this.simOf(url);

    wanted.throwIfAborted();
    this.endWith(browser, sim);

    return runningIn(browser, sim);
  }

  private endWith(browser: PeachBrowser, sim: string): void {
    const ended = new AbortController();

    this.ends.set(sim, ended.signal);
    void browser.closed.then(() => {
      this.ends.delete(sim);
      ended.abort();
    });
  }

  private async link(signal: AbortSignal): Promise<PreparedLink> {
    const link = Promise.withResolvers<string>();

    const connected = this.peach(
      [
        'open',
        '--new',
        '--ephemeral',
        '--no-stream',
        '--device',
        deviceModel,
        '--print-url',
      ],
      {
        timeout: openTimeoutMs,
        signal,
        onOutput: (printed) => {
          const [url] = printedLink.exec(printed) ?? [];

          // The link is whole once its line has ended.
          if (url !== undefined && printed.includes(`${url}\n`))
            link.resolve(url);
        },
      },
    );

    connected.then(
      () => link.reject(new Error('Peach gave no link to a simulator.')),
      link.reject,
    );

    return { url: await link.promise, connected };
  }

  private async simOf(url: string): Promise<string> {
    const name = openName(url);

    const listed = ListedSims.parse(
      JSON.parse(await this.peach(['list', '--json', '--all'])),
    );

    // Peach keeps listing a simulator for a while after it closed.
    const sim = listed.find(
      (one) => one.readyState !== 'closed' && openName(one.url) === name,
    );

    if (!sim) throw new Error('Peach did not open a simulator.');

    return sim.id;
  }

  private async peach(
    args: string[],
    { environment, ...options }: CommandChoices = {},
  ): Promise<string> {
    const path = installed(
      this.programs.cli(),
      'Peach is not installed on this Server Device.',
    );

    await mkdir(this.folder, { recursive: true, mode: 0o700 });

    return runCommand(path, args, {
      cwd: this.folder,
      env: { ...peachEnvironment(this.identity), ...environment },
      ...options,
    });
  }
}
