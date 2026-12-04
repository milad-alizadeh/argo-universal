import type { Page } from '@playwright/test';
import { z } from 'zod';
import { expect } from '../fixtures';
import { Given, Then, When } from './fixtures';
import { framesMatching } from './web-socket-frames';

const videoHref = 'https://youtu.be/testing1234';

const guideHref = 'https://example.com/guide';

const PreviewQuery = z.looseObject({
  id: z.number(),
  params: z.looseObject({
    path: z.literal('linkPreview.get'),
    input: z.object({ href: z.string() }),
  }),
});

const Response = z.object({ id: z.number() });

const PreviewFailure = z.enum(['null', 'error']);

const previewReads = new WeakMap<Page, number>();

const previewReplies = new WeakMap<Page, number>();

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
  previewReplies.set(page, 0);

  await page.routeWebSocket(
    (url) => url.host === new URL(server.httpUrl).host,
    (app) => {
      const upstream = app.connectToServer();
      const replies = new Set<number>();

      app.onMessage((message) => {
        const queries = framesMatching(message, PreviewQuery).filter(
          (query) => query.params.input.href === href,
        );

        if (!queries.length) return upstream.send(message);

        const frame: unknown = JSON.parse(message.toString());
        const batch = Array.isArray(frame);

        const substituted = (batch ? frame : [frame]).map((request) => {
          const query = PreviewQuery.safeParse(request).data;

          if (!query || query.params.input.href !== href) return request;

          replies.add(query.id);
          previewReads.set(page, (previewReads.get(page) ?? 0) + 1);

          // Use a local RPC to get the production reply envelope without reaching the video site.
          return {
            ...query,
            params: { ...query.params, path: 'project.list', input: {} },
          };
        });

        upstream.send(JSON.stringify(batch ? substituted : substituted[0]));
      });

      upstream.onMessage((message) => {
        const reply = framesMatching(message, Response).find(({ id }) =>
          replies.delete(id),
        );

        if (reply)
          previewReplies.set(page, (previewReplies.get(page) ?? 0) + 1);

        app.send(reply ? JSON.stringify({ ...reply, ...answer }) : message);
      });
    },
  );
}

Given(
  'the Server returns a video preview with the title {string}',
  async ({ page, server }, title: string) =>
    mockPreview({ page, server }, videoHref, {
      result: {
        type: 'data',
        data: { kind: 'web', title, domain: 'youtu.be' },
      },
    }),
);

Given(
  'the Server returns a preview {string}',
  async ({ page, server }, answer: string) =>
    mockPreview(
      { page, server },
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

Then('the Feed shows a video and the Server has replied', async ({ page }) => {
  await expect(
    page
      .getByTestId('feed-scroll')
      .getByRole('button', { name: /^Play video,/ }),
  ).toBeVisible();
  await expect.poll(() => previewReplies.get(page)).toBe(1);
});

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
    await expect.poll(() => previewReplies.get(page)).toBe(1);
    await expect(page.getByRole('tooltip')).toHaveText(guideHref);
    await expect(
      page.getByRole('dialog', { name: 'Link preview' }),
    ).toHaveCount(0);
  },
);
