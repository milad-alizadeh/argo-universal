// The Engine's side of the App's WebRTC connection. Audio packets are Opus payloads, kept in memory only.
export interface GrokPeer {
  answer(offer: string): Promise<string>;
  listen(onAudio: (packet: Buffer) => void): void;
  send(packet: Buffer): void;
  dropUnplayed(): void;
  close(): void;
}

// A peer that records what it was asked, for a test that never opens a real connection.
export class ScriptedGrokPeer implements GrokPeer {
  public offer = '';
  public readonly played: Buffer[] = [];
  public drops = 0;
  public closed = false;
  private onAudio: ((packet: Buffer) => void) | undefined;

  public constructor(private readonly answerSdp = 'v=0\r\ngrok-answer') {}

  public async answer(offer: string): Promise<string> {
    this.offer = offer;

    return this.answerSdp;
  }

  public listen(onAudio: (packet: Buffer) => void): void {
    this.onAudio = onAudio;
  }

  public send(packet: Buffer): void {
    this.played.push(packet);
  }

  public dropUnplayed(): void {
    this.drops += 1;
    this.played.length = 0;
  }

  public close(): void {
    this.closed = true;
  }

  // Audio the App would have sent.
  public hear(packet: Buffer): void {
    this.onAudio?.(packet);
  }
}

// Padding packets and empty payloads are not audio. `kind` is werift's receive classification.
export function opusPayload(
  payload: Buffer,
  kind: string | undefined,
): Buffer | undefined {
  if (kind === 'padding' || payload.length === 0) return undefined;

  return payload;
}
