import type {
  AppScreenshotResult,
  ScreenRequester,
} from '@repo/contracts/operations';

// A Notice a capture writes into the Session's Feed; the picture itself never goes there.
export interface ScreenNotice {
  title: string;
  description: string;
}

type NotCaptured = Exclude<AppScreenshotResult, { status: 'captured' }>;

type Asker = Exclude<ScreenRequester, { kind: 'person' }>;

/*
 * Where a capture was asked: the Server Device's desktop App, a selected Paired Device, or the App sharing its screen
 * with the Session; `stopped` when that share had stopped by itself, so nothing was asked.
 */
export type CaptureTarget = 'desktop' | 'device' | 'share' | 'stopped';

// Why no picture was taken, in the words the person reads in the Feed.
const missWords = {
  refused: 'No picture was taken: screen sharing is off on this Device.',
  not_opened: 'No picture was taken: no Argo desktop App could be reached.',
  not_available:
    'No picture was taken: this computer would not let Argo capture the screen.',
} as const;

const askerOf = (requester: Asker): string =>
  requester.kind === 'voice' ? 'The voice' : 'The Agent';

const capturedWords = (
  result: Extract<AppScreenshotResult, { status: 'captured' }>,
  target: CaptureTarget,
): string => {
  if (result.source === 'shared_screen')
    return 'a picture of your shared screen';

  return target === 'desktop'
    ? 'a picture of your screen'
    : 'a picture of Argo on the selected Device';
};

// The one Notice an Agent's or the voice's attempt leaves: that a capture was taken, or why none was.
export const noticeFor = (
  requester: Asker,
  result: AppScreenshotResult,
  target: CaptureTarget,
): ScreenNotice =>
  result.status === 'captured'
    ? {
        title: 'Screen captured',
        description: `${askerOf(requester)} looked at ${capturedWords(result, target)}.`,
      }
    : missedNotice(requester, result, target);

const shareMiss = (result: NotCaptured): string =>
  result.status === 'not_opened'
    ? 'No picture was taken: the Device sharing its screen could not be reached.'
    : 'No picture was taken: the shared screen could not be captured.';

const mobileMiss = (result: NotCaptured): string => {
  if (result.status === 'not_opened')
    return 'No picture was taken: Argo on the selected Device could not be reached.';

  if (result.status === 'not_available')
    return 'No picture was taken: Argo on the selected Device could not capture its window.';

  return missWords.refused;
};

const missFor = (result: NotCaptured, target: CaptureTarget): string => {
  if (target === 'stopped')
    return 'No picture was taken: your screen share had stopped.';

  if (target === 'share') return shareMiss(result);

  return target === 'device' ? mobileMiss(result) : missWords[result.status];
};

const missedNotice = (
  requester: Asker,
  result: NotCaptured,
  target: CaptureTarget,
): ScreenNotice => ({
  title: 'Screen not captured',
  description: `${askerOf(requester)} asked to see your screen. ${missFor(result, target)}`,
});

// The Notice a share leaves when it stops without the person stopping it.
export const shareStoppedNotice = (why: string): ScreenNotice => ({
  title: 'Screen sharing stopped',
  description: `Your screen share stopped by itself: ${why}.`,
});
