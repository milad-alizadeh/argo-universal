import { describe, expect, it } from 'vitest';
import { FakeEnvironment } from '../../../../mocks/conversation/fake-conversation-environment';
import { createWebRtcConversationConnection } from '../stores/webrtc-conversation-connection';
import { toggleMicrophone } from '../types/conversation-connection';
import {
  liveActivityColors,
  liveActivityContent,
  liveActivityPress,
  liveActivityStep,
  liveActivityTokens,
  type LiveActivityContent,
} from './conversation-live-activity-content';

// One colour per token, named for it, as a theme would resolve them.
const resolved = (theme: string): string[] =>
  liveActivityTokens.map((token) => `${theme} ${token}`);

const lightDanger = 'light --color-danger';

const darkDanger = 'dark --color-danger';

// The light theme's card, which the Dynamic Island draws its words and End with.
const white = 'light --color-card';

const ink = 'light --color-foreground';

const colors = {
  light: liveActivityColors(resolved('light')),
  dark: liveActivityColors(resolved('dark')),
};

interface Pair {
  light: string;
  dark: string;
}

const pair = (light: string, dark: string): Pair => ({ light, dark });

const contentOf = (
  conversationId: string | undefined,
  microphoneMuted: boolean,
  themes: Parameters<typeof liveActivityContent>[1] = colors,
): LiveActivityContent | undefined =>
  liveActivityContent({ conversationId, microphoneMuted }, themes);

// One Lock Screen colour as each appearance draws it.
const lockScreen = (
  content: LiveActivityContent | undefined,
  part: keyof LiveActivityContent['island'],
): Pair | undefined =>
  content &&
  pair(content.lockScreen.light[part], content.lockScreen.dark[part]);

// Colour strings are built here, not written out, as the theme hands them over.
const fn = (name: string, ...channels: (number | string)[]): string =>
  `${name}(${channels.join(', ')})`;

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
    expect(colors.dark?.danger).toBe(darkDanger);
  });

  it('has no colours until the theme has resolved every token', () => {
    const waiting = [...resolved('light').slice(1), undefined];

    expect(liveActivityColors(waiting)).toBeUndefined();
  });

  it("draws a live call as the Composer does: the voice's orange waveform and a plain mic", () => {
    const live = contentOf('c1', false);

    expect(live).toMatchObject({
      microphoneMuted: false,
      microphoneSymbol: 'mic.fill',
      microphoneLabel: 'Mute microphone',
      title: 'Conversation',
    });
    expect(lockScreen(live, 'waveform')).toEqual(
      pair('light --color-speech', 'dark --color-speech'),
    );
    expect(lockScreen(live, 'microphone')).toEqual(
      pair(ink, 'dark --color-foreground'),
    );
    expect(lockScreen(live, 'title')).toEqual(
      pair(ink, 'dark --color-foreground'),
    );
    expect(lockScreen(live, 'card')).toEqual(pair(white, 'dark --color-card'));
  });

  it('draws a muted call in the danger colour, with a slashed mic that offers to unmute', () => {
    const muted = contentOf('c1', true);

    expect(muted).toMatchObject({
      microphoneMuted: true,
      microphoneSymbol: 'mic.slash.fill',
      microphoneLabel: 'Unmute microphone',
      title: 'Muted',
    });
    expect(lockScreen(muted, 'waveform')).toEqual(
      pair('light --color-tertiary', 'dark --color-tertiary'),
    );
    expect(lockScreen(muted, 'microphone')).toEqual(
      pair(lightDanger, darkDanger),
    );
    expect(lockScreen(muted, 'title')).toEqual(pair(lightDanger, darkDanger));
  });

  it("sits a muted mic on a wash of the danger colour, stronger on the dark theme's ground", () => {
    const themes = {
      light: colors.light && { ...colors.light, danger: fn('rgb', 200, 0, 10) },
      dark: colors.dark && { ...colors.dark, danger: fn('rgb', 250, 100, 100) },
    };

    const darkWash = fn('rgba', 250, 100, 100, '0.240');
    const muted = contentOf('c1', true, themes);

    expect(lockScreen(muted, 'microphoneCircle')).toEqual(
      pair(fn('rgba', 200, 0, 10, '0.120'), darkWash),
    );
    expect(muted?.island.microphoneCircle).toBe(darkWash);
    expect(
      lockScreen(contentOf('c1', false, themes), 'microphoneCircle'),
    ).toEqual(pair('light --color-muted-hover', 'dark --color-muted'));
  });

  it('draws the Dynamic Island white on black whatever the appearance, and red when muted', () => {
    expect(contentOf('c1', false)?.island).toMatchObject({
      title: white,
      microphone: white,
      microphoneCircle: 'dark --color-muted',
      endCircle: white,
      endGlyph: ink,
      waveform: 'dark --color-speech',
    });
    expect(contentOf('c1', true)?.island).toMatchObject({
      title: darkDanger,
      microphone: darkDanger,
      waveform: 'dark --color-tertiary',
    });
  });

  it('keeps End the same whether or not the microphone is muted', () => {
    const live = contentOf('c1', false);
    const muted = contentOf('c1', true);

    expect(lockScreen(muted, 'endCircle')).toEqual(
      pair('light --color-primary', 'dark --color-primary'),
    );
    expect(lockScreen(muted, 'endGlyph')).toEqual(pair(white, ink));
    expect(muted?.island.endGlyph).toBe(live?.island.endGlyph);
    expect(muted?.endTarget).toBe(live?.endTarget);
  });

  it('draws nothing without a Conversation, or before both themes have their colours', () => {
    expect(contentOf(undefined, false)).toBeUndefined();
    expect(
      contentOf('c1', false, { ...colors, dark: undefined }),
    ).toBeUndefined();
  });
});

describe('a press on the Conversation Live Activity', () => {
  it('reads the mic button as the microphone and End as the end of the call', () => {
    const content = contentOf('c1', false);

    expect(liveActivityPress(content?.microphoneTarget, 'c1')).toBe(
      'microphone',
    );
    expect(liveActivityPress(content?.endTarget, 'c1')).toBe('end');
  });

  it("ignores a press from an earlier Conversation's Live Activity, and from any other button", () => {
    const earlier = contentOf('c0', false);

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

describe('showing the Conversation Live Activity', () => {
  it('starts one only while the App is in the foreground', () => {
    const content = contentOf('c1', false);

    expect(liveActivityStep(undefined, content, true)).toBe('start');
    expect(liveActivityStep(undefined, content, false)).toBeUndefined();
  });

  it('updates the shown one when the mute changes, from the App or from the Live Activity, even in the background', () => {
    const live = contentOf('c1', false);
    const muted = contentOf('c1', true);

    expect(liveActivityStep(live, muted, false)).toBe('update');
    expect(liveActivityStep(muted, live, true)).toBe('update');
  });

  it('leaves it alone when nothing changed, or when there is nothing to draw', () => {
    const live = contentOf('c1', false);

    expect(liveActivityStep(live, live, true)).toBeUndefined();
    expect(liveActivityStep(live, undefined, true)).toBeUndefined();
  });
});
