import {
  bundleDisplayName,
  bundleIdentifier,
  bundleUrlScheme,
  carriedResources,
  handoffActivityType,
  minimumSystemVersion,
} from './bundle-identity';

// What a built Argo.app declares about itself, read from the bundle.
export interface BundleFacts {
  bundleIdentifier: string | undefined;
  displayName: string | undefined;
  minimumSystemVersion: string | undefined;
  urlSchemes: readonly string[];
  activityTypes: readonly string[];
  resources: readonly string[];
}

interface Declared {
  key: string;
  found: string | undefined;
  wanted: string;
}

const declaredValues = (facts: BundleFacts): Declared[] => [
  {
    key: 'CFBundleIdentifier',
    found: facts.bundleIdentifier,
    wanted: bundleIdentifier,
  },
  {
    key: 'CFBundleDisplayName',
    found: facts.displayName,
    wanted: bundleDisplayName,
  },
  {
    key: 'LSMinimumSystemVersion',
    found: facts.minimumSystemVersion,
    wanted: minimumSystemVersion,
  },
];

const valueProblems = (facts: BundleFacts): string[] =>
  declaredValues(facts).flatMap(({ key, found, wanted }): string[] =>
    found === wanted ? [] : [`${key} is ${found}, not ${wanted}`],
  );

const schemeProblems = (facts: BundleFacts): string[] =>
  facts.urlSchemes.includes(bundleUrlScheme)
    ? []
    : [`CFBundleURLTypes declares no ${bundleUrlScheme} scheme`];

const activityProblems = (facts: BundleFacts): string[] =>
  facts.activityTypes.includes(handoffActivityType)
    ? []
    : [`NSUserActivityTypes does not declare ${handoffActivityType}`];

const resourceProblems = (facts: BundleFacts): string[] =>
  carriedResources.flatMap((resource): string[] =>
    facts.resources.includes(resource)
      ? []
      : [`Contents/Resources is missing ${resource}`],
  );

// Everything wrong with a built bundle, as plain sentences; an empty list means it is Argo.app.
export const bundleProblems = (facts: BundleFacts): string[] => [
  ...valueProblems(facts),
  ...schemeProblems(facts),
  ...activityProblems(facts),
  ...resourceProblems(facts),
];
