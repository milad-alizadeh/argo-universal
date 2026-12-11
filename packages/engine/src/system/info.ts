import { execFileSync } from 'node:child_process';
import { hostname } from 'node:os';
import type { DevicePlatform, SystemInfo } from '@repo/contracts';
import type { KeepRunningDeps } from './keep-running';

export type SystemDeps = Pick<SystemInfo, 'version' | 'startedAt'> &
  KeepRunningDeps;

// macOS keeps the name people gave the computer apart from its network host name.
function readComputerName(): string {
  return macComputerName() || hostname().replace(/\.local$/, '');
}

function macComputerName(): string | undefined {
  if (process.platform !== 'darwin') return undefined;

  try {
    return execFileSync('/usr/sbin/scutil', ['--get', 'ComputerName'], {
      encoding: 'utf8',
    }).trim();
  } catch {
    return undefined;
  }
}

let computerName: string | undefined;

const serverDeviceName = (): string => (computerName ??= readComputerName());

export function serverPlatform(): Extract<
  DevicePlatform,
  'macos' | 'windows' | 'linux'
> {
  if (process.platform === 'darwin') return 'macos';

  return process.platform === 'win32' ? 'windows' : 'linux';
}

// What the Server Device is called and what kind of computer it is, as the Devices list and an Agent's Devices line say.
export type ServerDeviceFacts = {
  name: string;
  platform: ReturnType<typeof serverPlatform>;
};

export const serverDeviceFacts = (): ServerDeviceFacts => ({
  name: serverDeviceName(),
  platform: serverPlatform(),
});

export const readSystemInfo = (systemMetadata: SystemDeps): SystemInfo => ({
  version: systemMetadata.version,
  startedAt: systemMetadata.startedAt,
  pid: process.pid,
  name: serverDeviceName(),
});
