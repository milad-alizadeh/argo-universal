import {
  LocalMedia,
  LocalMediaInput,
  VideoPoster,
  VideoPosterInput,
} from '@repo/contracts';
import { publicProcedure, router, routerFactory } from '../rpc';
import { copyLocalMedia, type LocalMediaDeps } from './local-media';
import { createVideoPoster } from './video-poster';

export type MediaDeps = LocalMediaDeps & {
  logSessionResult?: (message: string) => void;
};

export const createMediaRouter = routerFactory((deps: MediaDeps) => {
  const videoPoster = createVideoPoster({
    ...deps,
    log: deps.logSessionResult ?? ((): void => {}),
  });

  return router({
    local: publicProcedure
      .input(LocalMediaInput)
      .output(LocalMedia)
      // A query, as `linkPreview.get` is: the copy is named by its bytes, so asking again stores nothing new.
      .query(async ({ input }) => {
        const stored = await copyLocalMedia(deps, input);

        return stored && { blob: stored };
      }),
    poster: publicProcedure
      .input(VideoPosterInput)
      .output(VideoPoster)
      .query(({ input }) => videoPoster(input.blobId)),
  });
});
