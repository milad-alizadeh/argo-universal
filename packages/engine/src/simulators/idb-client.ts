import { fileURLToPath } from 'node:url';
import * as grpc from '@grpc/grpc-js';
import { loadSync } from '@grpc/proto-loader';
import { z } from 'zod';
import { isKeyframe } from './h264';
import { keystrokesOf, shiftKeycode } from './hid-keys';
import type { DeviceFrame, DevicePoint } from './simulator-ports';

// The proto is idb's own at the v1.7.8 tag, the companion Homebrew ships (ADR-0070); main's has fields that binary rejects.
const definition = loadSync(
  fileURLToPath(new URL('./idb.proto', import.meta.url)),
  {
    keepCase: true,
    longs: Number,
    enums: String,
    defaults: false,
    oneofs: true,
  },
);

// A frame can hold a whole screen; the default limit is 4 MB.
const maxMessageBytes = 67_108_864;

const videoFps = 30;

const videoBitrate = 2_000_000;

const keyFrameSeconds = 1;

// A swipe moves in steps of this many points.
const swipeDelta = 10;

interface ScreenDimensions {
  width_points: number;
  height_points: number;
  width: number;
  height: number;
}

// The few calls Argo makes of idb_companion, over loopback to the one companion for one device.
export interface IdbClient {
  screen: () => Promise<ScreenDimensions>;
  openPrompt?: () => Promise<string | undefined>;
  // Points on the screen, not fractions.
  tap: (point: DevicePoint) => Promise<void>;
  swipe: (from: DevicePoint, to: DevicePoint, seconds: number) => Promise<void>;
  // Types text on the device's keyboard.
  type: (text: string) => Promise<void>;
  video: (signal: AbortSignal) => AsyncGenerator<DeviceFrame>;
  close: () => void;
}

type Touch = { touch: { point: DevicePoint } };

type Key = { key: { keycode: number } };

// A pause's duration is in seconds.
export type HidEvent =
  | { press: { action: Touch | Key; direction: 'DOWN' | 'UP' } }
  | { delay: { duration: number } };

interface VideoRequest {
  start: {
    fps: number;
    format: 'H264';
    avg_bitrate: number;
    key_frame_rate: number;
  };
}

interface Writing<Message> {
  write: (message: Message) => void;
  end: () => void;
}

interface VideoCall extends Writing<VideoRequest> {
  cancel: () => void;
  [Symbol.asyncIterator]: () => AsyncIterator<{ payload?: { data?: Buffer } }>;
}

interface Description {
  target_description: { screen_dimensions: ScreenDimensions };
}

// idb's generated client carries no types; this is the corner of it Argo uses.
interface Service {
  accessibility_info: (
    request: { format: 'NESTED' },
    options: { deadline: number },
    done: (error: Error | null, response: { json: string }) => void,
  ) => void;
  describe: (
    request: Record<string, never>,
    done: (error: Error | null, response: Description) => void,
  ) => void;
  hid: (done: (error: Error | null) => void) => Writing<HidEvent>;
  video_stream: () => VideoCall;
  close: () => void;
}

interface ServiceOptions {
  'grpc.max_receive_message_length': number;
}

type ServiceConstructor = new (
  address: string,
  credentials: grpc.ChannelCredentials,
  options: ServiceOptions,
) => Service;

const isServiceConstructor = (value: unknown): value is ServiceConstructor =>
  typeof value === 'function';

function serviceConstructor(): ServiceConstructor {
  const idb = grpc.loadPackageDefinition(definition)['idb'];

  const service =
    idb && 'CompanionService' in idb ? idb['CompanionService'] : undefined;

  if (!isServiceConstructor(service))
    throw new Error('idb.proto has no CompanionService');

  return service;
}

const press = (point: DevicePoint, direction: 'DOWN' | 'UP'): HidEvent => ({
  press: { action: { touch: { point } }, direction },
});

const keyPress = (keycode: number, direction: 'DOWN' | 'UP'): HidEvent => ({
  press: { action: { key: { keycode } }, direction },
});

const along = (
  from: DevicePoint,
  to: DevicePoint,
  part: number,
): DevicePoint => ({
  x: from.x + (to.x - from.x) * part,
  y: from.y + (to.y - from.y) * part,
});

/*
 * A swipe as touches `swipeDelta` points apart, spread over its time, lifted on the last one at once. idb's own HIDSwipe rests
 * the finger on its end point before lifting ("to avoid inertial scroll"), so the device reads a finger that stopped: a list
 * still scrolls by the distance, but a pager or carousel springs back instead of turning the page.
 */
