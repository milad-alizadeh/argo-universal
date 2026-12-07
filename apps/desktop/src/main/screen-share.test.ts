import { describe, expect, it, vi } from 'vitest';
import { type HelperProcess, screenShareHelper } from './screen-share';

type FakeHelper = HelperProcess & {
  sent: string[];
  reply: (line: string) => void;
  exit: () => void;
  ended: () => boolean;
};

// A helper that records what main sent and lets the test answer or quit.
function fakeHelper(): FakeHelper {
  const lines: ((line: string) => void)[] = [];
  const exits: (() => void)[] = [];
  const sent: string[] = [];
  let ended = false;

  return {
    sent,
    send: (line) => sent.push(line),
    end: () => {
      ended = true;
    },
    onLine: (listener) => lines.push(listener),
    onExit: (listener) => exits.push(listener),
    reply: (line) => {
      for (const listener of lines) listener(line);
    },
    exit: () => {
      for (const listener of exits) listener();
    },
    ended: () => ended,
  };
}

type Started = {
  helpers: FakeHelper[];
  share: ReturnType<typeof screenShareHelper>;
  onStopped: ReturnType<typeof vi.fn>;
};

function started(): Started {
  const helpers: FakeHelper[] = [];
  const onStopped = vi.fn<() => void>();

  const share = screenShareHelper(() => {
    const helper = fakeHelper();
    helpers.push(helper);

    return helper;
  }, onStopped);

  return { helpers, share, onStopped };
}

const sharedPick = async ({ helpers, share }: Started): Promise<void> => {
  const pick = share.pick();
  helpers[0]?.reply('{"id":1,"result":"shared"}');
  await expect(pick).resolves.toBe('shared');
};

describe('the macOS Screen share helper', () => {
  it('starts only when the person is asked, and answers with their pick', async () => {
    const run = started();

    expect(run.helpers).toHaveLength(0);
    await sharedPick(run);
    expect(run.helpers[0]?.sent).toEqual(['{"id":1,"type":"pick"}']);
  });

  it('answers a Cancel as declined', async () => {
    const { helpers, share } = started();
    const pick = share.pick();
    helpers[0]?.reply('{"id":1,"result":"declined"}');

    await expect(pick).resolves.toBe('declined');
  });

  it('asks the helper for a picture only while sharing', async () => {
    const run = started();

    await expect(run.share.frame()).resolves.toBeNull();
    await sharedPick(run);
    const frame = run.share.frame();
    run.helpers[0]?.reply('{"id":2,"frame":"/9j/"}');

    await expect(frame).resolves.toBe('/9j/');
  });

  it('ignores a line that is not an answer', async () => {
    const { helpers, share } = started();
    const pick = share.pick();
    helpers[0]?.reply('not json');
    helpers[0]?.reply('{"id":1,"result":"maybe"}');
    helpers[0]?.reply('{"id":1,"result":"declined"}');

    await expect(pick).resolves.toBe('declined');
  });

  it('fails a pick whose helper quit, and ends a running share when it quits', async () => {
    const run = started();
    const pick = run.share.pick();
    run.helpers[0]?.exit();

    await expect(pick).resolves.toBe('failed');
    expect(run.onStopped).not.toHaveBeenCalled();

    const again = run.share.pick();
    run.helpers[1]?.reply('{"id":2,"result":"shared"}');
    await again;
    run.helpers[1]?.exit();

    expect(run.onStopped).toHaveBeenCalledOnce();
  });

  it('stops the helper on Stop, and starts a new one for the next pick', async () => {
    const run = started();
    await sharedPick(run);
    run.share.stop();

    expect(run.helpers[0]?.sent.at(-1)).toBe('{"type":"stop"}');
    expect(run.helpers[0]?.ended()).toBe(true);
    run.helpers[0]?.exit();
    expect(run.onStopped).not.toHaveBeenCalled();
    await expect(run.share.frame()).resolves.toBeNull();

    void run.share.pick();
    expect(run.helpers).toHaveLength(2);
  });
});
