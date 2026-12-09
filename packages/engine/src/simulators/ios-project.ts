import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { appFolders } from './workspace-folders';

const iosProject = (name: string): boolean =>
  name === 'Package.swift' ||
  (name.endsWith('.xcodeproj') && name !== 'Pods.xcodeproj') ||
  (name.endsWith('.xcworkspace') && name !== 'project.xcworkspace');

const holdsIosProject = async (folder: string): Promise<boolean> =>
  (await readdir(folder).catch(() => [])).some(iosProject);

// Whether the Checkout holds iOS work of any kind, a native Swift app included: an Xcode project, workspace or Swift package in an app folder or its `ios` folder.
export async function hasIosProject(checkoutPath: string): Promise<boolean> {
  const folders = await appFolders(checkoutPath);
  const places = folders.flatMap((folder) => [folder, join(folder, 'ios')]);
  const found = await Promise.all(places.map(holdsIosProject));

  return found.some(Boolean);
}
