import { afterEach, describe, expect, it } from 'vitest';
import { sessionConversation } from '../utils/session-conversation';
import {
  callIn,
  inputOf,
  statusOf,
} from '../utils/session-conversation.test.mocks';
import {
  placedConversation,
  withPlacedConversation,
} from './placed-conversation';

const idle = statusOf(null);

const serverCall = callIn('session-1');

afterEach(() => placedConversation.release('server-1', 'session-1'));

describe('a call placed before the Server has it', () => {
  it('shows as connecting in its Session from the press', () => {
    const status = withPlacedConversation(idle, 'session-1');

    expect(status.conversation).toMatchObject({
      sessionId: 'session-1',
      status: 'connecting',
      state: 'none',
    });
  });

  it("gives way to the Server's call once the Server has one", () => {
    const status = withPlacedConversation(
      { ...idle, conversation: serverCall },
      'session-1',
    );

    expect(status.conversation).toBe(serverCall);
  });

  it('shows the status edge and End in its Session at once', () => {
    const view = sessionConversation(
      inputOf(withPlacedConversation(idle, 'session-1'), 'session-1'),
    );

    expect(view.edge?.call.status).toBe('connecting');
    expect(view.composer?.kind).toBe('connecting');
  });

  it('is let go only by its own Session', () => {
    placedConversation.place('server-1', 'session-1');
    placedConversation.release('server-1', 'session-2');
    placedConversation.release('server-2', 'session-1');
    expect(placedConversation.holds('server-2', 'session-1')).toBe(false);
    expect(placedConversation.holds('server-1', 'session-1')).toBe(true);

    placedConversation.release('server-1', 'session-1');
    expect(placedConversation.read()).toBeNull();
  });
  it('keeps a newer placement when a canceled offer in the same Session finishes', () => {
    const older = placedConversation.place('server-1', 'session-1');
    placedConversation.release('server-1', 'session-1');
    const newer = placedConversation.place('server-1', 'session-1');

    placedConversation.finish(older);

    expect(older.signal.aborted).toBe(true);
    expect(newer.signal.aborted).toBe(false);
    expect(placedConversation.holds('server-1', newer.sessionId)).toBe(true);
  });
});
