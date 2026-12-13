import type {
  Microphone,
  ConversationCue,
  ConversationEnvironment,
  PcmClock,
  VoicePeer,
  VoicePlayback,
} from '../../src/features/conversation/types/conversation-environment';

// The connection hands the stream straight to the environment, so a test never reads from it.
const conversationStream: MediaStream = Object.create(null);

class FakeMicrophone implements Microphone {
  public stopped = false;
  public muted = false;
  // How much the sound is raised or lowered before it is sent; 1 sends it as it is.
  public gain = 1;

  // null is the system's microphone.
  public constructor(public readonly device: string | null) {}

  public stop(): void {
    this.stopped = true;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public setGain(gain: number): void {
    this.gain = gain;
  }

  public level(): number {
    return this.muted ? 0 : 0.4;
  }

  public spectrum(into: Float32Array): void {
    into.fill(this.level());
  }
}

class FakePlayback implements VoicePlayback {
  public stopped = false;
  public volume = 1;
  // How many times the volume was set, the same value included.
  public volumeSets = 0;
  // null is the system's speaker.
  public speaker: string | null = null;

  public stop(): void {
    this.stopped = true;
  }

  public setVolume(volume: number): void {
    this.volume = volume;
    this.volumeSets += 1;
  }

  public setSpeaker(speaker: string | null): void {
    this.speaker = speaker;
  }

  // How loud the voice is now; a test lowers it to 0 when the voice falls silent.
  public voiceLevel = 0.7;

  public level(): number {
    return this.voiceLevel;
  }

  public spectrum(into: Float32Array): void {
    into.fill(this.level());
  }
}

class FakePeer implements VoicePeer {
  public answered: string | undefined;
  public closed = false;
  public microphoneMuted = false;
  // The microphone whose sound goes up now.
  public sending: Microphone | undefined;
  // How often the sound sent up was replaced without a new offer.
  public replaced = 0;
  // The clock a PCM call runs on.
  public pcm: PcmClock | undefined;
  private listener: ((stream: MediaStream) => void) | undefined;

  public usePcm(clock: PcmClock): void {
    this.pcm = clock;
  }
  private failed: (() => void) | undefined;
  private connected: (() => void) | undefined;

  public onFailure(listener: () => void): void {
    this.failed = listener;
  }

  public fail(): void {
    this.failed?.();
  }

  public onConnected(listener: () => void): void {
    this.connected = listener;
  }

  // Media reaches the provider.
  public connect(): void {
    this.connected?.();
  }

  public offer(microphone: Microphone): Promise<string> {
    this.sending = microphone;

    return Promise.resolve('v=0 offer');
  }

  public replaceMicrophone(microphone: Microphone): Promise<void> {
    this.sending = microphone;
    this.replaced += 1;

    return Promise.resolve();
  }

  public setMicrophoneMuted(muted: boolean): void {
    this.microphoneMuted = muted;
  }

  public accept(answer: string): Promise<void> {
    this.answered = answer;

    return Promise.resolve();
  }

  public onVoice(listener: (stream: MediaStream) => void): void {
    this.listener = listener;
  }

  public voiceArrives(): void {
    this.listener?.(conversationStream);
  }

  public close(): void {
    this.closed = true;
  }
}

export class FakeEnvironment implements ConversationEnvironment {
  // Every peer made, oldest first; the latest is `peer`.
  public readonly peers: FakePeer[] = [];
  // Each call opens a new microphone, as the browser does, so the latest one is the call's.
  public microphone = new FakeMicrophone(null);
  // How often the microphone was opened.
  public microphonesOpened = 0;
  public readonly playback = new FakePlayback();
  // Microphones that were taken out: opening one fails, as the browser's exact constraint does.
  public readonly missing = new Set<string>();

  public constructor(private readonly refuse = false) {}

  // The rate the latest microphone was opened at; undefined for a media-track call.
  public microphoneRate: number | undefined;

  public openMicrophone(
    device: string | null,
    sampleRate?: number,
  ): Promise<Microphone> {
    if (this.refuses(device)) return Promise.reject(new Error('denied'));

    this.microphone = new FakeMicrophone(device);
    this.microphonesOpened += 1;
    this.microphoneRate = sampleRate;

    return Promise.resolve(this.microphone);
  }

  private refuses(device: string | null): boolean {
    return this.refuse || (device !== null && this.missing.has(device));
  }

  public createPeer(): VoicePeer {
    const peer = new FakePeer();
    this.peers.push(peer);

    return peer;
  }

  public get peer(): FakePeer {
    const peer = this.peers.at(-1);

    if (!peer) throw new Error('No peer was made');

    return peer;
  }

  public playVoice(_voice: MediaStream, speaker: string | null): VoicePlayback {
    this.playback.speaker = speaker;

    return this.playback;
  }

  // Every cue played, oldest first, with the speaker and volume it played at.
  public readonly cues: {
    cue: ConversationCue;
    speaker: string | null;
    volume: number;
    // Whether the microphone was sending sound as the cue started.
    microphoneOpen: boolean;
  }[] = [];

  public playCue(
    cue: ConversationCue,
    speaker: string | null,
    volume: number,
  ): void {
    this.cues.push({
      cue,
      speaker,
      volume,
      microphoneOpen: !this.microphone.muted && !this.microphone.stopped,
    });
  }

  // Every sample played, oldest first, and the playback of the latest.
  public readonly samplesPlayed: string[] = [];
  public samplePlayback = new FakePlayback();

  public playSample(url: string, speaker: string | null): VoicePlayback {
    this.samplesPlayed.push(url);
    this.samplePlayback = new FakePlayback();
    this.samplePlayback.speaker = speaker;

    return this.samplePlayback;
  }
}
