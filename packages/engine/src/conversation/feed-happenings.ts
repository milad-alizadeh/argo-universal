import { messageText, type FeedStreamEvent } from '../feed';
import type { SessionHappening } from './session-link';

type Row = Extract<FeedStreamEvent, { type: 'row.upsert' }>['row'];

type Tracked = {
  kind: 'agent' | 'person';
  text: string;
  turnId: string | null;
};

const tracked = (row: Row): Tracked | undefined => {
  const { turnId } = row;

  if (row.sessionUpdate === 'agent_message')
    return { kind: 'agent', text: messageText(row.content), turnId };

  return row.sessionUpdate === 'user_message'
    ? { kind: 'person', text: messageText(row.content), turnId }
    : undefined;
};

// What the person and the voice say, written by the Conversation. The Agent may still be mid-message under them.
const spokenRows: ReadonlySet<string> = new Set([
  'person_transcript',
  'voice_transcript',
]);

const happeningOf = (
  id: string,
  { kind, text, turnId }: Tracked,
  voiceTurnId: string | null,
): SessionHappening => {
  if (kind === 'person') return { type: 'person.typed', text };

  const message: SessionHappening = {
    type: 'agent.message',
    id,
    text,
    turnless: turnId === null,
  };

  if (turnId !== null) message.turnId = turnId;

  if (turnId !== null && turnId === voiceTurnId) message.voicePrompted = true;

  return message;
};

/*
 * An Agent message grows while the Agent streams into it. One outside any Turn is written settled at once (ADR-0024);
 * one inside a Turn settles only when the Turn ends, which can be minutes after the Agent finished saying it.
 */
const grows = (row: Row, seen: Tracked): boolean =>
  seen.kind === 'agent' && (seen.turnId === null || row.state === 'open');

/*
 * Reads a Session's Feed changes as the words the voice cares about: an Agent message and a Prompt the person typed.
 * Each row is reported once; Tool calls, thoughts and Notices are not reported at all. A Turn's end comes from the
 * Session, not from its Feed. An Agent message is held while it grows and reported once it goes quiet, another row
 * starts or it settles, so a Turn that runs on after its answer does not keep that answer from the voice. A transcript
 * row is not the Agent moving on, so it releases nothing.
 */
export class FeedHappenings {
  private readonly rows = new Map<string, Tracked>();
  private readonly reported = new Set<string>();
  private readonly growing = new Set<string>();
  private voiceTurnId: string | null = null;

  public read(events: readonly FeedStreamEvent[]): SessionHappening[] {
    return events.flatMap((event) => this.one(event));
  }

  // Whether an Agent message is still held, waiting to go quiet.
  public get holding(): boolean {
    return this.growing.size > 0;
  }

  // The held Agent messages went quiet: each is reported as it now reads.
  public quiet(): SessionHappening[] {
    return [...this.growing].flatMap((id) => this.release(id));
  }

  private one(event: FeedStreamEvent): SessionHappening[] {
    if (event.type === 'row.upsert') return this.upsert(event.row);

    return event.type === 'row.append' ? this.append(event) : this.patch(event);
  }

  private patch(
    event: Extract<FeedStreamEvent, { type: 'row.patch' }>,
  ): SessionHappening[] {
    return event.set['state'] === 'settled' ? this.release(event.id) : [];
  }

  private upsert(row: Row): SessionHappening[] {
    const seen = tracked(row);

    const earlier = spokenRows.has(row.sessionUpdate)
      ? []
      : this.othersThan(row.id);

    if (
      row.sessionUpdate === 'prompt_message' &&
      row._meta.argo.sender.type === 'conversation'
    )
      this.voiceTurnId = row.turnId;

    if (!seen) return earlier;
    this.rows.set(row.id, seen);

    return [...earlier, ...this.taken(row, seen)];
  }

  private taken(row: Row, seen: Tracked): SessionHappening[] {
    if (grows(row, seen)) return this.hold(row.id);

    return row.state === 'settled' ? this.settle(row.id) : [];
  }

  private hold(id: string): SessionHappening[] {
    if (!this.reported.has(id)) this.growing.add(id);

    return [];
  }

  // A new row means the Agent moved on from the messages it was growing.
  private othersThan(id: string): SessionHappening[] {
    return [...this.growing]
      .filter((held) => held !== id)
      .flatMap((held) => this.release(held));
  }

  private release(id: string): SessionHappening[] {
    this.growing.delete(id);

    return this.settle(id);
  }

  private append(
    event: Extract<FeedStreamEvent, { type: 'row.append' }>,
  ): SessionHappening[] {
    const row = this.rows.get(event.id);

    if (row && event.field === 'content.0.text') row.text += event.text;

    return [];
  }

  private settle(id: string): SessionHappening[] {
    const row = this.rows.get(id);

    return row ? this.once(id, happeningOf(id, row, this.voiceTurnId)) : [];
  }

  private once(id: string, happening: SessionHappening): SessionHappening[] {
    if (this.reported.has(id)) return [];
    this.reported.add(id);

    return [happening];
  }
}
