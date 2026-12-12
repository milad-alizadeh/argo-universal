import { listenerSet } from '@repo/kit/listener-set';
import {
  silentSpectrum,
  type VoiceSpectrum,
  type ConversationConnection,
  type VoiceLevels,
  type ConversationMutes,
  type VoiceSound,
} from '../types/conversation-connection';
import type {
  Microphone,
  ConversationCue,
  ConversationEnvironment,
  PcmClock,
} from '../types/conversation-environment';
import { ConnectionPreview } from './connection-preview';
import {
  systemDevices,
  type ConversationDeviceChoice,
} from './conversation-device-choice';
import { ConversationMuteStore } from './conversation-mute-store';
import {
  HeldConversation,
  openChosen,
  type HeldSound,
} from './held-conversation';

const noLevels: VoiceLevels = { input: 0, output: 0 };

const percent = 100;

// Media normally reaches the provider within two seconds of the answer. Past this, the network is blocking it.
const voiceConnectLimitMs = 10_000;

/*
 * How long a cue that plays while the microphone is open stays loud enough to reach it, in milliseconds: past this the
 * cue is below -50 dBFS. Measured after the cues were normalized to -16 LUFS. The microphone sends silence until then,
 * so the provider never hears it, whatever echo cancellation the platform has. Mute plays with the microphone already
 * closed. The ended cue mutes it, and the call's audio stays up until the cue has played.
 */
const cueRingMs = { start: 950, unmute: 850 } as const;

/*
 * `call-ended.wav` is 1.1s. The cue's play() runs after `close` returns, on the call's own audio session, so the
 * microphone and peer stay until the file has played. Stopping either one deactivates that session and the cue is silent.
 */
const endedCueMs = 1_100;

// A Start pressed this long ago answers no call that connects now: the press's own placing has long given up.
const pressCueLimitMs = 30_000;

const heldSoundOf = ({ volume, microphoneGain }: VoiceSound): HeldSound => ({
  volume: volume / percent,
  gain: microphoneGain / percent,
});

/*
 * The App's side of a call on a browser or Electron page: the microphone goes up and the voice comes down.
 * A call is never recorded or stored (ADR-0064).
 */
class WebRtcConversationConnection<Stream> implements ConversationConnection {
  private offerSequence = 0;
  private pcmArmed = false;
  private pcmContext: PcmClock | undefined;
  private pcmRate: number | undefined;
  private answeredId: string | undefined;
  private failed = false;
  // The answered call's voice never reached the provider, by failure or by the limit.
  private unreached = false;
  private connected = false;
  // The call connected with its start cue heard, so its ended cue plays when it closes.
  private cued = false;
  // When the person pressed Start and heard its cue, so the call that connects from it does not play it again.
  private pressedAt: number | undefined;
  // When the ended cue of the last call has finished playing.
  private endedCueEndsAt = 0;
  // The start cue waiting for the last call's ended cue to finish.
  private delayedStartCue: ReturnType<typeof setTimeout> | undefined;
  // Resolves once the ended cue has played and the call's audio has been let go.
  private ending: Promise<void> | undefined;
  private connectLimit: ReturnType<typeof setTimeout> | undefined;
  private readonly mediaChanges = listenerSet();
  private held: HeldConversation<Stream> | undefined;
  private readonly previews = new ConnectionPreview();
  // The microphone and speaker this Device chose; every call starts on them.
  private devices = systemDevices;
  // The volume and gain the person chose; every call starts with them.
  private sound: HeldSound = { volume: 1, gain: 1 };
  private readonly buffers = silentSpectrum();
  private readonly store = new ConversationMuteStore();

  public readonly armPcm: (() => void) | undefined;

  public constructor(
    private readonly environment: ConversationEnvironment<Stream>,
    private readonly connectLimitMs = voiceConnectLimitMs,
  ) {
    if (environment.openPcm) {
      this.armPcm = (): void => {
        this.pcmArmed = true;
      };
    }
  }

  public sampleRate(): number | undefined {
    return this.pcmRate;
  }

  /*
   * A call that replaces another ends the old one silently: its ended cue would ring into the new microphone.
   * One that already ended waits out that cue first, so the next microphone does not tear it down.
   */
  public async createOffer(): Promise<string> {
    await this.letEndedCueFinish();
    this.endPreview();
    this.pcmRate = undefined;

    // The guide measures the AudioContext rate before opening the microphone, then captures at that rate.
    if (this.pcmArmed) this.pcmContext = this.environment.openPcm?.();

    this.pcmArmed = false;

    const microphone = await this.openForOffer(this.pcmContext?.sampleRate);
    const held = this.hold(microphone);
    this.watchPeer(held);

    return held.peer.offer(microphone);
  }

