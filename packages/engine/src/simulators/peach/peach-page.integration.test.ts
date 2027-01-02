import { expect, it, onTestFinished } from 'vitest';
import { z } from 'zod';
import type { DebugTarget, PageEvent, Values } from './peach-browser';
import { connectPage } from './peach-page';
import type { PeachFrame } from './peach-ports';

interface FakePage {
  target: DebugTarget;
  // The input the page was sent.
  input: Values[];
  // The viewers whose video was started, in order, and the scripts the page ran.
  started: string[];
  ran: string[];
  // How many of the next looks for the screen find none, as while the page loads again.
  blank: number;
  drop: () => void;
  // Hands over a frame for a viewer, as the page does.
  film: (viewer: string, frame: Partial<PeachFrame>) => void;
  say: (event: PageEvent) => void;
}

const viewerIn = (expression: string): string | undefined =>
  /^\(\(viewer\).*\("([^"]+)"\)$/su.exec(expression)?.[1];

// A page whose device screen is 400 by 800 at 60, 80, and 786 by 1704 pixels.
function fakePage(): FakePage {
  const { promise, resolve } = Promise.withResolvers<void>();
  let open = true;

  const evaluate = (expression: string): Values => {
    const viewer = viewerIn(expression);

    page.ran.push(expression);

    if (viewer !== undefined) page.started.push(viewer);

    if (page.blank > 0) {
      page.blank -= 1;

      return { result: { type: 'undefined' } };
    }

    const box = { x: 60, y: 80, width: 400, height: 800 };

    return { result: { value: { box, width: 786, height: 1704 } } };
  };

  const page: FakePage = {
    input: [],
    started: [],
    ran: [],
    blank: 0,
    drop: () => {
      open = false;
      resolve();
    },
    say: () => {},
    film: (viewer, { keyframe = false, data = new Uint8Array([1]) }) =>
      page.say({
        method: 'Runtime.bindingCalled',
        params: {
          name: 'argoFrame',
          payload: JSON.stringify({
            viewer,
            keyframe,
            width: 786,
            height: 1704,
            data: Buffer.from(data).toString('base64'),
          }),
        },
      }),
    target: {
      send: async (method, params) => {
        if (!open) throw new Error('The Peach simulator closed.');

        if (method === 'Runtime.evaluate')
          return evaluate(z.string().parse(params.expression));

        if (method.startsWith('Input.')) page.input.push(params);

        return {};
      },
      listen: (hear) => {
        page.say = hear;
      },
      closed: promise,
      close: () => page.drop(),
    },
  };

  return page;
}

it('presses where the screen sits on the page', async () => {
  const fake = fakePage();
  const page = await connectPage(fake.target);

  await page.pointer('down', { x: 0.5, y: 0.25 });
  await page.pointer('up', { x: 0.5, y: 0.25 });

  expect(fake.input).toMatchObject([
    { type: 'mousePressed', x: 260, y: 280, buttons: 1 },
    { type: 'mouseReleased', x: 260, y: 280, buttons: 0 },
  ]);
});

it('waits for the screen while the page loads again', async () => {
  const fake = fakePage();
  const page = await connectPage(fake.target);

  fake.blank = 2;
  await page.pointer('down', { x: 0, y: 0 });

  expect(fake.input).toMatchObject([{ type: 'mousePressed', x: 60, y: 80 }]);
});

it('sends Return and Delete as keys and the rest as typed text', async () => {
  const fake = fakePage();
  const page = await connectPage(fake.target);

  await page.type('a\n\b');

  expect(
    fake.input.filter(({ type }) => type === 'keyDown').map(({ key }) => key),
  ).toEqual(['a', 'Enter', 'Backspace']);
});

it('settles when the page is lost and refuses input after', async () => {
  const fake = fakePage();
  const page = await connectPage(fake.target);

  fake.drop();
  await page.closed;

  await expect(page.type('a')).rejects.toThrow('closed');
});

