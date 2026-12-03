import { describe, expect, it } from 'vitest';
import { FakeEnvironment } from '../../../../mocks/conversation/fake-conversation-environment';
import { createWebRtcConversationConnection } from '../stores/webrtc-conversation-connection';
import { toggleMicrophone } from '../types/conversation-connection';
import {
  liveActivityColors,
  liveActivityContent,
  liveActivityPress,
  liveActivityTokens,
} from './conversation-live-activity-content';

// One colour per token, named for it, as a theme would resolve them.
const resolved = (theme: string): string[] =>
  liveActivityTokens.map((token) => `${theme} ${token}`);

const lightDanger = 'light --color-danger';

const colors = {
  light: liveActivityColors(resolved('light')),
  dark: liveActivityColors(resolved('dark')),
};

async function runningCall(): Promise<{
  environment: FakeEnvironment;
  connection: ReturnType<typeof createWebRtcConversationConnection>;
}> {
  const environment = new FakeEnvironment();
  const connection = createWebRtcConversationConnection(environment);
  await connection.createOffer();

  return { environment, connection };
}

describe("the Conversation Live Activity's content", () => {
  it('reads each colour from its token, for the theme it was resolved in', () => {
    expect(colors.light).toMatchObject({
      speech: 'light --color-speech',
      danger: lightDanger,
    });
    expect(colors.dark?.danger).toBe('dark --color-danger');
  });

  it('has no colours until the theme has resolved every token', () => {
    const waiting = [...resolved('light').slice(1), undefined];

    expect(liveActivityColors(waiting)).toBeUndefined();
  });

  it("draws a live call as the Composer does: the voice's orange waveform and a plain mic", () => {
    const live = liveActivityContent('c1', false, colors);

    expect(live).toMatchObject({
      microphoneMuted: false,
      microphoneSymbol: 'mic.fill',
      microphoneLabel: 'Mute microphone',
      title: 'Conversation',
    });
    expect(live?.dark).toMatchObject({
      waveform: 'dark --color-speech',
      microphone: 'dark --color-foreground',
      microphoneCircle: 'dark --color-muted',
      microphoneWash: 1,
      title: 'dark --color-foreground',
    });
    expect(live?.light.waveform).toBe('light --color-speech');
  });

  it('draws a muted call in the danger colour, with a slashed mic that offers to unmute', () => {
    const muted = liveActivityContent('c1', true, colors);

    expect(muted).toMatchObject({
      microphoneMuted: true,
      microphoneSymbol: 'mic.slash.fill',
      microphoneLabel: 'Unmute microphone',
      title: 'Muted',
    });
    expect(muted?.light).toMatchObject({
      waveform: 'light --color-tertiary',
      microphone: lightDanger,
      microphoneCircle: lightDanger,
      title: lightDanger,
    });
    expect(muted?.light.microphoneWash).toBeLessThan(
      muted?.dark.microphoneWash ?? 0,
    );
    expect(muted?.dark.microphoneWash).toBeLessThan(1);
  });

  it('keeps End the same whether or not the microphone is muted', () => {
    const live = liveActivityContent('c1', false, colors);
    const muted = liveActivityContent('c1', true, colors);

    expect(muted?.dark.endCircle).toBe('dark --color-primary');
    expect(muted?.dark.endGlyph).toBe(live?.dark.endGlyph);
    expect(muted?.endTarget).toBe(live?.endTarget);
  });

  it('draws nothing without a Conversation, or before both themes have their colours', () => {
    expect(liveActivityContent(undefined, false, colors)).toBeUndefined();
    expect(
      liveActivityContent('c1', false, { ...colors, dark: undefined }),
    ).toBeUndefined();
  });
});

describe('a press on the Conversation Live Activity', () => {
  it('reads the mic button as the microphone and End as the end of the call', () => {
    const content = liveActivityContent('c1', false, colors);

    expect(liveActivityPress(content?.microphoneTarget, 'c1')).toBe(
      'microphone',
    );
    expect(liveActivityPress(content?.endTarget, 'c1')).toBe('end');
  });

  it("ignores a press from an earlier Conversation's Live Activity, and from any other button", () => {
    const earlier = liveActivityContent('c0', false, colors);

    expect(liveActivityPress(earlier?.microphoneTarget, 'c1')).toBeUndefined();
    expect(liveActivityPress(earlier?.endTarget, 'c1')).toBeUndefined();
    expect(liveActivityPress('refresh', 'c1')).toBeUndefined();
    expect(liveActivityPress(undefined, 'c1')).toBeUndefined();
  });

  it('mutes the running call from the mic button, and unmutes it on the next press', async () => {
    const { environment, connection } = await runningCall();

    toggleMicrophone(connection);
    expect(environment.microphone.muted).toBe(true);
    expect(connection.mutes().microphone).toBe(true);

    toggleMicrophone(connection);
    expect(environment.microphone.muted).toBe(false);
    expect(connection.mutes().microphone).toBe(false);
  });

  it('unmutes a call the Composer muted, and tells whoever follows the connection', async () => {
    const { connection } = await runningCall();
    const heard: boolean[] = [];

    connection.subscribe(() => heard.push(connection.mutes().microphone));
    connection.setMicrophoneMuted(true);
    toggleMicrophone(connection);

    expect(heard).toEqual([true, false]);
  });

  it('leaves the speaker as it was', async () => {
    const { connection } = await runningCall();

    connection.setSpeakerMuted(true);
    toggleMicrophone(connection);

    expect(connection.mutes()).toEqual({ microphone: true, speaker: true });
  });
});
