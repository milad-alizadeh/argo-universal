import { expect, it } from 'vitest';
import { bundleIdFromProject } from './ios-bundle-id';

// The build settings of one configuration, laid out as Xcode writes them.
const configuration = (name: string, settings: string[]): string =>
  [
    `\t\tAAAA /* ${name} */ = {`,
    '\t\t\tisa = XCBuildConfiguration;',
    '\t\t\tbuildSettings = {',
    ...settings.map((line) => `\t\t\t\t${line}`),
    '\t\t\t};',
    `\t\t\tname = ${name};`,
    '\t\t};',
  ].join('\n');

const shopId = 'PRODUCT_BUNDLE_IDENTIFIER = com.example.shop;';

const shopName = 'PRODUCT_NAME = Shop;';

const shopBundle = 'com.example.shop';

const project = (...configurations: string[]): string =>
  [
    '/* Begin XCBuildConfiguration section */',
    ...configurations,
    '/* End XCBuildConfiguration section */',
  ].join('\n');

it('expands the product name the way the community template writes it', () => {
  const text = project(
    configuration('Debug', [
      'INFOPLIST_FILE = QaBare/Info.plist;',
      'OTHER_LDFLAGS = (',
      '"${inherited}",',
      ');',
      'PRODUCT_BUNDLE_IDENTIFIER = "org.reactjs.native.example.$(PRODUCT_NAME:rfc1034identifier)";',
      'PRODUCT_NAME = QaBare;',
    ]),
    configuration('Release', ['PRODUCT_BUNDLE_IDENTIFIER = "dev.release";']),
  );

  expect(bundleIdFromProject(text, 'QaBare')).toBe(
    'org.reactjs.native.example.QaBare',
  );
});

it('reads a literal bundle id', () => {
  const text = project(configuration('Debug', [shopId, shopName]));

  expect(bundleIdFromProject(text, 'Shop')).toBe(shopBundle);
});

it('leaves out the test target', () => {
  const text = project(
    configuration('Debug', [shopId, shopName]),
    configuration('Debug', [
      'BUNDLE_LOADER = "$(TEST_HOST)";',
      'PRODUCT_BUNDLE_IDENTIFIER = com.example.shopTests;',
      'TEST_HOST = "$(BUILT_PRODUCTS_DIR)/Shop.app/Shop";',
    ]),
  );

  expect(bundleIdFromProject(text, 'Shop')).toBe(shopBundle);
});

it('names no app when the bundle id is built from a setting it cannot expand', () => {
  const text = project(
    configuration('Debug', [
      'PRODUCT_BUNDLE_IDENTIFIER = "$(APP_ID)";',
      shopName,
    ]),
  );

  expect(bundleIdFromProject(text, 'Shop')).toBeUndefined();
});

it('names no app when several targets could be it and none matches the project’s name', () => {
  const text = project(
    configuration('Debug', ['PRODUCT_BUNDLE_IDENTIFIER = com.example.a;']),
    configuration('Debug', ['PRODUCT_BUNDLE_IDENTIFIER = com.example.b;']),
  );

  expect(bundleIdFromProject(text, 'Shop')).toBeUndefined();
});

it('picks the target named like the project when several could be it', () => {
  const text = project(
    configuration('Debug', [
      'PRODUCT_BUNDLE_IDENTIFIER = com.example.shop.widget;',
      'PRODUCT_NAME = Widget;',
    ]),
    configuration('Debug', [shopId, shopName]),
  );

  expect(bundleIdFromProject(text, 'Shop')).toBe(shopBundle);
});

it('names no app for a bundle id that could read as an option', () => {
  const text = project(
    configuration('Debug', ['PRODUCT_BUNDLE_IDENTIFIER = "--erase-all.x";']),
  );

  expect(bundleIdFromProject(text, 'Shop')).toBeUndefined();
});

const releaseOf = (settings: string[]): string =>
  configuration('Release', settings);

const testSettings = [
  'BUNDLE_LOADER = "$(TEST_HOST)";',
  'PRODUCT_BUNDLE_IDENTIFIER = com.example.shopTests;',
  'TEST_HOST = "$(BUILT_PRODUCTS_DIR)/Shop.app/Shop";',
];

const releaseOnly = ['PRODUCT_BUNDLE_IDENTIFIER = com.example.release;'];

it.each([
  {
    order: 'test Release, then the app Debug',
    blocks: [
      releaseOf(testSettings),
      configuration('Debug', [shopId, shopName]),
    ],
  },
  {
    order: 'app Release, test Debug, test Release, app Debug',
    blocks: [
      releaseOf(releaseOnly),
      configuration('Debug', testSettings),
      releaseOf(testSettings),
      configuration('Debug', [shopId, shopName]),
    ],
  },
  {
    order: 'test Debug, test Release, app Release, app Debug',
    blocks: [
      configuration('Debug', testSettings),
      releaseOf(testSettings),
      releaseOf(releaseOnly),
      configuration('Debug', [shopId, shopName]),
    ],
  },
])(
  'finds the app when Xcode interleaves configurations: $order',
  ({ blocks }) => {
    expect(bundleIdFromProject(project(...blocks), 'Shop')).toBe(shopBundle);
  },
);
