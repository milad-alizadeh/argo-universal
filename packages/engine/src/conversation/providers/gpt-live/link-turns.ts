import type { ConversationProviderEvent } from '../../provider';

export type Speaker = 'person' | 'voice';

export type Utterance = {
  id: string;
  text: string;
  startMs?: number;
  endMs?: number;
};

// An open turn, with the words last reported as its final.
type OpenTurn = Utterance & { speaker: Speaker; reported: string };

type SpeakingTurn = { speaker: Speaker; id: string };

const speechOf = (
  speaker: Speaker,
  speaking: boolean,
): ConversationProviderEvent =>
  speaker === 'person'
    ? { type: 'person.speaking', speaking }
    : { type: 'speaking', speaking };

const transcriptType = {
  person: 'person.transcript',
  voice: 'voice.transcript',
} as const;

const transcriptOf = (
  { speaker, id }: OpenTurn,
  text: string,
  final: boolean,
): ConversationProviderEvent => ({
  type: transcriptType[speaker],
  id,
  text,
  final,
});

// An open turn's words so far, as a partial under the turn's id, which its final is stored under too.
function partialOf(turn: OpenTurn): ConversationProviderEvent[] {
  const said = turn.text.trimStart();

  return said ? [transcriptOf(turn, said, false)] : [];
}

/*
 * The turns still open, with each one's transcript so far: `turn.created` starts it and each `turn.delta` adds to it.
 * Each reports the turn's words so far as a partial under the turn's id, so the App draws the partial and the final as one row.
 * Live calls showed the two always add up to the transcript `turn.done` gives, so they stand in for it, and no spoken words are lost:
 * a new turn settles every open turn's words so far, in spoken order; a turn done without a transcript keeps the words heard in it; the call closing settles them all.
 * A turn settled early is reported again only when its words changed, under the same id, so its row is updated rather than doubled.
 */
export class SpokenTurns {
  private readonly open = new Map<Speaker, OpenTurn>();
  private readonly everOpened = new Set<string>();
  private speaking: SpeakingTurn | null = null;
  private personStartedDuringVoice?: number;

  // A new turn; it supersedes the speaker's open turn, and cuts the other speaker's short.
  public opened(
    speaker: Speaker,
    turn: Utterance,
  ): ConversationProviderEvent[] {
    const said = this.others(turn.id).flatMap((open) => this.settle(open));
    const opened = { ...turn, speaker, reported: '' };

    if (speaker === 'voice') this.personStartedDuringVoice = undefined;
    this.open.set(speaker, opened);
    this.everOpened.add(turn.id);

    return [...said, ...partialOf(opened), ...this.startSpeaking(opened)];
  }

  // Whether the turn began while the link was there to hear it.
  public heardOpening(turnId: string): boolean {
    return this.everOpened.has(turnId);
  }

  public heardPerson(startMs: number): void {
    const voiceStarted = this.open.get('voice')?.startMs;

    if (
      this.speaking?.speaker !== 'voice' ||
      voiceStarted === undefined ||
      startMs < voiceStarted
    )
      return;

    this.personStartedDuringVoice = Math.min(
      this.personStartedDuringVoice ?? startMs,
      startMs,
    );
  }

  public grew(turnId: string, delta: string): ConversationProviderEvent[] {
    return [...this.open.values()]
      .filter((turn) => turn.id === turnId)
      .flatMap((turn) => {
        turn.text += delta;

        return partialOf(turn);
      });
  }

  // The turn as done: its own transcript, else the words heard in it.
  public done(speaker: Speaker, turn: Utterance): ConversationProviderEvent[] {
    const open = this.matching(speaker, turn.id);

    if (this.open.get(speaker)?.id === turn.id) this.open.delete(speaker);

    const said = this.settle({
      ...open,
      text: turn.text.trim() ? turn.text : open.text,
    });

    const completed =
      this.speaking?.speaker === 'voice' &&
      speaker === 'voice' &&
      this.speaking.id === turn.id;

    const interrupted =
      completed &&
      turn.endMs !== undefined &&
      this.personStartedDuringVoice !== undefined &&
      this.personStartedDuringVoice < turn.endMs;

    return [
      ...said,
      ...(completed && !interrupted
        ? [{ type: 'voice.turn.completed' as const, id: turn.id }]
        : []),
      ...this.stopSpeaking(speaker, turn.id, interrupted),
    ];
  }

  // The call closing: every open turn keeps what it said so far.
  public closing(): ConversationProviderEvent[] {
    const said = this.others('').flatMap((open) => this.settle(open));

    this.open.clear();

    return said;
  }

  private others(turnId: string): OpenTurn[] {
    return [...this.open.values()].filter((open) => open.id !== turnId);
  }

  private startSpeaking({
    speaker,
    id,
  }: SpeakingTurn): ConversationProviderEvent[] {
    const previous = this.speaking?.speaker;
    this.speaking = { speaker, id };

    if (!previous || previous === speaker) return [speechOf(speaker, true)];

    return previous === 'voice'
      ? [
          speechOf('person', true),
          { type: 'speaking', speaking: false, interrupted: true },
        ]
      : [speechOf('person', false), speechOf('voice', true)];
  }

  private stopSpeaking(
    speaker: Speaker,
    id: string,
    interrupted: boolean,
  ): ConversationProviderEvent[] {
    if (this.speaking?.speaker !== speaker || this.speaking.id !== id)
      return [];

    this.speaking = null;

    return interrupted
      ? [{ type: 'speaking', speaking: false, interrupted: true }]
      : [speechOf(speaker, false)];
  }

  // The open turn under `turnId`, or a fresh one when it was never seen open.
  private matching(speaker: Speaker, turnId: string): OpenTurn {
    const open = this.open.get(speaker);

    return open?.id === turnId
      ? open
      : { id: turnId, text: '', speaker, reported: '' };
  }

  private settle(turn: OpenTurn): ConversationProviderEvent[] {
    const text = turn.text.trim();

    if (!text || text === turn.reported) return [];
    turn.reported = text;

    return [transcriptOf(turn, text, true)];
  }
}
