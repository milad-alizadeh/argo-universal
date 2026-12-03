import {
  maxBlobUploadBytes,
  type BlobRef,
  type MessageImageInput,
} from '@repo/contracts';
import { lexer, walkTokens } from 'marked';
import { type FeedDeps, readFeedRow } from '../feed';
import { PreviewUnavailable, readPublicImageUrl } from '../link-preview';
import { requestedPath } from './allowed-roots';
import {
  copyPostedImage,
  imageBlob,
  storeImageBlob,
  type LocalMediaDeps,
} from './local-media';

export type MessageImageDeps = Pick<
  FeedDeps,
  'readSession' | 'findFeed' | 'findWriter'
>;

function imageDestination(href: string): string | undefined {
  if (href.startsWith('//')) return undefined;
  const path = requestedPath(href);

  if (path) return path;
  const url = URL.parse(href);

  return url && ['http:', 'https:'].includes(url.protocol)
    ? url.href
    : undefined;
}

function postsImage(text: string, destination: string): boolean {
  let found = false;
  void walkTokens(lexer(text), (token): void => {
    const onlineLink = !destination.startsWith('/') && token.type === 'link';

    if (
      (token.type === 'image' || onlineLink) &&
      'href' in token &&
      imageDestination(String(token.href)) === destination
    )
      found = true;
  });

  return found;
}

export async function copyMessageImage(
  deps: LocalMediaDeps & MessageImageDeps,
  { sessionId, id, href }: MessageImageInput,
): Promise<BlobRef | null> {
  const row = readFeedRow(deps, { sessionId, id });
  const destination = imageDestination(href);

  if (
    row.sessionUpdate !== 'agent_message' ||
    row.state !== 'settled' ||
    !destination
  )
    return null;

  if (
    !row.content.some(
      (block) => block.type === 'text' && postsImage(block.text, destination),
    )
  )
    return null;

  return destination.startsWith('/')
    ? copyPostedImage(deps, destination)
    : copyOnlineImage(deps, destination);
}

async function copyOnlineImage(
  deps: LocalMediaDeps,
  href: string,
): Promise<BlobRef | null> {
  try {
    const response = await readPublicImageUrl(href, maxBlobUploadBytes);
    const image = imageBlob(deps, response.bytes);

    return image ? storeImageBlob(deps, image) : null;
  } catch (error) {
    if (error instanceof PreviewUnavailable) return null;
    throw error;
  }
}
