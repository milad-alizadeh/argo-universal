import type { SessionSnapshot, ToolCallUpdate } from '@repo/contracts';
import type { ClientError } from '#features/connection';
import type { FeedView } from '../view/feed-view';

export interface SessionFeed {
  loadingOlder: boolean;
  hasOlder: boolean;
  loadOlder: () => Promise<void>;
  view: FeedView | null;
  // The newest Feed revision held, which the reader has seen when the Feed's end is on screen.
  revision: number;
  // The newest revision of a row that is not the Agent's streamed text: when it moves, the Checkout may have.
  workRevision: number;
  liveToolCall: ToolCallUpdate | undefined;
  permissionToolCall: ToolCallUpdate | undefined;
  snapshot: SessionSnapshot | null;
  ready: boolean;
  // Paging history failed; a failed older page is not one.
  error: Error | null;
  retry: () => void;
  openError: Error | ClientError | null;
  retryOpen: () => void;
  // Opens the Feed again on its tail. Unarchive does this: the stored Feed had closed, and its Notice is in the tail.
  reload: () => void;
  resumeAfterCommand: () => void;
}
