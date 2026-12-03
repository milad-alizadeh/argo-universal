import {
  DiffImages,
  DiffImagesInput,
  LocalMedia,
  LocalMediaInput,
  MessageImageInput,
  VideoPoster,
  VideoPosterInput,
} from '@repo/contracts';
import { publicProcedure, router, routerFactory } from '../rpc';
import { readSessionDiffImages } from './diff-images';
import { copyLocalMedia, type LocalMediaDeps } from './local-media';
import { copyMessageImage, type MessageImageDeps } from './message-images';
import { createVideoPoster } from './video-poster';

export type MediaDeps = LocalMediaDeps &
  MessageImageDeps & {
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
    messageImage: publicProcedure
      .input(MessageImageInput)
      .output(LocalMedia)
      .query(async ({ input }) => {
        const blob = await copyMessageImage(deps, input);

        return blob && { blob };
      }),
    // A query for the same reason: each side is named by its bytes, so reading a Change again stores nothing new.
    diffImages: publicProcedure
      .input(DiffImagesInput)
      .output(DiffImages)
      .query(({ input }) => readSessionDiffImages(deps, input)),
    poster: publicProcedure
      .input(VideoPosterInput)
      .output(VideoPoster)
      .query(({ input }) => videoPoster(input.blobId)),
  });
});
