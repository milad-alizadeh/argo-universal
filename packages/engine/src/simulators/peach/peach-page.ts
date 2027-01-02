import { randomUUID } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';
import type { SimulatorTouchPhase } from '@repo/contracts';
import { createRejectionCounter } from '@repo/machine-log';
import { z } from 'zod';
import type { DevicePoint } from '../simulator-ports';
import type { DebugTarget, Values } from './peach-browser';
import type { PeachFrame, PeachPage, PeachSize } from './peach-ports';
import {
  filmedIn,
  frameBinding,
  FrameQueue,
  screenLayers,
  startVideo,
  stopVideo,
} from './peach-video';
import { PageWake } from './peach-wake';

// A page that films sends something every second, so one this quiet has lost its video.
const silentMs = 2_500;

const lookAgainMs = 100;

// An app that has just opened loses letters typed all at once: measured on Peach's engine 0.1.4022, 15 ms still lost some and 30 ms none.
const keyPauseMs = 40;

const screenLooks = 50;

const Box = z.object({
  x: z.number(),
  y: z.number(),
  width: z.number().positive(),
  height: z.number().positive(),
});

type Box = z.infer<typeof Box>;

const Look = z.object({ box: Box, width: z.number(), height: z.number() });

type Look = z.infer<typeof Look>;

const Evaluated = z.object({ result: z.object({ value: Look }) });

// Where the device's screen sits in the page, and its size in pixels.
const lookAtScreen = `(() => {
  const [screen] = ${screenLayers}();
  if (!screen) return undefined;
  const { x, y, width, height } = screen.getBoundingClientRect();
  return { box: { x, y, width, height }, width: screen.width, height: screen.height };
})()`;

const mouseEvent = {
  down: 'mousePressed',
  move: 'mouseMoved',
  up: 'mouseReleased',
} as const satisfies Record<SimulatorTouchPhase, string>;

interface PressedKey {
  key: string;
  code?: string;
  windowsVirtualKeyCode?: number;
  text?: string;
}

const enterCode = 13;

const backspaceCode = 8;

const namedKeys = new Map<string, PressedKey>([
  [
    '\n',
    {
      key: 'Enter',
      code: 'Enter',
      windowsVirtualKeyCode: enterCode,
      text: '\r',
    },
  ],
  [
    '\b',
    {
      key: 'Backspace',
      code: 'Backspace',
      windowsVirtualKeyCode: backspaceCode,
    },
  ],
]);

const keyOf = (char: string): PressedKey =>
  namedKeys.get(char) ?? { key: char, text: char };

const rejections = createRejectionCounter('Peach page');

