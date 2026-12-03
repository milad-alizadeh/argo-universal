import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import type { ComposerConversation } from '#features/composer';
import { FakeConversationConnection } from '../../../../mocks/conversation/fake-conversation-connection';
import type { ConversationEdgeProps } from '../components/conversation-edge/conversation-edge';
import { conversationLevel } from '../types/conversation-connection';
import { sessionConversation } from './session-conversation';
import {
  sessionPageConversation,
  type SessionPageConversation,
} from './session-conversation-page';
import { callIn, inputOf, statusOf } from './session-conversation.test.mocks';

const edge: ReactNode = 'the status';

// Stands in for drawing the status, which needs the UI: it puts the status on a call's slot when there is one.
const drawn = (
  slot: ComposerConversation | undefined,
  status: ConversationEdgeProps | undefined,
  level: (() => number) | undefined,
): ComposerConversation | undefined =>
  slot && status && (slot.kind === 'connecting' || slot.kind === 'connected')
    ? { ...slot, edge, ...(level && { level }) }
    : slot;

const pageOf = (
  call: ReturnType<typeof callIn> | null,
  connection: FakeConversationConnection | null = new FakeConversationConnection(),
  readsLevels = true,
): SessionPageConversation =>
  sessionPageConversation(
    connection,
    sessionConversation(inputOf(statusOf(call), 's1')),
    {
      drawEdge: drawn,
      ...(readsLevels && { level: () => conversationLevel(connection) }),
    },
  );

describe("the Session page's Conversation slot", () => {
  it('is named `conversation`, as the Composer props read it, with the status on its edge while a call runs here', () => {
    const page = pageOf(callIn('s1'));

    expect(page.conversation).toMatchObject({ kind: 'connected', edge });
  });

  it('draws the status while the call connects', () => {
    const page = pageOf(
      callIn('s1', { status: 'connecting', startedAt: null }),
    );

    expect(page.conversation).toMatchObject({ kind: 'connecting', edge });
  });

  it('reads the louder side of the current audio through the same getter', () => {
    const connection = new FakeConversationConnection();
    const { conversation } = pageOf(callIn('s1'), connection);

    expect(conversation?.kind).toBe('connected');

    if (conversation?.kind !== 'connected') throw new Error('Missing call');

    const read = conversation.level;

    connection.input = 0.6;
    connection.output = 0.2;
    expect(read?.()).toBeCloseTo(0.6);

    connection.input = 0.1;
    connection.output = 0.8;
    expect(read?.()).toBeCloseTo(0.8);
  });

  it('hands the slot the one getter it is given, however often the page draws', () => {
    const connection = new FakeConversationConnection();
    const level = (): number => conversationLevel(connection);

    const draw = (): ComposerConversation | undefined =>
      sessionPageConversation(
        connection,
        sessionConversation(inputOf(statusOf(callIn('s1')), 's1')),
        { drawEdge: drawn, level },
      ).conversation;

    const first = draw();
    const second = draw();

    if (first?.kind !== 'connected' || second?.kind !== 'connected')
      throw new Error('Missing call');

    expect(first.level).toBe(level);
    expect(second.level).toBe(level);
  });

  it('keeps the status edge on a phone without providing a JavaScript level getter', () => {
    const connection = new FakeConversationConnection();
    const page = pageOf(callIn('s1'), connection, false);

    expect(page.conversation).toMatchObject({ kind: 'connected', edge });
    expect(page.conversation).not.toHaveProperty('level');
  });

  it('offers the voice button and no status while no call runs', () => {
    const page = pageOf(null);

    expect(page.conversation).toMatchObject({ kind: 'start' });
    expect(page.conversation).not.toHaveProperty('edge');
    expect(page.conversation).not.toHaveProperty('level');
  });

  it('points at a call in another Session and draws no status', () => {
    const page = pageOf(callIn('s-call'));

    expect(page.conversation).toMatchObject({ kind: 'elsewhere' });
    expect(page.conversation).not.toHaveProperty('edge');
    expect(page.conversation).not.toHaveProperty('level');
  });

  it('offers nothing where the App carries no audio', () => {
    expect(pageOf(callIn('s1'), null).conversation).toBeUndefined();
  });
});