  private async openForOffer(sampleRate?: number): Promise<Microphone> {
    const sequence = this.offerSequence;

    const microphone = await openChosen(
      this.environment,
      this.devices.microphone,
      sampleRate,
    );

    if (sequence === this.offerSequence) return microphone;

    microphone.stop();

    throw new Error('Conversation ended before microphone capture started');
  }

  private watchPeer(held: HeldConversation<Stream>): void {
    this.held = held;
    held.peer.onConnected(() => {
      if (this.held !== held) return;

      this.connected = true;
      this.stopConnectLimit();
    });
    held.peer.onFailure?.(() => {
      if (this.held !== held) return;

      // A peer that never connected would fail the same way again on this network.
      if (this.connected) this.failed = true;
      else this.markUnreached();
      this.mediaChanges.notify();
    });
  }

  private markUnreached(): void {
    this.stopConnectLimit();
    this.unreached = true;
  }

  private startConnectLimit(held: HeldConversation<Stream>): void {
    if (this.connected) return;

    this.connectLimit = setTimeout(() => {
      if (this.held !== held || this.connected) return;

      this.markUnreached();
      this.mediaChanges.notify();
    }, this.connectLimitMs);
  }

  // A new call starts with no news of its media.
  private forgetMedia(): void {
    this.failed = false;
    this.unreached = false;
    this.connected = false;
    this.stopConnectLimit();
  }

  private stopConnectLimit(): void {
    clearTimeout(this.connectLimit);
    this.connectLimit = undefined;
  }

  // A voice's sample in place of any preview, on the chosen speaker at the chosen volume.
  public playSample(url: string): void {
    const playback = this.environment.playSample(url, this.devices.speaker);
    playback.setVolume(this.sound.volume);
    this.previews.play(playback);
  }

  public endPreview(): void {
    this.previews.end();
  }

  // A connection holding what it sends up, playing the voice on the chosen speaker when it arrives.
  private hold(microphone: Microphone): HeldConversation<Stream> {
    const peer = this.environment.createPeer();
    const context = this.pcmContext;
    this.pcmContext = undefined;

    if (context && peer.usePcm) {
      peer.usePcm(context);
      this.pcmRate = context.sampleRate;
    } else if (context) void context.close();

    const held = new HeldConversation(microphone, peer, this.sound);
    const ringing =
      this.pressedAt === undefined
        ? 0
        : this.pressedAt + cueRingMs.start - Date.now();

    if (ringing > 0) held.holdMicrophone(ringing);

    peer.onPlayback?.((playback) => {
      playback.setSpeaker(this.devices.speaker);
      playback.setVolume(this.sound.volume);
      held.play(playback);
    });
    held.peer.onVoice((voice) => {
      held.play(this.environment.playVoice(voice, this.devices.speaker));
    });

    return held;
  }

  public async accept(answer: string, conversationId?: string): Promise<void> {
    const held = this.held;

    if (!held) return;
    await held.peer.accept(answer);

    if (this.held === held) {
      this.answeredId = conversationId;
      this.startConnectLimit(held);

      this.mediaChanges.notify();
    }
  }

  public conversationId = (): string | undefined => this.answeredId;

  public observeDiagnostics: NonNullable<
    ConversationConnection['observeDiagnostics']
  > = (record) => this.held?.peer.observeDiagnostics?.(record);

  public packetCounts: NonNullable<ConversationConnection['packetCounts']> =
    async () => this.held?.peer.packetCounts?.();

  public failedConversationId = (): string | undefined =>
    this.failed ? this.answeredId : undefined;

  public unreachedConversationId = (): string | undefined =>
    this.unreached ? this.answeredId : undefined;

  /*
   * The press itself is heard: the start cue plays before the microphone opens, and the microphone opened while it
   * still rings sends silence until it has rung out. A call already running here keeps its own cues.
   */
  public cueStarting(): void {
    if (this.held || this.pressPending()) return;

    // A press while the last call's ended cue still rings plays its start cue once that has finished.
    const wait = Math.max(0, this.endedCueEndsAt - Date.now());
    this.pressedAt = Date.now() + wait;

    if (wait === 0) return this.playCue('start');

    this.delayedStartCue = setTimeout(() => {
      this.delayedStartCue = undefined;
      this.playCue('start');
    }, wait);
  }

