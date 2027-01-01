import { z } from 'zod';

const sessionId = z
  .string()
  .min(1)
  .describe('The Session whose Checkout the Simulator shows.');

export const SimulatorFamily = z.enum(['iphone', 'ipad']);

export type SimulatorFamily = z.infer<typeof SimulatorFamily>;

// Who a Simulator is for (ADR-0074): a Checkout's lease, a spare nobody holds, or booted by something that is not Argo.
export const SimulatorDeviceUse = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('leased'),
    project: z.string(),
    // The holder's latest open Session; null when it has none, and the Checkout names the holder.
    session: z.string().nullable(),
    checkout: z.string(),
    // Whether the Checkout asking holds it.
    current: z.boolean(),
  }),
  z.strictObject({ kind: z.literal('spare') }),
  // Booted on the Server Device by a person or another tool: it counts against the Mac's cap, and only a person shuts it down.
  z.strictObject({ kind: z.literal('outside') }),
]);

export type SimulatorDeviceUse = z.infer<typeof SimulatorDeviceUse>;

// A device the Server Device can run. Booted ones are running now, with or without a viewer.
export const SimulatorDevice = z.strictObject({
  udid: z.string().min(1),
  name: z.string().min(1),
  modelName: z.string().min(1).optional(),
  family: SimulatorFamily,
  booted: z.boolean(),
  iosVersion: z.string().optional(),
  use: SimulatorDeviceUse.optional(),
});

export type SimulatorDevice = z.infer<typeof SimulatorDevice>;

// Who holds input: the Agent drives until a person touches, then they hold it until they hand back.
export const SimulatorControl = z.enum(['agent', 'person']);

export type SimulatorControl = z.infer<typeof SimulatorControl>;

// What runs a Checkout's Simulator: Apple's own from the pool, or Peach, whose CLI the person installed and signed in to.
export const SimulatorBackend = z.enum(['apple', 'peach']);

export type SimulatorBackend = z.infer<typeof SimulatorBackend>;

// The steps the preview names while a Simulator starts, in order. A cached or installed build skips the ones it does not need.
export const SimulatorStepName = z.enum([
  'boot',
  'build',
  'metro',
  'javascript',
]);

export type SimulatorStepName = z.infer<typeof SimulatorStepName>;

// One way Play could open an app, with where it came from: an explicit Run Configuration, then a project script, then a read-only look.
export const AppCandidate = z.strictObject({
  id: z.string().min(1),
  label: z.string().min(1),
  kind: z.enum(['expo', 'react-native']),
  source: z.enum(['run-configuration', 'script', 'discovered']),
  // Where the app lives, relative to the Checkout, with the command that distinguishes this choice.
  detail: z.string(),
});

export type AppCandidate = z.infer<typeof AppCandidate>;

export const SimulatorStep = z.strictObject({
  step: SimulatorStepName,
  state: z.enum(['done', 'current', 'waiting']),
  // Epoch milliseconds the step began, while it is the current one.
  startedAt: z.int().nullable(),
});

export type SimulatorStep = z.infer<typeof SimulatorStep>;

// What the preview draws now. A Metro-backed app whose Run is not ready leads to that Run's Play instead of starting.
export const SimulatorPhase = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('starting'),
    steps: z.array(SimulatorStep),
  }),
  // The Mac is at its cap of Simulators in use (ADR-0074), so the lease waits for one to end and is refused at `refusedAt`.
  z.strictObject({
    kind: z.literal('waiting'),
    // Simulators in use, booted or leased; it can pass the cap, so it is not read as `N of N`.
    held: z.int(),
    cap: z.int(),
    refusedAt: z.int(),
  }),
  z.strictObject({ kind: z.literal('live') }),
  z.strictObject({
    kind: z.literal('failed'),
    step: SimulatorStepName,
    reason: z.string(),
    // The Run whose Terminal shows why, when a Run is to blame.
    runName: z.string().nullable(),
  }),
  z.strictObject({ kind: z.literal('reconnecting'), attempts: z.int() }),
  z.strictObject({
    kind: z.literal('metro-stopped'),
    runName: z.string(),
    unsaved: z.literal(true).optional(),
  }),
  // Read older Servers that still send the retired chooser phase.
  z.strictObject({
    kind: z.literal('choose'),
    candidates: z.array(AppCandidate).min(1),
  }),
]);

export type SimulatorPhase = z.infer<typeof SimulatorPhase>;

export const SimulatorStatus = z.strictObject({
  // False when no Run in the Checkout can use a Simulator: the App hides its toggle.
  available: z.boolean(),
  devices: z.array(SimulatorDevice),
  // The device the viewer shows; null before the first one opens.
  selected: z.string().nullable(),
  // Whether the app on the device is an installed standalone build or a Metro-backed development build.
  build: z.enum(['installed', 'metro']).nullable(),
  // The Run whose Play opens the app: the Run that starts Metro. Null when the app needs none.
  appRun: z.string().nullable(),
  // When several Run Configurations serve Simulator apps, Play can target each from Runs.
  appRuns: z
    .array(z.strictObject({ name: z.string(), candidateId: z.string() }))
    .optional(),
  phase: SimulatorPhase.nullable(),
  // Video and input can be ready while a Play is still opening the app.
  streaming: z.boolean().optional(),
  control: SimulatorControl,
  // The Simulator Backend the Checkout uses; an older Server sends none and has only Apple's.
  backend: SimulatorBackend.optional(),
  // The backends the person can choose between; absent while there is only one.
  backends: z.array(SimulatorBackend).optional(),
});