export function swipeEvents(
  start: DevicePoint,
  end: DevicePoint,
  seconds: number,
): HidEvent[] {
  const steps = Math.max(
    1,
    Math.trunc(Math.hypot(end.x - start.x, end.y - start.y) / swipeDelta),
  );

  const pause: HidEvent = { delay: { duration: seconds / steps } };

  const moves = Array.from({ length: steps }, (_, step): HidEvent[] => [
    pause,
    press(along(start, end, (step + 1) / steps), 'DOWN'),
  ]);

  return [press(start, 'DOWN'), ...moves.flat(), press(end, 'UP')];
}

// Each key goes down and up, with Shift held round it for a capital or a symbol.
const keyEvents = (text: string): HidEvent[] =>
  keystrokesOf(text).flatMap(({ keycode, shift }) => [
    ...(shift ? [keyPress(shiftKeycode, 'DOWN')] : []),
    keyPress(keycode, 'DOWN'),
    keyPress(keycode, 'UP'),
    ...(shift ? [keyPress(shiftKeycode, 'UP')] : []),
  ]);

function sendEvents(service: Service, events: HidEvent[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const stream = service.hid((error) => (error ? reject(error) : resolve()));

    for (const event of events) stream.write(event);

    stream.end();
  });
}

const describeScreen = (service: Service): Promise<ScreenDimensions> =>
  new Promise((resolve, reject) =>
    service.describe({}, (error, response) =>
      error
        ? reject(error)
        : resolve(response.target_description.screen_dimensions),
    ),
  );

const promptReadMs = 750;

const AccessibilityNode = z.object({
  type: z.string().optional(),
  AXLabel: z.string().nullish(),
  get children() {
    return z.array(AccessibilityNode).optional();
  },
});

type AccessibilityNode = z.infer<typeof AccessibilityNode>;

const openPromptLabel = /^Open in “[^”]+”\?$/u;

function findOpenPrompt(nodes: AccessibilityNode[]): string | undefined {
  const buttons = new Set(
    nodes.flatMap((node) => (node.type === 'Button' ? [node.AXLabel] : [])),
  );

  if (buttons.has('Open') && buttons.has('Cancel'))
    return (
      nodes.find(
        (node) =>
          node.type === 'StaticText' &&
          openPromptLabel.test(node.AXLabel ?? ''),
      )?.AXLabel ?? undefined
    );

  return nodes
    .flatMap(({ children }) => (children ? [findOpenPrompt(children)] : []))
    .find(Boolean);
}

export function openPromptIn(json: string): string | undefined {
  const parsed = z
    .string()
    .transform((text, ctx) => {
      try {
        return z.array(AccessibilityNode).safeParse(JSON.parse(text)).data;
      } catch {
        ctx.addIssue({ code: 'custom', message: 'Invalid accessibility JSON' });

        return z.NEVER;
      }
    })
    .safeParse(json);

  return parsed.success && parsed.data
    ? findOpenPrompt(parsed.data)
    : undefined;
}

const readOpenPrompt = (service: Service): Promise<string | undefined> =>
  new Promise((resolve) =>
    service.accessibility_info(
      { format: 'NESTED' },
      { deadline: Date.now() + promptReadMs },
      (error, response) =>
        resolve(error ? undefined : openPromptIn(response.json)),
    ),
  );

async function* videoOf(
  service: Service,
  signal: AbortSignal,
): AsyncGenerator<DeviceFrame> {
  const call = service.video_stream();
  signal.addEventListener('abort', () => call.cancel(), { once: true });

  call.write({
    start: {
      fps: videoFps,
      format: 'H264',
      avg_bitrate: videoBitrate,
      key_frame_rate: keyFrameSeconds,
    },
  });

  try {
    for await (const { payload } of call) {
      if (payload?.data)
        yield { keyframe: isKeyframe(payload.data), data: payload.data };
    }
  } catch (error) {
    if (!signal.aborted) throw error;
  }
}

// `address` is a gRPC target: `unix:/path` for the companion's domain socket.
export function connectIdb(address: string): IdbClient {
  const Companion = serviceConstructor();

  const service = new Companion(address, grpc.credentials.createInsecure(), {
    'grpc.max_receive_message_length': maxMessageBytes,
  });

  return {
    screen: () => describeScreen(service),
    openPrompt: () => readOpenPrompt(service),
    tap: (point) =>
      sendEvents(service, [press(point, 'DOWN'), press(point, 'UP')]),
    swipe: (start, end, duration) =>
      sendEvents(service, swipeEvents(start, end, duration)),
    type: (text) => sendEvents(service, keyEvents(text)),
    video: (signal) => videoOf(service, signal),
    close: () => service.close(),
  };
}
