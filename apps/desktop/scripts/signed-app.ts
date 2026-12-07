import { execFileSync, spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import path from 'node:path';
import {
  appleHandoffActivityType,
  productCompatibility,
  productName,
} from '@repo/contracts/product-identity';
import { z } from 'zod';
import { appleTeam } from './signing-identity';

export const bundleId = 'dev.argo.desktop';

export const appFile = `${productName}.app`;

// Argo runs on macOS 15 and later, the oldest system with SF Symbols 6.0 (ADR-0029).
export const minimumSystemVersion = '15.0';

const jit = 'com.apple.security.cs.allow-jit';

// What V8 needs to compile.
const rendererEntitlements = [jit];

// And the microphone a Conversation listens through, for the app and its plain helper.
export const appEntitlements = [jit, 'com.apple.security.device.audio-input'];

const Info = z.record(z.string(), z.json().optional());

interface SignedCode {
  // What `codesign -dv` says of it.
  signature: string;
  entitlements: z.infer<typeof Info>;
}

export interface AppFacts {
  info: z.infer<typeof Info>;
  app: SignedCode;
  helper: SignedCode;
  renderer: SignedCode;
}

// What the app declares; a key that is missing or malformed declares nothing.
const Declared = z.object({
  NSUserActivityTypes: z.array(z.string()).catch([]),
  CFBundleURLTypes: z
    .array(z.object({ CFBundleURLSchemes: z.array(z.string()) }))
    .catch([]),
});

type Check = [holds: boolean, problem: string];

// The flags `codesign -dv` names, as in `flags=0x10000(runtime)`.
const flags = /flags=0x[0-9a-f]+\(([^)]*)\)/;

const hardened = (signature: string): boolean =>
  flags.exec(signature)?.[1]?.split(',').includes('runtime') ?? false;

// Hardened, and granted these entitlements and no others.
function runtimeChecks(
  name: string,
  { signature, entitlements }: SignedCode,
  expected: readonly string[],
): Check[] {
  const granted = Object.keys(entitlements).filter(
    (key) => entitlements[key] === true,
  );

  return [
    [hardened(signature), `${name} runs without the hardened runtime.`],
    [
      granted.toSorted().join() === expected.toSorted().join(),
      `${name} is not entitled to exactly ${expected.join(', ')}.`,
    ],
  ];
}

export function signedAppProblems(facts: AppFacts): string[] {
  const { info, app, helper, renderer } = facts;
  const signed = new Set(app.signature.split('\n'));
  const declared = Declared.parse(info);

  const checks: Check[] = [
    [
      signed.has(`TeamIdentifier=${appleTeam}`),
      `It is not signed by team ${appleTeam}.`,
    ],
    [
      signed.has(`Identifier=${bundleId}`),
      `Its signature is not for ${bundleId}.`,
    ],
    [info.CFBundleIdentifier === bundleId, `Its bundle id is not ${bundleId}.`],
    [
      declared.NSUserActivityTypes.includes(appleHandoffActivityType),
      `NSUserActivityTypes does not name ${appleHandoffActivityType}.`,
    ],
    [
      declared.CFBundleURLTypes.some((type) =>
        type.CFBundleURLSchemes.includes(productCompatibility.linkScheme),
      ),
      `It does not open ${productCompatibility.linkScheme}:// links.`,
    ],
    [
      info.LSMinimumSystemVersion === minimumSystemVersion,
      `Its minimum system version is not ${minimumSystemVersion}.`,
    ],
    ...runtimeChecks('The app', app, appEntitlements),
    ...runtimeChecks('The helper', helper, appEntitlements),
    ...runtimeChecks('The Renderer helper', renderer, rendererEntitlements),
  ];

  return checks.flatMap(([holds, problem]) => (holds ? [] : [problem]));
}

// A property list, from a file or from what is piped in.
const plist = (file: string, input?: string): AppFacts['info'] =>
  Info.parse(
    JSON.parse(
      execFileSync('/usr/bin/plutil', ['-convert', 'json', '-o', '-', file], {
        encoding: 'utf8',
        input,
      }),
    ),
  );

export const infoPlist = (app: string): AppFacts['info'] =>
  plist(path.join(app, 'Contents/Info.plist'));

// `codesign` writes what it says of code to stderr, and its entitlements to stdout.
function codesign(args: string[]): { stdout: string; stderr: string } {
  const run = spawnSync('/usr/bin/codesign', args, { encoding: 'utf8' });

  if (run.status !== 0) throw new Error(`codesign failed: ${run.stderr}`);

  return run;
}

function signedCode(code: string): SignedCode {
  const entitlements = codesign([
    '--display',
    '--entitlements',
    '-',
    '--xml',
    code,
  ]).stdout;

  return {
    signature: codesign(['--display', '--verbose=2', code]).stderr,
    // Code without entitlements prints nothing.
    entitlements: entitlements ? plist('-', entitlements) : {},
  };
}

export function checkSignedApp(app: string): void {
  // Every sealed file, nested code and symbolic link is as it was signed.
  codesign(['--verify', '--deep', '--strict', app]);

  const helper = (name: string): SignedCode =>
    signedCode(path.join(app, 'Contents/Frameworks', `${name}.app`));

  const problems = signedAppProblems({
    info: infoPlist(app),
    app: signedCode(app),
    helper: helper(`${productName} Helper`),
    renderer: helper(`${productName} Helper (Renderer)`),
  });

  if (problems.length > 0)
    throw new Error(`${app} is not as it should be. ${problems.join(' ')}`);
}

// A build whose app fails the check leaves none behind to be installed by mistake.
export function keepAcceptedApp(
  app: string,
  check: (app: string) => void = checkSignedApp,
): void {
  try {
    check(app);
  } catch (error) {
    rmSync(app, { recursive: true, force: true });
    throw error;
  }
}
