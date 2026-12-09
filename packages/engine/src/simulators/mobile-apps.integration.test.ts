import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { RunStatusResult } from '@repo/contracts';
import { expect, it, onTestFinished } from 'vitest';
import { CheckoutAppFinder } from './checkout-apps';
import { mobileApps } from './mobile-apps';

const folder = async (): Promise<string> => {
  const path = await mkdtemp(join(tmpdir(), 'argo-mobile-apps-'));
  onTestFinished(() => rm(path, { recursive: true, force: true }));

  return path;
};

it('finds an Expo app from app.config.ts when app.json is missing', async () => {
  const path = await folder();
  const appRoot = join(path, 'apps', 'story');

  await mkdir(appRoot, { recursive: true });
  await writeFile(
    join(appRoot, 'app.config.ts'),
    `export default { name: 'Story', slug: 'story-slug', ios: { bundleIdentifier: 'com.example.story' } };`,
  );
  await writeFile(
    join(appRoot, 'package.json'),
    JSON.stringify({
      dependencies: { expo: '*', 'expo-dev-client': '*' },
    }),
  );
  await mkdir(join(path, '.argo'), { recursive: true });
  await writeFile(
    join(path, '.argo', 'run.json'),
    JSON.stringify({
      configurations: [
        {
          name: 'rn',
          command: 'expo start --dev-client',
          app: { kind: 'expo', root: 'apps/story' },
        },
      ],
    }),
  );

  const apps = await mobileApps(path);

  expect(apps).toMatchObject([
    {
      kind: 'expo',
      bundleId: 'com.example.story',
      slug: 'story-slug',
      devClient: true,
    },
  ]);

  const finder = new CheckoutAppFinder({
    view: {
      status: async (): Promise<RunStatusResult> => ({ configurations: [] }),
    },
  });

  const checkout = { projectId: 'p', checkoutPath: path };

  await expect(finder.find(checkout)).resolves.toMatchObject({
    bundleId: 'com.example.story',
    build: 'metro',
  });
});

it('finds a Flutter app from pubspec.yaml and Runner.xcodeproj', async () => {
  const path = await folder();
  const appRoot = join(path, 'apps', 'mobile');

  await mkdir(join(appRoot, 'ios', 'Runner.xcodeproj'), { recursive: true });
  await writeFile(
    join(appRoot, 'pubspec.yaml'),
    'name: mobile\nenvironment:\n  sdk: flutter\n',
  );
  await writeFile(
    join(appRoot, 'ios', 'Runner.xcodeproj', 'project.pbxproj'),
    [
      '/* Begin XCBuildConfiguration section */',
      '\t\tAAAA /* Debug */ = {',
      '\t\t\tisa = XCBuildConfiguration;',
      '\t\t\tbuildSettings = {',
      '\t\t\t\tPRODUCT_BUNDLE_IDENTIFIER = com.example.flutter;',
      '\t\t\t\tPRODUCT_NAME = Runner;',
      '\t\t\t};',
      '\t\t\tname = Debug;',
      '\t\t};',
      '/* End XCBuildConfiguration section */',
    ].join('\n'),
  );

  const apps = await mobileApps(path);

  expect(apps).toMatchObject([
    { kind: 'flutter', bundleId: 'com.example.flutter', devClient: true },
  ]);
});
