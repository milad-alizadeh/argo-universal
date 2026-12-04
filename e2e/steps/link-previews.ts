import type { Page } from '@playwright/test';
import { z } from 'zod';
import { expect } from '../fixtures';
import { Given, Then, When } from './fixtures';

const videoHref = 'https://youtu.be/testing1234';

const PreviewQuery = z.object({
  id: z.number(),
  params: z.object({
    path: z.literal('linkPreview.get'),
    input: z.object({ href: z.literal(videoHref) }),
  }),
});

const previewReads = new WeakMap<Page, number>();

Given(
  'the Server returns a video preview with the title {string}',
  async ({ page, server }, title: string) => {
    previewReads.set(page, 0);
    await page.routeWebSocket(
      (url) => url.host === new URL(server.httpUrl).host,
      (app) => {
        const upstream = app.connectToServer();

        app.onMessage((message) => {
          if (
            typeof message !== 'string' ||
            (!message.startsWith('{') && !message.startsWith('['))
          ) {
            upstream.send(message);

            return;
          }

          const frame: unknown = JSON.parse(message);
          const requests = Array.isArray(frame) ? frame : [frame];
          const remaining = requests.filter((request) => {
            const parsed = PreviewQuery.safeParse(request);

            if (!parsed.success) return true;
            previewReads.set(page, (previewReads.get(page) ?? 0) + 1);
            app.send(
              JSON.stringify({
                id: parsed.data.id,
                result: { data: { kind: 'web', title, domain: 'youtu.be' } },
              }),
            );

            return false;
          });

          if (remaining.length)
            upstream.send(
              Array.isArray(frame) ? JSON.stringify(remaining) : message,
            );
        });
      },
    );
  },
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

When('I hover the video link in the Feed', async ({ page }) => {
  await page
    .getByTestId('feed-scroll')
    .getByRole('link', { name: 'the video' })
    .hover();
});

Then(
  'the Link preview shows {string} after one Server read',
  async ({ page }, title: string) => {
    await expect(
      page.getByRole('dialog', { name: 'Link preview' }),
    ).toContainText(title);
    expect(previewReads.get(page)).toBe(1);
  },
);
