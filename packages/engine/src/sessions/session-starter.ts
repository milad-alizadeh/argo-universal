import { DevicePlatform } from '@repo/contracts';
import { z } from 'zod';
import type { ServerDeviceFacts } from '../system';
import type { SessionOrigin } from './prompt-sender';

// Who started a Session, kept on its row so every opening tells its Agent where it is (ADR-0053).
export const SessionStarter = z.discriminatedUnion('type', [
  // A person, through an App on this Device: the Server Device itself, or a Paired Device.
  z.strictObject({
    type: z.literal('device'),
    name: z.string(),
    platform: DevicePlatform,
    serverDevice: z.boolean(),
  }),
  /*
   * No person's Device: `cli` is the `argo` CLI with the Server's control token, on the Server Device;
   * `paired-server` an Operation a paired Server forwarded, which does not say which Device it came from.
   */
  z.strictObject({
    type: z.enum([
      'cli',
      'paired-server',
      'agent',
      'remote-agent',
      'schedule',
      'plugin',
    ]),
  }),
]);

export type SessionStarter = z.infer<typeof SessionStarter>;

export type StartingDevice = Extract<SessionStarter, { type: 'device' }>;

// A person's start names its Device on the origin; every other start is told by its sender.
export function sessionStarter(origin: SessionOrigin): SessionStarter | null {
  switch (origin.sender.type) {
    case 'user':
      return origin.startedFrom ?? null;
    // A handoff's new Session keeps the starter of the Session it continues.
    case 'session':
      return origin.startedFrom ?? { type: 'agent' };
    case 'remote-agent':
    case 'schedule':
    case 'plugin':
      return { type: origin.sender.type };
    default:
      return null;
  }
}

const kinds: Record<DevicePlatform, string> = {
  macos: 'a Mac',
  windows: 'a Windows PC',
  linux: 'a Linux computer',
  ios: 'an iPhone or iPad',
  android: 'an Android phone or tablet',
};

const shortKinds: Record<ServerDeviceFacts['platform'], string> = {
  macos: 'Mac',
  windows: 'PC',
  linux: 'computer',
};

const mayMove =
  'That is where the Session started; the person may move to another Device later.';

// Who started a Session that no person's Device started.
const unpersonal: Record<
  Exclude<SessionStarter['type'], 'device' | 'cli' | 'paired-server'>,
  string
> = {
  agent: 'Another Agent',
  'remote-agent': 'An Agent on a paired Server',
  schedule: 'A Schedule',
  plugin: 'A Plugin',
};

function startedFrom(
  server: ServerDeviceFacts,
  starter: SessionStarter,
): string {
  switch (starter.type) {
    case 'device':
      return starter.serverDevice
        ? `The person started this Session on that same ${shortKinds[server.platform]}. ${mayMove}`
        : `The person started this Session from "${starter.name}", ${kinds[starter.platform]}, not from the Server's computer. ${mayMove}`;
    case 'cli':
      return `This Session was started through the argo CLI on that same ${shortKinds[server.platform]}.`;
    case 'paired-server':
      return 'This Session was started through a paired Argo Server, which does not say which Device it came from.';
    default:
      return `${unpersonal[starter.type]} started this Session, so no person's Device started it.`;
  }
}

// The Devices section after the Argo instructions: the Server Device, then where the Session started, when Argo knows.
export function devicesMarkdown(
  server: ServerDeviceFacts,
  starter: SessionStarter | null,
): string {
  const host = `Argo's Server runs on "${server.name}", ${kinds[server.platform]}.`;
  const lines = starter ? `${host} ${startedFrom(server, starter)}` : host;

  return `## Devices\n\n${lines}`;
}
