// Runs an iOS app on the host in ios-layout: finds the installed iOS Simulator runtime, starts the
// app's own Simulator build with the host inserted, and speaks to it. No device is booted.
import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { mkdirSync, openSync, readFileSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

import { centre, type Control, type Pair, type Phone, pick, type Report } from "./protocol.mts";

const here = dirname(fileURLToPath(import.meta.url));

/** Where build.sh puts the host, and where pictures go by default. */
export const out = join(here, ".local", "ios-layout");

/** The phone's screen in points, as `Device` in Server.swift has it. */
export const screen: Pair = [402, 874];
const scale = 3;

/** The status bar and home bar rows, in pixels, which belong to the system and are not compared. */
export const systemRows = { top: 186, bottom: 102 };

type Runtime = { identifier: string; version: string; root: string; device: string; model: string };

type Listed = {
  identifier: string;
  version: string;
  platform?: string;
  isAvailable: boolean;
  runtimeRoot: string;
  supportedDeviceTypes: { name: string; bundlePath: string }[];
};

function newestFirst(one: Listed, other: Listed): number {
  return other.version.localeCompare(one.version, undefined, { numeric: true });
}

/**
 * The iOS runtime to run on: the newest one installed that knows the phone, or the one whose
 * version or identifier PHONE_RUNTIME names. PHONE_DEVICE names another phone than iPhone 18 Pro;
 * `Device` in Server.swift must then hold that phone's numbers.
 */
export function runtime(): Runtime {
  const phone = process.env["PHONE_DEVICE"] ?? "iPhone 18 Pro";
  const wanted = process.env["PHONE_RUNTIME"];
  const listed = JSON.parse(execFileSync("xcrun", ["simctl", "list", "runtimes", "-j"], { encoding: "utf8" })) as {
    runtimes: Listed[];
  };
  const usable = listed.runtimes
    .filter((item) => item.isAvailable && (item.platform ?? "iOS") === "iOS")
    .filter((item) => !wanted || item.version === wanted || item.identifier === wanted)
    .sort(newestFirst);
  for (const item of usable) {
    const device = item.supportedDeviceTypes.find((type) => type.name === phone);
    if (!device) continue;
    const profile = join(device.bundlePath, "Contents", "Resources", "profile.plist");
    const model = execFileSync("plutil", ["-extract", "modelIdentifier", "raw", profile], { encoding: "utf8" }).trim();
    return { identifier: item.identifier, version: item.version, root: item.runtimeRoot, device: device.bundlePath, model };
  }
  const found = listed.runtimes.map((item) => `${item.identifier}${item.isAvailable ? "" : " (unavailable)"}`).join(", ");
  throw new Error(`no installed iOS runtime${wanted ? ` ${wanted}` : ""} has ${phone}. Installed: ${found || "none"}`);
}

/** What the Simulator's launcher sets for a process, pointed at a home folder of its own. */
export function environment(home: string, chosen: Runtime = runtime()): Record<string, string> {
  for (const name of ["Library/Caches", "Library/Application Support", "Documents", "tmp"]) {
    mkdirSync(join(home, name), { recursive: true });
  }
  return {
    DYLD_ROOT_PATH: chosen.root,
    SIMULATOR_ROOT: chosen.root,
    IPHONE_SIMULATOR_ROOT: chosen.root,
    SIMULATOR_RUNTIME_VERSION: chosen.version,
    SIMULATOR_MODEL_IDENTIFIER: chosen.model,
    SIMULATOR_CAPABILITIES: join(chosen.device, "Contents", "Resources", "capabilities.plist"),
    SIMULATOR_SHARED_RESOURCES_DIRECTORY: home,
    HOME: home,
    CFFIXED_USER_HOME: home,
    TMPDIR: join(home, "tmp"),
    PATH: process.env["PATH"] ?? "",
  };
}

/** A process that takes one JSON line and gives one JSON line back, in order. */
class Lines {
  readonly process: ChildProcess;
  private readonly waiting: { resolve: (value: Record<string, unknown>) => void; reject: (error: Error) => void }[] = [];
  private ended: Error | undefined;

  constructor(command: string, words: string[], options: { env?: Record<string, string>; cwd?: string; log?: string }) {
    const errors = options.log ? openSync(options.log, "w") : "ignore";
    this.process = spawn(command, words, { env: options.env, cwd: options.cwd, stdio: ["pipe", "pipe", errors] });
    if (!this.process.stdout) throw new Error("no output pipe");
    createInterface({ input: this.process.stdout }).on("line", (line) => {
      // The app may print lines of its own; an answer is a JSON object.
      if (line.startsWith("{")) this.waiting.shift()?.resolve(JSON.parse(line) as Record<string, unknown>);
    });
    this.process.on("exit", (code, signal) => {
      this.ended = new Error(`${command} ended with ${signal ?? code}`);
      for (const waiter of this.waiting.splice(0)) waiter.reject(this.ended);
    });
  }

  /** The next answer. Call with no order to wait for a line the process sends unasked. */
  ask(order?: Record<string, unknown>): Promise<Record<string, unknown>> {
    if (this.ended) return Promise.reject(this.ended);
    return new Promise((resolve, reject) => {
      this.waiting.push({ resolve, reject });
      if (order) this.process.stdin?.write(`${JSON.stringify(order)}\n`);
    });
  }

  async close(): Promise<void> {
    if (this.ended) return;
    const gone = new Promise((done) => this.process.once("exit", done));
    this.process.stdin?.end();
    const timer = setTimeout(() => this.process.kill("SIGKILL"), 20_000);
    await gone;
    clearTimeout(timer);
  }
}

let compositor: Lines | undefined;

/** Draws layer archives to a PNG with the Mac's Core Animation. One process serves every picture. */
export async function composite(picture: string, layers: string[]): Promise<void> {
  compositor ??= new Lines(join(out, "composite"), [], {
    env: { PHONE_PIXELS: `${screen[0] * scale} ${screen[1] * scale} ${scale}`, PATH: process.env["PATH"] ?? "" },
  });
  const answer = await compositor.ask({ picture, layers });
  if (answer["error"]) throw new Error(`composite: ${String(answer["error"])}`);
}

export async function closeCompositor(): Promise<void> {
  await compositor?.close();
  compositor = undefined;
}

const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

/** One app running on the iOS host. */
export class IosPhone implements Phone {
  private readonly scratch: string;
  private readonly host: Lines;

  private constructor(host: Lines, home: string) {
    this.host = host;
    this.scratch = join(home, "tmp", "settle");
  }

  /** Starts the app at a path to its executable, with its files under `home`. */
  static async launch(app: string, home: string, link?: string): Promise<IosPhone> {
    const folder = resolve(home);
    const env = { ...environment(folder), DYLD_INSERT_LIBRARIES: join(out, "libPhone.dylib") };
    if (link) Object.assign(env, { PHONE_LINK: link });
    const host = new Lines(resolve(app), [], { env, cwd: folder, log: join(folder, "log.txt") });
    await host.ask();
    return new IosPhone(host, folder);
  }

  async controls(): Promise<Control[]> {
    return (await this.host.ask({ controls: true }))["controls"] as Control[];
  }

  async find(name: string, timeoutSeconds = 20): Promise<Control> {
    const end = Date.now() + timeoutSeconds * 1000;
    for (;;) {
      const found = pick(await this.controls(), name, screen);
      if (found) return found;
      if (Date.now() > end) throw new Error(`no control named ${name}`);
      await sleep(100);
    }
  }

  /** The middle of a control, once it has stopped moving. */
  async place(name: string, timeoutSeconds = 20): Promise<Pair> {
    await this.find(name, timeoutSeconds);
    await this.settle(this.scratch);
    return centre(await this.find(name, timeoutSeconds));
  }

  async touch(from: Pair, to: Pair, seconds: number): Promise<void> {
    await this.host.ask({ from, to, seconds });
  }

  async type(text: string): Promise<void> {
    const answer = await this.host.ask({ type: text });
    if (!answer["ok"]) throw new Error("no text field is in focus");
  }

  async open(link: string): Promise<void> {
    await this.host.ask({ open: link });
  }

  /** Waits until the screen stands still: nothing animates and three archives in a row match. */
  async settle(prefix: string, timeoutSeconds = 5): Promise<string[]> {
    const end = Date.now() + timeoutSeconds * 1000;
    let last: Buffer[] | undefined;
    let same = 0;
    for (;;) {
      const answer = await this.host.ask({ layers: prefix });
      const files = answer["layers"] as string[];
      const now = files.map((file) => readFileSync(file));
      const still = !answer["moving"] && last?.length === now.length && now.every((data, index) => last?.[index]?.equals(data));
      same = still ? same + 1 : 0;
      if (same === 2 || Date.now() > end) return files;
      last = now;
      await sleep(100);
    }
  }

  async picture(path: string): Promise<void> {
    await composite(resolve(path), await this.settle(resolve(path)));
  }

  async close(): Promise<void> {
    await this.host.close();
  }
}

function run(command: string, words: string[], env: Record<string, string>, seconds: number): Promise<string> {
  return new Promise((done, fail) => {
    const child = spawn(command, words, { env, stdio: ["ignore", "pipe", "pipe"] });
    let said = "";
    const timer = setTimeout(() => child.kill("SIGKILL"), seconds * 1000);
    child.stdout.on("data", (data: Buffer) => (said += data.toString()));
    child.stderr.resume();
    child.on("exit", (code, signal) => {
      clearTimeout(timer);
      if (code === 0 || said) done(said);
      else fail(new Error(`${command} ${words.join(" ")} ended with ${signal ?? code}`));
    });
  });
}

/** Which private names the host uses that the installed runtime does not have. */
export async function check(): Promise<Report> {
  const env = { ...environment(join(out, "home")), PHONE_CHECK: "1" };
  const said = await run(join(out, "Phone.app", "Phone"), ["list", "light", join(out, "check.caar")], env, 60);
  return JSON.parse(said.slice(said.lastIndexOf("{"))) as Report;
}

/** Draws one of the examples in Controls.swift on the host, to `<out>/<kind>-<scheme>.png`. */
export async function drawExample(kind: string, scheme: "light" | "dark"): Promise<string> {
  const picture = join(out, `${kind}-${scheme}.png`);
  const layers = `${picture}.caar`;
  const over = [0, 1, 2, 3].map((index) => `${layers}.over${index}`);
  for (const old of over) rmSync(old, { force: true });
  await run(join(out, "Phone.app", "Phone"), [kind, scheme, layers], environment(join(out, "home")), 60);
  const drawn = over.filter((file) => {
    try {
      return readFileSync(file).length > 0;
    } catch {
      return false;
    }
  });
  await composite(picture, [layers, ...drawn, `${layers}.bars`]);
  return picture;
}
