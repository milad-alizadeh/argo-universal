import { fileURLToPath } from 'node:url';
import * as grpc from '@grpc/grpc-js';
import { loadSync } from '@grpc/proto-loader';
import { isKeyframe } from './h264';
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

export interface ScreenDimensions {
  width_points: number;
  height_points: number;
  width: number;
  height: number;
}

// The few calls Argo makes of idb_companion, over loopback to the one companion for one device.
export interface IdbClient {
  screen: () => Promise<ScreenDimensions>;
  // Points on the screen, not fractions.
  tap: (point: DevicePoint) => Promise<void>;
  swipe: (from: DevicePoint, to: DevicePoint, seconds: number) => Promise<void>;
  video: (signal: AbortSignal) => AsyncGenerator<DeviceFrame>;
  close: () => void;
}

type Touch = { touch: { point: DevicePoint } };

// One HID event: a press of a touch, or a whole swipe.
type HidEvent =
  | { press: { action: Touch; direction: 'DOWN' | 'UP' } }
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
    tap: (point) =>
      sendEvents(service, [press(point, 'DOWN'), press(point, 'UP')]),
    swipe: (start, end, duration) =>
      sendEvents(service, [
        { swipe: { start, end, delta: swipeDelta, duration } },
      ]),
    video: (signal) => videoOf(service, signal),
    close: () => service.close(),
  };
}
