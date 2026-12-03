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
  ConversationEnvironment,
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
  private answeredId: string | undefined;
  private failed = false;
  // The answered call's voice never reached the provider, by failure or by the limit.
  private unreached = false;
  private connected = false;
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

  public constructor(
    private readonly environment: ConversationEnvironment<Stream>,
    private readonly connectLimitMs = voiceConnectLimitMs,
  ) {}

  public async createOffer(): Promise<string> {
    this.close();
    this.endPreview();

    const microphone = await this.openForOffer();

    const held = this.hold(microphone);
    this.watchPeer(held);

    return held.peer.offer(microphone);
  }

  private async openForOffer(): Promise<Microphone> {
    const sequence = this.offerSequence;

    const microphone = await openChosen(
      this.environment,
      this.devices.microphone,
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
    const held = new HeldConversation(
      microphone,
      this.environment.createPeer(),
      this.sound,
    );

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

  public setMicrophoneMuted(muted: boolean): void {
    if (!this.held) return;
    this.held.setMicrophoneMuted(muted);
    this.store.change({ microphone: muted });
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
    const { held } = this;
    this.offerSequence += 1;
    this.held = undefined;
    this.answeredId = undefined;
    this.forgetMedia();
    this.mediaChanges.notify();
    this.store.reset();
    held?.release();
  }
}

export const createWebRtcConversationConnection = <Stream>(
  environment: ConversationEnvironment<Stream>,
  connectLimitMs?: number,
): ConversationConnection =>
  new WebRtcConversationConnection(environment, connectLimitMs);
