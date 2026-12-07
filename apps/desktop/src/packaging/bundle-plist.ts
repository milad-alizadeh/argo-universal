import { z } from 'zod';
import type { BundleFacts } from './bundle-check';

// What a bundle's Info.plist says, as the facts the check judges. `plutil` hands the plist over as JSON.

const UrlType = z.object({
  CFBundleURLSchemes: z.array(z.string()).default([]),
});

const InfoPlist = z.object({
  CFBundleIdentifier: z.string().optional(),
  CFBundleDisplayName: z.string().optional(),
  LSMinimumSystemVersion: z.string().optional(),
  NSMicrophoneUsageDescription: z.string().optional(),
  CFBundleURLTypes: z.array(UrlType).default([]),
  NSUserActivityTypes: z.array(z.string()).default([]),
});

export function plistFacts(
  json: string,
  resources: readonly string[],
): BundleFacts {
  const plist = InfoPlist.parse(JSON.parse(json));

  return {
    bundleIdentifier: plist.CFBundleIdentifier,
    displayName: plist.CFBundleDisplayName,
    minimumSystemVersion: plist.LSMinimumSystemVersion,
    microphoneUsage: plist.NSMicrophoneUsageDescription,
    urlSchemes: plist.CFBundleURLTypes.flatMap(
      (type): string[] => type.CFBundleURLSchemes,
    ),
    activityTypes: plist.NSUserActivityTypes,
    resources,
  };
}
