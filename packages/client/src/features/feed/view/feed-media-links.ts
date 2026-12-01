import type { BlobRef, ContentBlock } from '@repo/contracts';
import { lexMarkdown } from '@repo/kit/lex-markdown';
import type { Token } from 'marked';

// The video sites whose own embedded player opens a link (YouTube's terms require its player, #2794).
export type HostedProvider =
  | 'youtube'
  | 'vimeo'
  | 'loom'
  | 'dailymotion'
  | 'streamable';

/*
 * A video the Feed draws as a poster that opens full screen:
 * - `blob`: a video the Server stores, such as an Attachment;
 * - `local`: a file an Agent named on the Server Device, copied into a Blob when it is drawn;
 * - `hosted`: a page on a video site, played in that site's embedded player;
 * - `direct`: a video file on the web, played by the Device's own player.
 */
export type FeedVideoSource =
  | { kind: 'blob'; blob: BlobRef; name: string }
  | { kind: 'local'; path: string; name: string }
  | {
      kind: 'hosted';
      provider: HostedProvider;
      href: string;
      embedUrl: string;
    }
  | { kind: 'direct'; href: string; name: string };

// An image an Agent named by its path on the Server Device, which a phone cannot open by that path (#2792).
export interface LocalImageSource {
  kind: 'local-image';
  path: string;
  name: string;
}

// An image on the web, which the Device loads itself, as a browser would.
export interface WebImageSource {
  kind: 'web-image';
  href: string;
  name: string;
}

export type FeedImageSource = LocalImageSource | WebImageSource;

export type FeedMediaSource = FeedVideoSource | FeedImageSource;

const videoExtensions = new Set(['mp4', 'm4v', 'mov', 'webm']);

const streamExtensions = new Set(['m3u8']);

const imageExtensions = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp']);

const extensionOf = (path: string): string =>
  /\.(\w{1,5})$/.exec(path)?.[1]?.toLowerCase() ?? '';

const nameOf = (path: string): string => {
  const name = path.split('/').at(-1);

  return name === undefined || name === '' ? path : name;
};

const safeDecode = (text: string): string | null => {
  try {
    return decodeURIComponent(text);
  } catch {
    return null;
  }
};

