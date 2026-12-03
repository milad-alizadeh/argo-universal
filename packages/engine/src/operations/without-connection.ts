import { appOnlyRefusal } from './app-only';
import type { CallerImplementations } from './implementations';

type ConnectionOperations = Pick<
  CallerImplementations,
  'session.queue' | 'conversation.start'
>;

// A Session caller has no App Connection, so the Operations that need one are refused rather than run without it.
export const withoutConnection: ConnectionOperations = {
  'session.queue': () => Promise.reject(appOnlyRefusal('session.queue')),
  'conversation.start': () =>
    Promise.reject(appOnlyRefusal('conversation.start')),
};
