import type { VoiceLevels } from '../types/conversation-connection';

interface Stat {
  type?: string;
  kind?: string;
  mediaType?: string;
  audioLevel?: number;
}

interface StatsReport {
  forEach: (each: (stat: Stat) => void) => void;
}

const levelOf = (value: number | undefined): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : 0;

// The native Conversation Band reads the sent microphone and received voice levels.
function peerAudioLevelsOf(report: StatsReport): VoiceLevels {
  const levels = { input: 0, output: 0 };

  report.forEach((stat) => {
    if (stat.kind !== 'audio' && stat.mediaType !== 'audio') return;

    if (stat.type === 'media-source') levels.input = levelOf(stat.audioLevel);

    if (stat.type === 'inbound-rtp') levels.output = levelOf(stat.audioLevel);
  });

  return levels;
}

// The band smooths between readings on the UI thread, so ten a second move it as well as twenty did.
const levelSampleIntervalMs = 100;

export class PhoneLevelSampler {
  private closed = false;
  // A read still out: the next one waits for it, so slow stats never pile up on the JS thread.
  private reading = false;
  private timer: ReturnType<typeof setInterval> | undefined;

  public constructor(
    private readonly readStats: () => Promise<StatsReport>,
    private readonly levels: VoiceLevels,
  ) {}

  public start(): void {
    if (this.closed || this.timer !== undefined) return;

    this.timer = setInterval(() => {
      if (this.reading) return;
      this.reading = true;
      void this.sample()
        .catch(() => {})
        .finally(() => {
          this.reading = false;
        });
    }, levelSampleIntervalMs);
  }

  private async sample(): Promise<void> {
    const report = await this.readStats();

    if (this.closed) return;

    const { input, output } = peerAudioLevelsOf(report);
    this.levels.input = input;
    this.levels.output = output;
  }

  public stop(): void {
    this.closed = true;
    clearInterval(this.timer);
    this.levels.input = 0;
    this.levels.output = 0;
  }
}