// An absolute path on the Server Device, written plainly or as a `file://` URI.
export function localPath(href: string): string | null {
  if (href.startsWith('file://')) {
    const path = safeDecode(
      href.slice('file://'.length).split(/[?#]/)[0] ?? '',
    );

    return path?.startsWith('/') ? path : null;
  }

  return href.startsWith('/') && !href.startsWith('//') ? href : null;
}

const parsedUrl = (href: string): URL | null => {
  try {
    const url = new URL(href);

    return url.protocol === 'https:' || url.protocol === 'http:' ? url : null;
  } catch {
    return null;
  }
};

const hostOf = (url: URL): string => url.hostname.replace(/^(www|m)\./, '');

const videoIdPattern = /^[\w-]{6,40}$/;

const secondsPerMinute = 60;

const secondsPerHour = 3600;

// `t=1m30s`, `t=90s` or `t=90` as whole seconds.
function startSeconds(url: URL): number | null {
  const time = url.searchParams.get('t') ?? url.searchParams.get('start');
  const parts = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(time ?? '');

  if (!time || !parts) return null;

  const [hours = 0, minutes = 0, seconds = 0] = parts
    .slice(1)
    .map((part) => Number(part ?? 0));

  return hours * secondsPerHour + minutes * secondsPerMinute + seconds;
}

function youtubeId(url: URL): string | null {
  const host = hostOf(url);

  if (host === 'youtu.be') return url.pathname.split('/')[1] ?? null;

  if (host !== 'youtube.com' && host !== 'youtube-nocookie.com') return null;

  if (url.pathname === '/watch') return url.searchParams.get('v');
  const [, kind, id] = url.pathname.split('/');

  return kind === 'shorts' || kind === 'embed' || kind === 'live'
    ? (id ?? null)
    : null;
}

// Privacy-enhanced mode, inline on iOS, and playing at once since the reader pressed play to open it.
function youtubeEmbed(id: string, url: URL): string {
  const embed = new URL(`https://www.youtube-nocookie.com/embed/${id}`);
  embed.searchParams.set('playsinline', '1');
  embed.searchParams.set('autoplay', '1');
  const start = startSeconds(url);

  if (start) embed.searchParams.set('start', String(start));

  return embed.href;
}

const vimeoHosts = new Set(['vimeo.com', 'player.vimeo.com']);

// `vimeo.com/<id>/<hash>` or `player.vimeo.com/video/<id>?h=<hash>`: the id, and an unlisted video's hash.
function vimeoParts(url: URL): { id: string; hash?: string } | null {
  if (!vimeoHosts.has(hostOf(url))) return null;
  const parts = url.pathname.split('/').filter(Boolean);
  const player = hostOf(url) === 'player.vimeo.com' && parts[0] === 'video';
  const [id, segment] = player ? parts.slice(1) : parts;
  const hash = url.searchParams.get('h') ?? segment;

  if (!id || !/^\d+$/.test(id)) return null;

  return hash && /^[\da-f]+$/i.test(hash) ? { id, hash } : { id };
}

function vimeoEmbed(url: URL): string | null {
  const parts = vimeoParts(url);

  if (!parts) return null;
  const embed = new URL(`https://player.vimeo.com/video/${parts.id}`);

  if (parts.hash) embed.searchParams.set('h', parts.hash);
  embed.searchParams.set('autoplay', '1');
  embed.searchParams.set('dnt', '1');

  return embed.href;
}

interface PathEmbed {
  host: string;
  kinds: readonly string[];
  embed: (id: string) => string;
}

// A site whose links read `/<kind>/<id>`, such as `loom.com/share/<id>`.
function pathEmbed(url: URL, { host, kinds, embed }: PathEmbed): string | null {
  if (hostOf(url) !== host) return null;
  const [, kind, id] = url.pathname.split('/');

  return kind && kinds.includes(kind) && id && videoIdPattern.test(id)
    ? embed(id)
    : null;
}

const loomEmbed = (url: URL): string | null =>
  pathEmbed(url, {
    host: 'loom.com',
    kinds: ['share', 'embed'],
    embed: (id) => `https://www.loom.com/embed/${id}?autoplay=1`,
  });

const dailymotionEmbed = (url: URL): string | null =>
  pathEmbed(url, {
    host: 'dailymotion.com',
    kinds: ['video'],
    embed: (id) => `https://www.dailymotion.com/embed/video/${id}?autoplay=1`,
  });

function streamableEmbed(url: URL): string | null {
  if (hostOf(url) !== 'streamable.com') return null;
  const id = url.pathname.split('/').findLast(Boolean);

  return id && videoIdPattern.test(id)
    ? `https://streamable.com/e/${id}?autoplay=1`
    : null;
}

function hostedEmbed(
  url: URL,
): { provider: HostedProvider; embedUrl: string } | null {
  const youtube = youtubeId(url);

  if (youtube && videoIdPattern.test(youtube))
    return { provider: 'youtube', embedUrl: youtubeEmbed(youtube, url) };

  const embeds: [HostedProvider, (url: URL) => string | null][] = [
    ['vimeo', vimeoEmbed],
    ['loom', loomEmbed],
    ['dailymotion', dailymotionEmbed],
    ['streamable', streamableEmbed],
  ];

  for (const [provider, embed] of embeds) {
    const embedUrl = embed(url);

    if (embedUrl) return { provider, embedUrl };
  }

  return null;
}

function localMedia(path: string): FeedMediaSource | null {
  const extension = extensionOf(path);

  if (videoExtensions.has(extension))
    return { kind: 'local', path, name: nameOf(path) };

  return imageExtensions.has(extension)
    ? { kind: 'local-image', path, name: nameOf(path) }
    : null;
}

function webMedia(url: URL): FeedMediaSource | null {
  const hosted = hostedEmbed(url);

  if (hosted) return { kind: 'hosted', href: url.href, ...hosted };
  const extension = extensionOf(url.pathname);
  const name = nameOf(url.pathname);

  if (videoExtensions.has(extension) || streamExtensions.has(extension))
    return { kind: 'direct', href: url.href, name };

  return imageExtensions.has(extension)
    ? { kind: 'web-image', href: url.href, name }
    : null;
}

// What a link or a named path in a message shows, or null when it is not a video or an image.
export function mediaOfHref(href: string): FeedMediaSource | null {
  const path = localPath(href);

  if (path) return localMedia(path);
  const url = parsedUrl(href);

  return url ? webMedia(url) : null;
}

// Markdown's image syntax names an image whatever its address ends in; its alt text names it.
function mediaOfImage(href: string, alt: string): FeedMediaSource | null {
  const source = mediaOfHref(href);
  const url = source ? null : parsedUrl(href);
  const named = alt.trim();

  if (url)
    return {
      kind: 'web-image',
      href: url.href,
      name: named || nameOf(url.pathname),
    };

  return source && 'name' in source && named !== ''
    ? { ...source, name: named }
    : source;
}

// A token's own children: inline tokens, and a list's items.
const childTokens = (token: Token): Token[] => [
  ...('tokens' in token && Array.isArray(token.tokens) ? token.tokens : []),
  ...('items' in token && Array.isArray(token.items) ? token.items : []),
];

const sourceList = (source: FeedMediaSource | null): FeedMediaSource[] =>
  source ? [source] : [];

const textOf = (token: Token): string =>
  'text' in token ? String(token.text) : '';

// What a token names itself, or null when only its children may name something. A fenced block is code, not a reference.
function namedBy(token: Token): FeedMediaSource[] | null {
  if (token.type === 'code') return [];

  if (token.type === 'image' && 'href' in token)
    return sourceList(mediaOfImage(String(token.href), textOf(token)));

  if (token.type === 'link' && 'href' in token)
    return sourceList(mediaOfHref(String(token.href)));

  if (token.type !== 'codespan') return null;
  const text = textOf(token);

  return localPath(text) ? sourceList(mediaOfHref(text)) : [];
}

// The media a text's links, images and inline-code paths name, in reading order.
const mediaOf = (tokens: readonly Token[]): FeedMediaSource[] =>
  tokens.flatMap(
    (token): FeedMediaSource[] => namedBy(token) ?? mediaOf(childTokens(token)),
  );

const sourceKey = (source: FeedMediaSource): string => {
  if (source.kind === 'blob') return `blob:${source.blob.blobId}`;

  if (source.kind === 'hosted') return `hosted:${source.embedUrl}`;

  return source.kind === 'direct' || source.kind === 'web-image'
    ? `${source.kind}:${source.href}`
    : `${source.kind}:${source.path}`;
};

// Each medium once, in the order it was first named.
export function uniqueMedia(
  sources: readonly FeedMediaSource[],
): FeedMediaSource[] {
  const seen = new Set<string>();

  return sources.filter((source) => {
    const key = sourceKey(source);

    if (seen.has(key)) return false;
    seen.add(key);

    return true;
  });
}

// The videos and images a Markdown text names.
export function mediaInText(text: string): FeedMediaSource[] {
  if (!/https?:|file:|\//.test(text)) return [];

  return uniqueMedia(mediaOf(lexMarkdown(text)));
}

type ResourceLink = Extract<ContentBlock, { type: 'resource_link' }>;

const isVideoMime = (mime: string | undefined): boolean =>
  mime?.startsWith('video/') === true;

// A file reference that is a video: a stored one by its Blob, or one the Agent named by its path.
export function videoOfLink(link: ResourceLink): FeedVideoSource | null {
  const name = link.title ?? link.name;

  if (link.blob && (isVideoMime(link.blob.mime) || isVideoMime(link.mimeType)))
    return { kind: 'blob', blob: link.blob, name };
  const source = mediaOfHref(link.uri);

  return source?.kind === 'local' || source?.kind === 'direct'
    ? { ...source, name }
    : null;
}

export const feedMediaKey = sourceKey;

// A file reference that is a video or an image, drawn as one under its message instead of as a reference.
export function mediaOfLink(link: ResourceLink): FeedMediaSource | null {
  const video = videoOfLink(link);

  if (video) return video;
  const source = mediaOfHref(link.uri);
  const name = link.title ?? link.name;

  return source?.kind === 'local-image' || source?.kind === 'web-image'
    ? { ...source, name }
    : null;
}