  // A press whose call has neither connected nor closed: a second tap is the same press.
  private pressPending(): boolean {
    return (
      this.pressedAt !== undefined &&
      Date.now() - this.pressedAt <= pressCueLimitMs
    );
  }

  /*
   * Marks the call connected, once. A call nobody pressed for, such as one reopened after a lost peer, plays its cue
   * now, with the microphone silent until it has rung out.
   */
  public cueConnected(): void {
    const { held } = this;

    if (!held || this.cued) return;
    const pressed = this.pressPending();
    this.cued = true;
    this.pressedAt = undefined;

    if (pressed) return;

    held.holdMicrophone(cueRingMs.start);
    this.playCue('start');
  }

  private playCue(cue: ConversationCue): void {
    this.environment.playCue?.(cue, this.devices.speaker, this.sound.volume);
  }

  // Mute closes the microphone before its cue plays; unmute opens it only once its cue has rung out.
  public setMicrophoneMuted(muted: boolean): void {
    if (!this.held) return;
    const changed = muted !== this.store.read().microphone;

    if (changed && !muted) this.held.holdMicrophone(cueRingMs.unmute);
    this.held.setMicrophoneMuted(muted);
    this.store.change({ microphone: muted });

    if (changed) this.playCue(muted ? 'mute' : 'unmute');
  }

  public setSpeakerMuted(muted: boolean): void {
    if (!this.held) return;
    this.held.setSpeakerMuted(muted);
    this.store.change({ speaker: muted });
  }

  public async chooseDevices(choice: ConversationDeviceChoice): Promise<void> {
    const previous = this.devices;
    this.devices = choice;
    await this.held?.follow(previous, choice, this.environment);
  }

  public setSound(sound: VoiceSound): void {
    this.sound = heldSoundOf(sound);
    void this.held?.setSound(this.sound);
    this.previews.setSound(this.sound);
  }

  public mutes = (): ConversationMutes => this.store.read();

  public subscribe = (listener: () => void): (() => void) => {
    const stopMutes = this.store.subscribe(listener);
    const stopMedia = this.mediaChanges.subscribe(listener);

    return (): void => {
      stopMutes();
      stopMedia();
    };
  };

  public levels(): VoiceLevels {
    return this.held?.levels() ?? noLevels;
  }

  public get bands(): ConversationConnection['bands'] {
    return this.environment.bands;
  }

  public spectrum(): VoiceSpectrum {
    if (this.held) this.held.spectrum(this.buffers);
    else {
      this.buffers.input.fill(0);
      this.buffers.output.fill(0);
    }

    return this.buffers;
  }

  public close(): void {
    // A pressed call was heard starting, so it is heard ending, connected or not.
    const pressed = this.pressPending() && !this.delayedStartCue;
    clearTimeout(this.delayedStartCue);
    this.delayedStartCue = undefined;
    this.pressedAt = undefined;
    this.endCall(pressed);
  }

  // Ends the call held now; the offer's own clean-up keeps the press that placed the next one.
  private endCall(pressed: boolean): void {
    const { held } = this;
    const cued = this.cued || pressed;
    this.cued = false;
    this.offerSequence += 1;
    this.held = undefined;
    this.answeredId = undefined;
    this.forgetMedia();
    this.mediaChanges.notify();
    this.store.reset();
    this.finish(held, cued);
  }

  // A second close, the voice hanging up after the button, leaves the cue that is already playing.
  private finish(
    held: HeldConversation<Stream> | undefined,
    cued: boolean,
  ): void {
    if (!held) {
      if (cued) {
        this.playCue('ended');
        this.endedCueEndsAt = Date.now() + endedCueMs;
      }

      return;
    }

    if (!cued) return held.release();

    this.holdForEndedCue(held);
  }

  // Silence the call, play the cue, then let the audio go. A new call waits on `ending`.
  private holdForEndedCue(held: HeldConversation<Stream>): void {
    held.setMicrophoneMuted(true);
    held.setSpeakerMuted(true);
    this.playCue('ended');
    this.endedCueEndsAt = Date.now() + endedCueMs;
    this.ending = new Promise((resolve) => {
      setTimeout(() => {
        this.ending = undefined;
        held.release();
        resolve();
      }, endedCueMs);
    });
  }

  private async letEndedCueFinish(): Promise<void> {
    this.cued = false;
    const ringing = this.ending;

    if (ringing) await ringing;

    this.endCall(false);
  }
}

export const createWebRtcConversationConnection = <Stream>(
  environment: ConversationEnvironment<Stream>,
  connectLimitMs?: number,
): ConversationConnection =>
  new WebRtcConversationConnection(environment, connectLimitMs);