export type SimulatorStatus = z.infer<typeof SimulatorStatus>;

export const SimulatorSessionParams = z.strictObject({ sessionId });

export type SimulatorSessionParams = z.infer<typeof SimulatorSessionParams>;

// The pool device a Checkout leases (ADR-0074).
export const SimulatorLease = z.strictObject({
  udid: z.string(),
  // On Peach, whose devices `simctl` does not know: Peach's own id for the device's read commands, and how to use it.
  peach: z.strictObject({ sim: z.string(), howToUse: z.string() }).optional(),
});

export type SimulatorLease = z.infer<typeof SimulatorLease>;

// The device's own chrome, drawn by the Server from the local Xcode and never stored: one picture the live screen sits in.
export const SimulatorSkin = z.strictObject({
  // A PNG data URL of the whole chrome, buttons included, at three pixels to a point.
  image: z.string().min(1),
  // The picture's size in points.
  width: z.number().positive(),
  height: z.number().positive(),
  // Where the live screen goes in the picture, in points, with its corner radius.
  screen: z.strictObject({
    x: z.number().min(0),
    y: z.number().min(0),
    width: z.number().positive(),
    height: z.number().positive(),
    cornerRadius: z.number().min(0),
  }),
});

export type SimulatorSkin = z.infer<typeof SimulatorSkin>;

export const SimulatorSkinParams = z.strictObject({
  udid: z.string().min(1).describe('The device whose chrome to draw.'),
});

export type SimulatorSkinParams = z.infer<typeof SimulatorSkinParams>;

export const SimulatorSelectParams = z.strictObject({
  sessionId,
  udid: z.string().min(1).optional().describe('The device to open.'),
});

export type SimulatorSelectParams = z.infer<typeof SimulatorSelectParams>;

export const SimulatorPlayParams = z.strictObject({
  sessionId,
  udid: z.string().min(1).optional().describe('The device to open the app on.'),
  candidateId: z
    .string()
    .min(1)
    .optional()
    .describe('The app to run when more than one way was found.'),
});

export type SimulatorPlayParams = z.infer<typeof SimulatorPlayParams>;

export const SimulatorShutdownParams = z.strictObject({
  sessionId,
  udid: z.string().min(1).describe('The device to shut down.'),
});

export type SimulatorShutdownParams = z.infer<typeof SimulatorShutdownParams>;

export const SimulatorBackendParams = z.strictObject({
  sessionId,
  backend: SimulatorBackend.describe('What runs the Checkout’s Simulator.'),
});

export type SimulatorBackendParams = z.infer<typeof SimulatorBackendParams>;

const unit = z.number().min(0).max(1);

const point = z.strictObject({
  x: unit.describe('Across, 0 at the left edge and 1 at the right.'),
  y: unit.describe('Down, 0 at the top edge and 1 at the bottom.'),
});

export const SimulatorTapParams = z.strictObject({
  sessionId,
  ...point.shape,
});

export type SimulatorTapParams = z.infer<typeof SimulatorTapParams>;

// A finger's live path: it goes down, moves any number of times and goes up, each sent as it happens.
export const SimulatorTouchPhase = z.enum(['down', 'move', 'up']);

export type SimulatorTouchPhase = z.infer<typeof SimulatorTouchPhase>;

export const SimulatorTouchParams = z.strictObject({
  sessionId,
  phase: SimulatorTouchPhase,
  ...point.shape,
});

export type SimulatorTouchParams = z.infer<typeof SimulatorTouchParams>;

const shortestSwipeMs = 50;

const longestSwipeMs = 2_000;

export const SimulatorSwipeParams = z.strictObject({
  sessionId,
  from: point,
  to: point,
  durationMs: z.int().min(shortestSwipeMs).max(longestSwipeMs).optional(),
});

export type SimulatorSwipeParams = z.infer<typeof SimulatorSwipeParams>;

const longestTyping = 1_000;

export const SimulatorTypeParams = z.strictObject({
  sessionId,
  text: z
    .string()
    .min(1)
    .max(longestTyping)
    .describe(
      'Typed on the device’s keyboard; a newline is Return, a backspace is \\b.',
    ),
});

export type SimulatorTypeParams = z.infer<typeof SimulatorTypeParams>;

export const SimulatorInputResult = z.strictObject({
  // False when a person holds input and the Agent's was refused.
  accepted: z.boolean(),
  control: SimulatorControl,
});

export type SimulatorInputResult = z.infer<typeof SimulatorInputResult>;

// One chunk of the device's H264 video. The first frame a viewer gets is a keyframe with the parameter sets.
export const SimulatorFrame = z.strictObject({
  width: z.int().positive(),
  height: z.int().positive(),
  keyframe: z.boolean(),
  data: z.string().describe('Base64 H264 Annex-B bytes.'),
});

export type SimulatorFrame = z.infer<typeof SimulatorFrame>;
