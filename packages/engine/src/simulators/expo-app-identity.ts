import { basename } from 'node:path';
import { getConfig } from '@expo/config';
import { bundleIdPattern } from './ios-bundle-id';

// An Expo project's resolved iOS bundle id and slug, from app.json merged with app.config.*.
export interface ExpoAppIdentity {
  bundleId: string;
  slug: string;
}

export function expoAppIdentity(folder: string): ExpoAppIdentity | undefined {
  try {
    const { exp } = getConfig(folder, { skipSDKVersionRequirement: true });
    const bundleId = exp.ios?.bundleIdentifier;

    if (
      bundleId === undefined ||
      typeof bundleId !== 'string' ||
      !bundleIdPattern.test(bundleId)
    )
      return undefined;

    return { bundleId, slug: exp.slug ?? basename(folder) };
  } catch {
    return undefined;
  }
}
