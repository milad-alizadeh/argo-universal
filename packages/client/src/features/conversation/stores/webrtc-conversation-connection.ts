import type { VoicePreviewClip } from '@repo/contracts';
import { listenerSet } from '@repo/kit/listener-set';
import {
  silentSpectrum,
  type ConversationConnection,
  type VoiceLevels,
  type ConversationMutes,
  type VoiceSound,
  type VoiceSpectrum,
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

const heldSoundOf = ({ volume, microphoneGain }: VoiceSound): HeldSound => ({
  volume: volume / percent,
  gain: microphoneGain / percent,
});

/*
 * The App's side of a call on a browser or Electron page: the microphone goes up and the voice comes down.
 * A call is never recorded or stored; only a preview's greeting may be, for the Server to keep (ADR-0064).
 */
class WebRtcConversationConnection<Stream> implements ConversationConnection {
  private offerSequence = 0;
  private answeredId: string | undefined;
  private failed = false;
  private readonly mediaChanges = listenerSet();
  private held: HeldConversation<Stream> | undefined;
  private readonly previews = new ConnectionPreview<Stream>();
  // The microphone and speaker this Device chose; every call starts on them.
  private devices = systemDevices;
  // The volume and gain the person chose; every call starts with them.
  private sound: HeldSound = { volume: 1, gain: 1 };
  private readonly store = new ConversationMuteStore();
  // Refilled on every read, so the band reading each frame makes no garbage.
  private readonly buffers = silentSpectrum();

  public constructor(
    private readonly environment: ConversationEnvironment<Stream>,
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
    held.peer.onFailure?.(() => {
      if (this.held !== held) return;

      this.failed = true;
      this.mediaChanges.notify();
    });
  }

  public async preview(
    answerFor: (offer: string) => Promise<string>,
    onRecorded?: (clip: VoicePreviewClip) => void,
  ): Promise<void> {
    const silence = this.environment.openSilence();
    const held = this.hold(silence, this.recorder(onRecorded));
    this.previews.adopt(held);

    try {
      await held.peer.accept(await answerFor(await held.peer.offer(silence)));
    } catch (error) {
      if (this.previews.isLive(held)) this.endPreview();
      throw error;
    }
  }

  // A stored greeting in place of any preview, on the chosen speaker at the chosen volume.
  public playClip(clip: VoicePreviewClip): void {
    const playback = this.environment.playClip(clip, this.devices.speaker);
    playback.setVolume(this.sound.volume);
    this.previews.play(playback);
  }

  public endPreview(): void {
    this.previews.end();
  }

  // Records a preview's voice as it arrives, where the page can record.
  private recorder(
    onRecorded?: (clip: VoicePreviewClip) => void,
  ): ((voice: Stream, held: HeldConversation<Stream>) => void) | undefined {
    if (!onRecorded) return undefined;

    return (voice, held) =>
      this.previews.record(
        held,
        this.environment.recordVoice(voice),
        onRecorded,
      );
  }

  // A connection holding what it sends up, playing the voice on the chosen speaker when it arrives.
  private hold(
    microphone: Microphone,
    heard?: (voice: Stream, held: HeldConversation<Stream>) => void,
  ): HeldConversation<Stream> {
    const held = new HeldConversation(
      microphone,
      this.environment.createPeer(),
      this.sound,
    );

    held.peer.onVoice((voice) => {
      held.play(this.environment.playVoice(voice, this.devices.speaker));
      heard?.(voice, held);
    });

    return held;
  }

  public async accept(answer: string, conversationId?: string): Promise<void> {
    const held = this.held;

    if (!held) return;
    await held.peer.accept(answer);

    if (this.held === held) {
      this.answeredId = conversationId;

      this.mediaChanges.notify();
    }
  }

  public conversationId = (): string | undefined => this.answeredId;

  public failedConversationId = (): string | undefined =>
    this.failed ? this.answeredId : undefined;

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
    this.failed = false;
    this.mediaChanges.notify();
    this.store.reset();
    held?.release();
  }
}

export const createWebRtcConversationConnection = <Stream>(
  environment: ConversationEnvironment<Stream>,
): ConversationConnection => new WebRtcConversationConnection(environment);
