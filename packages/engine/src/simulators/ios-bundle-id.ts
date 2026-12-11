// Reverse-DNS characters only, so a bundle id can never read as an option to `simctl launch`.
export const bundleIdPattern =
  /^[A-Za-z0-9][A-Za-z0-9-]*(?:\.[A-Za-z0-9-]+)+$/u;

// Each build configuration as a whole, as Xcode lays out a project file with tabs; Xcode sorts them by id, so they interleave.
const configurations =
  /^\t\t[A-Za-z0-9]+ (?:\/\*[^\n]*?\*\/ )?= \{\n\t\t\tisa = XCBuildConfiguration;\n([\s\S]*?)\n\t\t\};$/gmu;

const debugBuildSettings = /^\t{3}name = Debug;$/mu;

const settingsBlock = /buildSettings = \{\n([\s\S]*?)\n\t{3}\};/u;

type Settings = Map<string, string>;

function settingsOf(block: string): Settings {
  const settings: Settings = new Map();

  for (const [, key, quoted, bare] of block.matchAll(
    /^\t{4}([A-Z_0-9]+) = (?:"([^"\n]*)"|([^;\n(]+));$/gmu,
  ))
    if (key !== undefined) settings.set(key, quoted ?? bare ?? '');

  return settings;
}

// What `$(PRODUCT_NAME:rfc1034identifier)` makes of a name.
const rfc1034 = (name: string): string =>
  name.replaceAll(/[^A-Za-z0-9.-]/gu, '-');

// A bundle id with the product name put in; a setting this cannot expand leaves it unresolved.
function expand(id: string, product: string | undefined): string | undefined {
  if (product === undefined && id.includes('PRODUCT_NAME')) return undefined;

  const text = id
    .replaceAll(
      /\$[({]PRODUCT_NAME:rfc1034identifier[)}]/gu,
      rfc1034(product ?? ''),
    )
    .replaceAll(/\$[({]PRODUCT_NAME[)}]/gu, product ?? '');

  return text.includes('$') ? undefined : text;
}

interface Target {
  bundleId: string | undefined;
  product: string | undefined;
}

const isTest = (settings: Settings): boolean =>
  settings.has('TEST_HOST') || settings.has('BUNDLE_LOADER');

function targetsOf(text: string): Target[] {
  return [...text.matchAll(configurations)].flatMap(([, block]) => {
    const whole = block ?? '';

    if (!debugBuildSettings.test(whole)) return [];

    const settings = settingsOf(settingsBlock.exec(whole)?.[1] ?? '');
    const id = settings.get('PRODUCT_BUNDLE_IDENTIFIER');

    if (id === undefined || isTest(settings)) return [];

    const product = settings.get('PRODUCT_NAME');

    return [{ bundleId: expand(id, product), product }];
  });
}

/*
 * The bundle id of the app an Xcode project builds, read from its project file without running Xcode. The one target that is not
 * a test is the app; of several, the one named like the project. An id built from a setting this cannot expand names no app.
 */
export function bundleIdFromProject(
  text: string,
  projectName: string,
): string | undefined {
  const targets = targetsOf(text);
  const [only] = targets;

  const app =
    targets.length === 1
      ? only
      : targets.find(({ product }) => product === projectName);

  return app?.bundleId !== undefined && bundleIdPattern.test(app.bundleId)
    ? app.bundleId
    : undefined;
}
