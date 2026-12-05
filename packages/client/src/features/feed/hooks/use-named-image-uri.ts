import { type NamedImage } from '../view/keyed-image';
import { useFeedMedia } from './feed-media-context';

/*
 * Where an image a message names draws from: a web image from its address, a file on the Server Device from the Blob the
 * Server copied it into. Empty until known, and for no image at all.
 */
export function useNamedImageUri(named: NamedImage | undefined): string {
  const media = useFeedMedia();
  const web = named?.source.kind === 'web-image';

  const href =
    named?.source.kind === 'web-image'
      ? named.source.href
      : (named?.source.path ?? '');

  const stored = media.useMessageImage(web ? undefined : named?.rowId, href);
  const storedUri = media.useImageSource(stored?.blob);

  return web ? href : (storedUri ?? '');
}
