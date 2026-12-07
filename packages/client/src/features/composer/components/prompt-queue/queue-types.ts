import type { PromptQueue, QueuedPrompt, QueueCommand } from '@repo/contracts';
import type { ImageUrl } from '#features/feed';

export interface PromptQueueProps {
  queue: PromptQueue;
  holds: readonly string[];
  canSteer?: boolean;
  // Where a queued image is loaded from, as the Feed loads it; without it a row draws no thumbnail.
  imageUrl?: ImageUrl;
  // The time a row's queued time is said against: its clock time today, else its day.
  now?: number;
  command: (command: QueueCommand) => Promise<void>;
}

export type QueueRowProps = PromptQueueProps & {
  row: QueuedPrompt;
  index: number;
};
