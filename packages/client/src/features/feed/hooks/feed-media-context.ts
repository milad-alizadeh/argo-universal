import type { BlobRef, VideoFacts } from '@repo/contracts';
import { createContext, use } from 'react';

// A hosted video's poster and title, from the Server's link preview, so the phone asks the video site for nothing until it plays.
export interface HostedPreview {
  title?: string;
  image?: BlobRef;
}

/*
 * Hooks the Session's page supplies, so a Feed row asks the Server about its media only while it is drawn, and a story draws
 * the same rows from fixtures. Each answers undefined while it waits; `useLocalMedia` answers null for a path the Server will
 * not read. The URI hooks answer an empty string until the Blob's URL is known.
 */
export interface FeedMedia {
  useVideoFacts: (blob: BlobRef | undefined) => VideoFacts | undefined;
  useLocalMedia: (path: string) => { blob: BlobRef } | null | undefined;
  useHostedPreview: (href: string | undefined) => HostedPreview | undefined;
  // Where an image Blob, such as a poster, draws from.
  useImageUri: (blob: BlobRef | undefined) => string;
  // Where a video Blob plays from; only an opened player asks, so only it starts a paired Server's read.
  useVideoUri: (blob: BlobRef | undefined) => string;
}

// Outside a Session's page, such as in a story with no fixtures, a video draws its name alone.
const notKnown = (): undefined => {};

const noUri = (): string => '';

const nothingKnown: FeedMedia = {
  useVideoFacts: notKnown,
  useLocalMedia: () => null,
  useHostedPreview: notKnown,
  useImageUri: noUri,
  useVideoUri: noUri,
};

export const FeedMediaContext = createContext<FeedMedia>(nothingKnown);

export const useFeedMedia = (): FeedMedia => use(FeedMediaContext);
