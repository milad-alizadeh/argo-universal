import type { Page } from '@playwright/test';
import { z } from 'zod';
import { expect } from '../fixtures';
import { Given, Then, When } from './fixtures';

const videoHref = 'https://youtu.be/testing1234';

const guideHref = 'https://example.com/guide';

const PreviewQuery = z.object({
  id: z.number(),
  params: z.object({
    path: z.literal('linkPreview.get'),
    input: z.object({ href: z.string() }),
  }),
});

const PreviewFailure = z.enum(['null', 'error']);

const previewReads = new WeakMap<Page, number>();

type PreviewReply =
  | {
      result: {
        type: 'data';
        data: { kind: 'web'; title: string; domain: string } | null;
      };
    }
  | {
      error: {
        message: string;
        code: number;
        data: { code: string; httpStatus: number };
      };
    };

type Served = { page: Page; server: { httpUrl: string } };

async function mockPreview(
  { page, server }: Served,
  href: string,
  answer: PreviewReply,
): Promise<void> {
  previewReads.set(page, 0);

  await page.routeWebSocket(
    (url) => url.host === new URL(server.httpUrl).host,
    (app) => {
      const upstream = app.connectToServer();

      app.onMessage((message) => {
        const text = message.toString();

        if (!text.startsWith('{') && !text.startsWith('[')) {
          upstream.send(message);

          return;
        }

        const frame: unknown = JSON.parse(text);
        const batch = Array.isArray(frame);

        const remaining = (batch ? frame : [frame]).filter((request) => {
          const parsed = PreviewQuery.safeParse(request);

          if (!parsed.success || parsed.data.params.input.href !== href)
            return true;

          previewReads.set(page, (previewReads.get(page) ?? 0) + 1);
          app.send(JSON.stringify({ id: parsed.data.id, ...answer }));

          return false;
        });

        if (remaining.length)
          upstream.send(batch ? JSON.stringify(remaining) : message);
      });
    },
  );
}

Given(
  'the Server returns a video preview with the title {string}',
  async (served, title: string) =>
    mockPreview(served, videoHref, {
      result: {
        type: 'data',
        data: { kind: 'web', title, domain: 'youtu.be' },
      },
    }),
);

Given('the Server returns a preview {string}', async (served, answer: string) =>
  mockPreview(
    served,
    guideHref,
    PreviewFailure.parse(answer) === 'null'
      ? { result: { type: 'data', data: null } }
      : {
          error: {
            message: 'The preview could not be loaded',
            code: -32603,
            data: { code: 'INTERNAL_SERVER_ERROR', httpStatus: 500 },
          },
        },
  ),
);

Then(
  'the Feed shows the preview title {string}',
  async ({ page }, title: string) => {
    await expect(
      page
        .getByTestId('feed-scroll')
        .getByRole('button', { name: 'Play video, ' + title }),
    ).toBeVisible();
  },
);

When(
  'I hover the {string} link in the Feed',
  async ({ page }, label: string) => {
    await page
      .getByTestId('feed-scroll')
      .getByRole('link', { name: label })
      .hover();
  },
);

Then(
  'the Link preview shows {string} after one Server read',
  async ({ page }, title: string) => {
    await expect(
      page.getByRole('dialog', { name: 'Link preview' }),
    ).toContainText(title);
    expect(previewReads.get(page)).toBe(1);
  },
);

Then(
  'the URL tooltip stays visible after the Server reply',
  async ({ page }) => {
    await expect.poll(() => previewReads.get(page)).toBe(1);
    await expect(page.getByRole('tooltip')).toHaveText(guideHref);
    await expect(
      page.getByRole('dialog', { name: 'Link preview' }),
    ).toHaveCount(0);
  },
);
