import type { LinkPreviewData } from '@repo/contracts';
import {
  LinkPreviewCard,
  LinkPreviewContext,
  type LinkPreviewCardData,
  type LinkPreviewContentProps,
} from '@repo/kit/primitives/overlays/link-preview';
import type { ReactNode } from 'react';
import { useBlobUrl } from '#features/connection';
import { useBlobRefSource, useLinkPreviewQuery } from '#features/feed';

const source = { Content: ServerPreview };

export function LinkPreviewProvider({
  children,
}: {
  children: ReactNode;
}): ReactNode {
  return <LinkPreviewContext value={source}>{children}</LinkPreviewContext>;
}

function ServerPreview({ href, children }: LinkPreviewContentProps): ReactNode {
  const { data } = useLinkPreviewQuery(href);

  return children(data ? <ServerPreviewCard data={data} /> : null);
}

function ServerPreviewCard({ data }: { data: LinkPreviewData }): ReactNode {
  const blobUrl = useBlobUrl();

  const image = useBlobRefSource(
    blobUrl,
    data.kind === 'web' ? data.image : undefined,
  );

  const icon = useBlobRefSource(
    blobUrl,
    data.kind === 'web' ? data.icon : undefined,
  );

  const avatar = useBlobRefSource(
    blobUrl,
    data.kind === 'web' ? undefined : data.avatar,
  );

  const card: LinkPreviewCardData =
    data.kind === 'web'
      ? { ...data, image: image || undefined, icon: icon || undefined }
      : { ...data, avatar: avatar || undefined };

  return <LinkPreviewCard data={card} />;
}
