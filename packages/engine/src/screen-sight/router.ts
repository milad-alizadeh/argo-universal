import {
  ScreenShareState,
  ScreenSightReply,
  ScreenSightStreamEvent,
} from '@repo/contracts/operations';
import { z } from 'zod';
import { publicProcedure, router, routerFactory, zAsyncIterable } from '../rpc';
import type { ScreenSight } from './screen-sight';

export interface ScreenSightDeps {
  screenSight: ScreenSight;
}

// App plumbing (ADR-0044): an App listens for capture requests and answers each one it hears.
export const createScreenSightRouter = routerFactory(
  ({ screenSight }: ScreenSightDeps) =>
    router({
      requests: publicProcedure
        .output(zAsyncIterable({ yield: ScreenSightStreamEvent }))
        .subscription(({ ctx, signal }) =>
          screenSight.requests(ctx.connection, signal),
        ),
      answer: publicProcedure
        .input(ScreenSightReply)
        .output(z.void())
        .mutation(({ ctx, input }): void =>
          screenSight.answer(ctx.connection, input),
        ),
      // The App's Screen share started for a Session, or stopped; the frames stay on the Device.
      share: publicProcedure
        .input(ScreenShareState)
        .output(z.void())
        .mutation(({ ctx, input }): void =>
          screenSight.share(ctx.connection, input),
        ),
    }),
);
