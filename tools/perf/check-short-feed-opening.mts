import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { z } from 'zod';

const snapshot = z.object({
  success: z.literal(true),
  data: z.object({
    nodes: z.array(
      z.object({
        kind: z.string().optional(),
        identifier: z.string().optional(),
        rect: z.unknown(),
      }),
    ),
  }),
});

const frame = z.object({ y: z.number(), height: z.number().positive() });

// Capture with `agent-device snapshot --json` after opening a short Session, before scrolling its Feed.
const { data } = snapshot.parse(JSON.parse(readFileSync(0, 'utf8')));

const header = frame.parse(
  data.nodes.find((node) => node.kind === 'navigation-bar')?.rect,
);

const firstRow = frame.parse(
  data.nodes.find((node) => node.identifier === 'feed-column')?.rect,
);

const headerBottom = header.y + header.height;

assert.ok(
  firstRow.y >= headerBottom,
  `First Feed row starts at ${firstRow.y} pt, above the header bottom at ${headerBottom} pt`,
);

console.log(
  `First Feed row starts at ${firstRow.y} pt, with the header ending at ${headerBottom} pt`,
);
