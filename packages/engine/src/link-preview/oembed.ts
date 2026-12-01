import { z } from 'zod';

// The three video sites whose oEmbed answers with a poster and a title without a token (#2794).
const endpoints: [RegExp, string][] = [
  [
    /^(?:www\.|m\.)?youtube\.com$|^youtu\.be$/,
    'https://www.youtube.com/oembed?format=json&url=',
  ],
  [/^(?:www\.)?vimeo\.com$/, 'https://vimeo.com/api/oembed.json?url='],
  [/^(?:www\.)?loom\.com$/, 'https://www.loom.com/v1/oembed?url='],
];

// Where a video site's own oEmbed describes the page, or nothing for every other page.
export function oembedUrl(url: URL): string | undefined {
  const endpoint = endpoints.find(([host]) => host.test(url.hostname))?.[1];

  return endpoint && `${endpoint}${encodeURIComponent(url.href)}`;
}

const OEmbedVideo = z.object({
  title: z.string().min(1),
  thumbnail_url: z.string().optional(),
  // Vimeo and Loom say how long the video runs; YouTube does not.
  duration: z.number().nonnegative().optional(),
});

export type OEmbedVideo = {
  title: string;
  image?: string;
  durationSeconds?: number;
};

// A provider's answer as the facts a poster draws, or nothing when it is not the JSON oEmbed describes.
export function readOEmbed(bytes: Buffer): OEmbedVideo | undefined {
  let json: unknown;

  try {
    json = JSON.parse(bytes.toString('utf8'));
  } catch {
    return undefined;
  }

  const parsed = OEmbedVideo.safeParse(json);

  if (!parsed.success) return undefined;
  const { title, thumbnail_url: image } = parsed.data;

  return { title, image };
}