// The Chrome DevTools connection to one simulator's page.
class DebuggedPage implements PeachPage {
  private box: Box;
  private open = true;
  public readonly size: PeachSize;
  public readonly closed: Promise<void>;
  private readonly left = Promise.withResolvers<void>();
  // Each viewer's frames, by the name its video has in the page.
  private readonly viewers = new Map<string, FrameQueue>();
  // A pointer that passes over the page's corner, where there is no phone, is input to the page and none to the device.
  private readonly wake = new PageWake(() => {
    void this.target
      .send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 })
      .catch(() => {});
  });

  public constructor(
    private readonly target: DebugTarget,
    { box, width, height }: Look,
  ) {
    this.box = box;
    this.size = { width, height };
    this.closed = Promise.race([target.closed, this.left.promise]);
    void this.closed.then(() => this.end());
    target.listen(({ method, params }) => {
      if (method === 'Runtime.bindingCalled') this.filmed(params);
    });
  }

  public async *frames(signal: AbortSignal): AsyncGenerator<PeachFrame> {
    const viewer = randomUUID();
    const queue = new FrameQueue();

    this.viewers.set(viewer, queue);
    signal.addEventListener('abort', queue.end);

    try {
      yield* this.filmFor(viewer, queue, () => this.open && !signal.aborted);
    } finally {
      signal.removeEventListener('abort', queue.end);
      this.viewers.delete(viewer);
      void this.evaluate(stopVideo(viewer)).catch(() => {});
    }
  }

  public async pointer(
    phase: SimulatorTouchPhase,
    { x, y }: DevicePoint,
  ): Promise<void> {
    this.wake.touched(phase);

    // Opening an app lays the page out again, so each press looks where the screen is now.
    if (phase === 'down') this.box = (await screenOf(this.target)).box;

    await this.target.send('Input.dispatchMouseEvent', {
      type: mouseEvent[phase],
      x: this.box.x + x * this.box.width,
      y: this.box.y + y * this.box.height,
      button: 'left',
      buttons: phase === 'up' ? 0 : 1,
      clickCount: 1,
    });
  }

  public async type(text: string, stopped?: AbortSignal): Promise<void> {
    for (const char of text) {
      stopped?.throwIfAborted();

      const { text: typed, ...key } = keyOf(char);

      await this.target.send('Input.dispatchKeyEvent', {
        type: 'keyDown',
        ...key,
        ...(typed !== undefined && { text: typed }),
      });
      await this.target.send('Input.dispatchKeyEvent', {
        type: 'keyUp',
        ...key,
      });
      await setTimeout(keyPauseMs);
    }
  }

  // The simulator runs on, so each video is stopped before the connection that can stop it ends.
  public close(): void {
    const stops = [...this.viewers.keys()].map((viewer) =>
      this.evaluate(stopVideo(viewer)),
    );

    this.end();
    this.left.resolve();
    void Promise.allSettled(stops).then(() => this.target.close());
  }

  private end(): void {
    this.open = false;

    for (const queue of this.viewers.values()) queue.end();
  }

  private async *filmFor(
    viewer: string,
    queue: FrameQueue,
    watched: () => boolean,
  ): AsyncGenerator<PeachFrame> {
    while (watched()) {
      await this.film(viewer);

      // Until it falls silent: opening an app loads the page again, which ends the video with it.
      for (
        let frame = await queue.take(silentMs);
        frame && watched();
        frame = await queue.take(silentMs)
      )
        yield frame;
    }
  }

  /*
   * A page that loaded again has lost the binding with its video, so both start here. One that is loading or busy cannot start
   * a video yet; the silence that follows starts it again.
   */
  private async film(viewer: string): Promise<void> {
    try {
      await this.target.send('Runtime.addBinding', { name: frameBinding });
      const { exceptionDetails } = await this.evaluate(startVideo(viewer));

      if (exceptionDetails !== undefined)
        rejections.report('video script', exceptionDetails);
    } catch {
      // The next silence tries again, unless the page is gone.
    }
  }

  private evaluate(expression: string): Promise<Values> {
    return this.target.send('Runtime.evaluate', { expression });
  }

  private filmed(params: Values): void {
    const filmed = filmedIn(params);

    if (!filmed) return;

    this.wake.filmed();

    const { viewer, data, ...frame } = filmed;

    this.viewers
      .get(viewer)
      ?.push({ ...frame, data: Buffer.from(data, 'base64') });
  }
}

async function look(target: DebugTarget): Promise<Look | undefined> {
  const answer = Evaluated.safeParse(
    await target.send('Runtime.evaluate', {
      expression: lookAtScreen,
      returnByValue: true,
    }),
  );

  return answer.data?.result.value;
}

// Peach's page can load again by itself, and has no screen until it is back.
async function screenOf(target: DebugTarget): Promise<Look> {
  for (let looks = 1; looks <= screenLooks; looks += 1) {
    const screen = await look(target);

    if (screen) return screen;

    await setTimeout(lookAgainMs);
  }

  throw new Error('Peach shows no device screen on its page.');
}

export async function connectPage(target: DebugTarget): Promise<PeachPage> {
  try {
    return new DebuggedPage(target, await screenOf(target));
  } catch (error) {
    target.close();

    throw error;
  }
}
