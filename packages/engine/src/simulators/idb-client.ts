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
  // Puts one finger down and keeps its HID stream open, so each move reaches the device as it is made.
  touchDown: (point: DevicePoint) => HeldTouch;
  // Types text on the device's keyboard.
  type: (text: string) => Promise<void>;
  // Presses and releases the device's Home button.
  home: () => Promise<void>;
  video: (signal: AbortSignal) => AsyncGenerator<DeviceFrame>;
  close: () => void;
}

// A finger on the screen. The companion runs each event as it reads it, and a press down at a new point moves the finger.
export interface HeldTouch {
  move: (point: DevicePoint) => void;
  // Lifts the finger and settles once the device has taken the whole path.
  up: (point: DevicePoint) => Promise<void>;
}

type Touch = { touch: { point: DevicePoint } };

type Key = { key: { keycode: number } };

type HardwareButton = { button: { button: 'HOME' } };

// One HID event: a press of a touch, a key or a hardware button, or a whole swipe.
type HidEvent =
  | {
      press: { action: Touch | Key | HardwareButton; direction: 'DOWN' | 'UP' };
    }
  | {
      swipe: {
        start: DevicePoint;
        end: DevicePoint;
        delta: number;
        duration: number;
      };
    };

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

const homePress = (direction: 'DOWN' | 'UP'): HidEvent => ({
  press: { action: { button: { button: 'HOME' } }, direction },
});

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

function holdTouch(service: Service, point: DevicePoint): HeldTouch {
  let lifted = false;
  let stream: Writing<HidEvent> | undefined;

  const sent = new Promise<void>((resolve, reject) => {
    stream = service.hid((error) => (error ? reject(error) : resolve()));
  });

  // A stream the companion fails is reported when the finger lifts, never as an unhandled rejection.
  sent.catch(() => {});

  stream?.write(press(point, 'DOWN'));

  return {
    move: (to) => {
      if (!lifted) stream?.write(press(to, 'DOWN'));
    },
    up: (to) => {
      if (!lifted) {
        lifted = true;
        stream?.write(press(to, 'UP'));
        stream?.end();
      }

      return sent;
    },
  };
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
      sendEvents(service, [
        { swipe: { start, end, delta: swipeDelta, duration } },
      ]),
    touchDown: (point) => holdTouch(service, point),
    type: (text) => sendEvents(service, keyEvents(text)),
    home: () => sendEvents(service, [homePress('DOWN'), homePress('UP')]),
    video: (signal) => videoOf(service, signal),
    close: () => service.close(),
  };
}
