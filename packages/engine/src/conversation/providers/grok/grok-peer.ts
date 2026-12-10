// The Engine's side of the App's WebRTC connection. PCM16 JSON stays in memory only.
export interface GrokPeer {
  answer(offer: string): Promise<string>;
  listen(onMessage: (message: string) => void): void;
  send(message: string): void;
  dropUnplayed(): void;
  close(): void;
}

// A peer that records what it was asked, for a test that never opens a real connection.
export class ScriptedGrokPeer implements GrokPeer {
  public offer = '';
  public readonly played: string[] = [];
  public drops = 0;
  public closed = false;
  private onMessage: ((message: string) => void) | undefined;

  public constructor(private readonly answerSdp = 'v=0\r\ngrok-answer') {}

  public async answer(offer: string): Promise<string> {
    this.offer = offer;

    return this.answerSdp;
  }

  public listen(onMessage: (message: string) => void): void {
    this.onMessage = onMessage;
  }

  public send(message: string): void {
    this.played.push(message);
  }

  public dropUnplayed(): void {
    this.drops += 1;
    this.played.length = 0;
  }

  public close(): void {
    this.closed = true;
  }

  // A data-channel message the App would have sent.
  public hear(message: string): void {
    this.onMessage?.(message);
  }
}
