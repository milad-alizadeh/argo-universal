import type { ConversationDeviceChoice } from '../../src/features/conversation/stores/conversation-device-choice';
import { ConversationMuteStore } from '../../src/features/conversation/stores/conversation-mute-store';
import {
  type ConversationConnection,
  type VoiceLevels,
  type ConversationMutes,
  type VoiceSound,
} from '../../src/features/conversation/types/conversation-connection';

/*
 * A Conversation connection that carries no audio, for tests and stories: it holds its mutes as the real one does, records
 * every mute it was asked for, and reports the levels a test sets.
 */
export class FakeConversationConnection implements ConversationConnection {
  public closed = false;
  public input = 0;
  public output = 0;
  // Every mute the connection was asked for, in order, such as `microphone:true`.
  public readonly asked: string[] = [];
  // Every answer the connection was completed with, in order.
  public readonly accepted: string[] = [];
  private readonly store = new ConversationMuteStore();

  public constructor(private readonly offer = Promise.resolve('v=0 offer')) {}

  public createOffer(): Promise<string> {
    this.store.reset();

    return this.offer;
  }

  public accept(answer: string): Promise<void> {
    this.accepted.push(answer);

    return Promise.resolve();
  }

  public conversationId(): undefined {
    return undefined;
  }

  public failedConversationId(): undefined {
    return undefined;
  }

  public unreachedConversationId(): undefined {
    return undefined;
  }

  // How often the call was marked connected with its cue.
  public cuedConnected = 0;

  public cuedStarting = 0;

  public cueStarting(): void {
    this.cuedStarting += 1;
  }

  public cueConnected(): void {
    this.cuedConnected += 1;
  }

  public setMicrophoneMuted(muted: boolean): void {
    this.asked.push(`microphone:${muted}`);
    this.store.change({ microphone: muted });
  }

  public setSpeakerMuted(muted: boolean): void {
    this.asked.push(`speaker:${muted}`);
    this.store.change({ speaker: muted });
  }

  public chooseDevices(choice: ConversationDeviceChoice): Promise<void> {
    this.asked.push(`devices:${choice.microphone}:${choice.speaker}`);

    return Promise.resolve();
  }

  public setSound(sound: VoiceSound): void {
    this.asked.push(`sound:${sound.volume}:${sound.microphoneGain}`);
  }

  public mutes = (): ConversationMutes => this.store.read();

  public subscribe = (listener: () => void): (() => void) =>
    this.store.subscribe(listener);

  public levels(): VoiceLevels {
    return { input: this.input, output: this.output };
  }

  // Every sample played, oldest first.
  public readonly samples: string[] = [];

  public playSample(url: string): void {
    this.samples.push(url);
  }

  public endPreview(): void {}

  public close(): void {
    this.closed = true;
    this.store.reset();
  }
}
