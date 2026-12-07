import {
  bundleDisplayName,
  bundleIdentifier,
  bundleUrlScheme,
  carriedResources,
  handoffActivityType,
  microphoneUsage,
  minimumSystemVersion,
} from './bundle-identity';

// What a built Argo.app declares about itself, read from the bundle.
export interface BundleFacts {
  bundleIdentifier: string | undefined;
  displayName: string | undefined;
  minimumSystemVersion: string | undefined;
  microphoneUsage: string | undefined;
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
  {
    key: 'NSMicrophoneUsageDescription',
    found: facts.microphoneUsage,
    wanted: microphoneUsage,
  },
];

const valueProblems = (facts: BundleFacts): string[] =>
  declaredValues(facts).flatMap(({ key, found, wanted }): string[] =>
    found === wanted ? [] : [`${key} is ${found}, not ${wanted}`],
  );

// The problem a list of declarations leaves behind when it is missing one of them.
const absent = (
  declared: readonly string[],
  wanted: string,
  problem: string,
): string[] => (declared.includes(wanted) ? [] : [problem]);

const schemeProblems = (facts: BundleFacts): string[] =>
  absent(
    facts.urlSchemes,
    bundleUrlScheme,
    `CFBundleURLTypes declares no ${bundleUrlScheme} scheme`,
  );

const activityProblems = (facts: BundleFacts): string[] =>
  absent(
    facts.activityTypes,
    handoffActivityType,
    `NSUserActivityTypes does not declare ${handoffActivityType}`,
  );

const resourceProblems = (facts: BundleFacts): string[] =>
  carriedResources.flatMap((resource): string[] =>
    absent(
      facts.resources,
      resource,
      `Contents/Resources is missing ${resource}`,
    ),
  );

// Everything wrong with a built bundle, as plain sentences; an empty list means it is Argo.app.
export const bundleProblems = (facts: BundleFacts): string[] => [
  ...valueProblems(facts),
  ...schemeProblems(facts),
  ...activityProblems(facts),
  ...resourceProblems(facts),
];