it('types no more once its input was stopped', async () => {
  const fake = fakePage();
  const page = await connectPage(fake.target);
  const stopped = new AbortController();

  const typing = page.type('abcdefgh', stopped.signal);
  stopped.abort(new Error('stopped'));

  await expect(typing).rejects.toThrow('stopped');
  expect(fake.input.length).toBeLessThan(4);
});

it('leaves a pause between keys, which the app needs to keep every letter', async () => {
  const fake = fakePage();
  const page = await connectPage(fake.target);
  const started = performance.now();

  await page.type('abcd');

  expect(performance.now() - started).toBeGreaterThan(90);
});

const watching = (): AbortSignal => {
  const abort = new AbortController();

  onTestFinished(() => abort.abort());

  return abort.signal;
};

it('films the screen for a viewer, from a keyframe', async () => {
  const fake = fakePage();
  const page = await connectPage(fake.target);
  const frames = page.frames(watching())[Symbol.asyncIterator]();
  const first = frames.next();

  await expect.poll(() => fake.started).toHaveLength(1);
  const [viewer = ''] = fake.started;
  fake.film(viewer, { data: new Uint8Array([7]) });
  fake.film('someone else', { keyframe: true, data: new Uint8Array([8]) });
  fake.film(viewer, { keyframe: true, data: new Uint8Array([9]) });

  await expect(first).resolves.toEqual({
    done: false,
    value: {
      keyframe: true,
      width: 786,
      height: 1704,
      data: Buffer.from([9]),
    },
  });
});

it('starts the video again when opening an app loaded the page again', async () => {
  const fake = fakePage();
  const page = await connectPage(fake.target);
  const frames = page.frames(watching())[Symbol.asyncIterator]();
  const first = frames.next();

  await expect.poll(() => fake.started, { timeout: 4_000 }).toHaveLength(2);
  const [viewer = '', again] = fake.started;
  expect(again).toBe(viewer);
  fake.film(viewer, { keyframe: true });
  await expect(first).resolves.toMatchObject({ value: { keyframe: true } });
});

it('stops every video before it leaves a page that runs on', async () => {
  const fake = fakePage();
  const page = await connectPage(fake.target);

  const frames = [1, 2].map(() =>
    page.frames(watching())[Symbol.asyncIterator]().next(),
  );

  await expect.poll(() => fake.started).toHaveLength(2);
  page.close();

  await page.closed;
  await expect(Promise.all(frames)).resolves.toMatchObject([
    { done: true },
    { done: true },
  ]);

  const stopped = fake.ran.slice(-2).join();

  for (const viewer of fake.started)
    expect(stopped).toContain(`argoVideos?.get("${viewer}")`);
});

it('goes on filming after a call that is not a frame', async () => {
  const fake = fakePage();
  const page = await connectPage(fake.target);
  const first = page.frames(watching())[Symbol.asyncIterator]().next();

  await expect.poll(() => fake.started).toHaveLength(1);
  fake.say({
    method: 'Runtime.bindingCalled',
    params: { name: 'argoFrame', payload: '{' },
  });
  fake.film(fake.started[0] ?? '', { keyframe: true });

  await expect(first).resolves.toMatchObject({ value: { keyframe: true } });
});

it('stops filming when its viewer leaves, and ends the video with the page', async () => {
  const fake = fakePage();
  const page = await connectPage(fake.target);
  const abort = new AbortController();
  const left = page.frames(abort.signal)[Symbol.asyncIterator]().next();

  await expect.poll(() => fake.started).toHaveLength(1);
  abort.abort();
  await expect(left).resolves.toMatchObject({ done: true });
  await expect.poll(() => fake.ran.at(-1)).toContain('argoVideos?.get');

  const lost = page.frames(watching())[Symbol.asyncIterator]().next();
  await expect.poll(() => fake.started).toHaveLength(2);
  fake.drop();
  await expect(lost).resolves.toMatchObject({ done: true });
});
