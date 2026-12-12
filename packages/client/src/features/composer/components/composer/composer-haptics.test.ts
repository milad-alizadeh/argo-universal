import { playHaptic } from '@repo/kit/haptics';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { composerProps } from '../../../../../mocks/composer-mock';
import { sessionHaptics } from '../../../../lib/product/haptics/session-haptics';
import { draftSender } from './composer-draft-sender';
import { sendButtonAction } from './composer-primary-action';
import type { ComposerProps, SendState } from './composer-types';

vi.mock(import('@repo/kit/haptics'), async (original) => ({
  ...(await original()),
  playHaptic: vi.fn<typeof playHaptic>(),
}));

const played = vi.mocked(playHaptic);

beforeEach(() => played.mockClear());

const noop = (): void => {};

function composer(
  overrides: Partial<ComposerProps> & { running?: boolean } = {},
): ComposerProps {
  return composerProps({
    draft: { text: 'Hello', attachments: [] },
    onDraftChange: noop,
    onAttachImages: noop,
    onSend: noop,
    onStop: noop,
    sessionStarted: true,
    ...overrides,
  });
}

const press = (props: ComposerProps, sendState: SendState): void =>
  sendButtonAction(
    {
      props,
      sendState,
      callPointer: undefined,
      send: draftSender(props, sendState),
      wide: false,
    },
    true,
  ).onPress?.();

describe('Composer haptics', () => {
  it('plays Send as the draft is sent', () => {
    const onSend = vi.fn<ComposerProps['onSend']>(() => {
      expect(played).toHaveBeenCalledWith(sessionHaptics.send);
    });

    press(composer({ onSend }), 'ready');

    expect(onSend).toHaveBeenCalledOnce();
    expect(played.mock.calls).toEqual([[sessionHaptics.send]]);
  });

  it('plays Send for a steered draft too', () => {
    const onSteer = vi.fn<ComposerProps['onSend']>();

    draftSender(composer({ onSteer }), 'ready', true)();

    expect(onSteer).toHaveBeenCalledOnce();
    expect(played.mock.calls).toEqual([[sessionHaptics.send]]);
  });

  it.each<SendState>(['sending', 'blocked'])(
    'plays nothing when Send is %s and sends nothing',
    (state) => {
      const onSend = vi.fn<ComposerProps['onSend']>();

      press(composer({ onSend }), state);

      expect(onSend).not.toHaveBeenCalled();
      expect(played).not.toHaveBeenCalled();
    },
  );

  it('plays Stop as the Turn is stopped', () => {
    const onStop = vi.fn<() => void>();

    press(composer({ onStop, running: true }), 'stop');

    expect(onStop).toHaveBeenCalledOnce();
    expect(played.mock.calls).toEqual([[sessionHaptics.stop]]);
  });

  it('plays Stop when it stops a Prompt still sending', () => {
    const onStopSending = vi.fn<() => void>();

    press(composer({ onStopSending, onStop: undefined }), 'stop');

    expect(onStopSending).toHaveBeenCalledOnce();
    expect(played.mock.calls).toEqual([[sessionHaptics.stop]]);
  });

  it('plays nothing for a Stop with nothing to stop', () => {
    press(composer({ onStop: undefined }), 'stop');

    expect(played).not.toHaveBeenCalled();
  });
});
