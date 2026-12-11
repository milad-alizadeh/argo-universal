import type { LinkPreviewData } from '@repo/contracts';
import { createRejectionCounter } from '@repo/machine-log';
import { LRUCache } from 'lru-cache';
import { PreviewUnavailable } from './preview-unavailable';

const rejections = createRejectionCounter('Link preview');

type Preview = { data: LinkPreviewData | null };

type FetchPreview = (href: string) => Promise<LinkPreviewData | null>;

const cacheLimit = 256;

const requestLimit = 8;

const cacheMs = 300_000;

const failureMs = 30_000;

// An issue or pull request changes state, so a hover a few seconds later asks GitHub again.
const gitItemMs = 10_000;

const gitItemKinds = new Set<LinkPreviewData['kind']>(['issue', 'pullRequest']);

// Per-Server, bounded and single-flight. Failed previews are cached briefly to avoid hammering a host.
export class PreviewCache {
  // In-flight requests stay reserved even if the LRU evicts their placeholders.
  private readonly pending = new Map<string, Promise<LinkPreviewData | null>>();

  private readonly entries = new LRUCache<string, Preview>({
    max: cacheLimit,
    perf: { now: (): number => Date.now() },
    ttlResolution: 0,
    ignoreFetchAbort: true,
    fetchMethod: async (href, _stale, { options }): Promise<Preview> => {
      const data = await this.read(href);

      options.ttl = lifetime(data);

      return { data };
    },
  });

  public constructor(private readonly fetch: FetchPreview) {}

  public async get(href: string): Promise<LinkPreviewData | null> {
    const fresh = this.entries.getRemainingTTL(href) > 0;

    if (!fresh && this.pending.size >= requestLimit && !this.pending.has(href))
      return null;

    const preview = await this.entries.forceFetch(href, {
      forceRefresh: !fresh,
    });

    return preview.data;
  }

  private read(href: string): Promise<LinkPreviewData | null> {
    const pending = this.pending.get(href);

    if (pending) return pending;

    const work = Promise.resolve()
      .then(() => this.fetch(href))
      .catch(noPreview)
      .finally(() => this.pending.delete(href));

    this.pending.set(href, work);

    return work;
  }
}

// A page that cannot give a preview is expected. Any other failure is a fault: it is reported and counted, and the link shows no preview.
function noPreview(cause: unknown): null {
  if (!(cause instanceof PreviewUnavailable))
    rejections.report('Unexpected preview failure', cause);

  return null;
}

function lifetime(value: LinkPreviewData | null): number {
  if (!value) return failureMs;

  return gitItemKinds.has(value.kind) ? gitItemMs : cacheMs;
}
