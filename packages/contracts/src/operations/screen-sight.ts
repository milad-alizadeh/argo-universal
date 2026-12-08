import { z } from 'zod';

export const maxMobileScreenImageLength = 1_048_576;

/*
 * A picture of a screen or App window, held in memory for the one reader that asked for it: never stored, never
 * drawn in the Feed (ADR-0064). `data` is the image's bytes in base64.
 */
export const ScreenImage = z.strictObject({
  mimeType: z.enum(['image/png', 'image/jpeg']),
  data: z.string().min(1),
});

export type ScreenImage = z.infer<typeof ScreenImage>;

/*
 * What a picture shows: the screen the person is sharing from the Composer, the foreground Argo window on a phone, or
 * the Server Device's whole display, taken by the desktop App.
 */
export const ScreenSource = z.enum(['shared_screen', 'argo_window', 'desktop']);

export type ScreenSource = z.infer<typeof ScreenSource>;

// What the App answers a capture request with. It never claims a picture it did not take.
export const ScreenCaptureAnswer = z.discriminatedUnion('status', [
  z.strictObject({
    status: z.literal('captured'),
    image: ScreenImage,
    source: ScreenSource.optional(),
  }),
  // The person has not turned screen sight on for this Device.
  z.strictObject({
    status: z.literal('refused'),
    reason: z.literal('off'),
  }),
  // The App cannot capture now; `reason` says what to do, such as granting Screen Recording on macOS.
  z.strictObject({
    status: z.literal('not_available'),
    reason: z.string().min(1),
  }),
]);

export type ScreenCaptureAnswer = z.infer<typeof ScreenCaptureAnswer>;

/*
 * `captured` carries the image. `refused` says why: `off` (this Device's screen sight is turned off). `not_opened`
 * means no App that can capture was reachable. `not_available` means the App could not capture, and says what to do.
 */
export const AppScreenshotResult = z.discriminatedUnion('status', [
  ...ScreenCaptureAnswer.options,
  z.strictObject({ status: z.literal('not_opened') }),
]);

export type AppScreenshotResult = z.infer<typeof AppScreenshotResult>;

// Who asked for a capture, so the Feed's Notice can say.
export const ScreenRequester = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('person') }),
  z.strictObject({ kind: z.literal('agent'), sessionId: z.string().min(1) }),
  z.strictObject({ kind: z.literal('voice'), sessionId: z.string().min(1) }),
]);

export type ScreenRequester = z.infer<typeof ScreenRequester>;

// What the Server sends an App Connection that can capture: that it is listening, then each request to answer.
export const ScreenSightStreamEvent = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('ready') }),
  z.strictObject({
    type: z.literal('capture'),
    requestId: z.string().min(1),
    requester: ScreenRequester,
  }),
]);

export type ScreenSightStreamEvent = z.infer<typeof ScreenSightStreamEvent>;

// The longest system reason a share's end carries.
export const maxScreenShareEndDetail = 300;

/*
 * Why a Screen share stopped: the person stopped it, no frame was asked for during the idle period, the Conversation
 * it started in ended, or the system ended it (the screen locked, the system's own control, or a system error, named
 * in `detail` when the platform says).
 */
export const ScreenShareEnd = z.discriminatedUnion('cause', [
  z.strictObject({ cause: z.enum(['person', 'idle', 'conversation']) }),
  z.strictObject({
    cause: z.literal('system'),
    detail: z.string().min(1).max(maxScreenShareEndDetail).optional(),
  }),
]);

export type ScreenShareEnd = z.infer<typeof ScreenShareEnd>;

/*
 * What an App tells the Server about its Screen share: the Session the person shared their screen with, or `null`
 * once the share stopped, with why when the App knows. Only the newest frame stays on the Device; the Server learns
 * only where to ask.
 */
export const ScreenShareState = z.strictObject({
  sessionId: z.string().min(1).nullable(),
  ended: ScreenShareEnd.optional(),
});

export type ScreenShareState = z.infer<typeof ScreenShareState>;

export const ScreenSightReply = z.strictObject({
  requestId: z.string().min(1),
  answer: ScreenCaptureAnswer,
});

export type ScreenSightReply = z.infer<typeof ScreenSightReply>;
