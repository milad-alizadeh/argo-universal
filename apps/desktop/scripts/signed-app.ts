import { execFileSync, spawnSync } from 'node:child_process';
import path from 'node:path';
import {
  appleHandoffActivityType,
  productCompatibility,
} from '@repo/contracts/product-identity';
import { z } from 'zod';
import { appleTeam } from './signing-identity';

export const bundleId = 'dev.argo.desktop';

// Argo runs on macOS 15 and later, the oldest system with SF Symbols 6.0 (ADR-0029).
export const minimumSystemVersion = '15.0';

const Info = z.record(z.string(), z.json().optional());

export interface AppFacts {
  // What `codesign -dv` says of the app.
  signature: string;
  info: z.infer<typeof Info>;
}

// What the app declares; a key that is missing or malformed declares nothing.
const Declared = z.object({
  NSUserActivityTypes: z.array(z.string()).catch([]),
  CFBundleURLTypes: z
    .array(z.object({ CFBundleURLSchemes: z.array(z.string()) }))
    .catch([]),
});

export function signedAppProblems({ signature, info }: AppFacts): string[] {
  const signed = new Set(signature.split('\n'));
  const declared = Declared.parse(info);

  const checks: [boolean, string][] = [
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
  ];

  return checks.flatMap(([holds, problem]) => (holds ? [] : [problem]));
}

export const infoPlist = (app: string): AppFacts['info'] =>
  Info.parse(
    JSON.parse(
      execFileSync(
        '/usr/bin/plutil',
        ['-convert', 'json', '-o', '-', path.join(app, 'Contents/Info.plist')],
        { encoding: 'utf8' },
      ),
    ),
  );

// `codesign` writes what it shows to stderr.
function codesign(args: string[]): string {
  const run = spawnSync('/usr/bin/codesign', args, { encoding: 'utf8' });

  if (run.status !== 0) throw new Error(`codesign failed: ${run.stderr}`);

  return run.stderr;
}

export function checkSignedApp(app: string): void {
  // Every sealed file, nested code and symbolic link is as it was signed.
  codesign(['--verify', '--deep', '--strict', app]);

  const problems = signedAppProblems({
    signature: codesign(['--display', '--verbose=2', app]),
    info: infoPlist(app),
  });

  if (problems.length > 0)
    throw new Error(`${app} is not as it should be. ${problems.join(' ')}`);
}
