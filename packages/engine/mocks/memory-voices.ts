import type {
  ProviderVoices,
  StoredProviderVoice,
} from '../src/conversation/conversation-settings';

// A voice choice kept in the test, standing in for the Server's conversation settings.
export class MemoryVoices implements ProviderVoices {
  private readonly kept = new Map<string, StoredProviderVoice>();

  public read(providerId: string): StoredProviderVoice | undefined {
    return this.kept.get(providerId);
  }

  public async write(
    providerId: string,
    choice: Partial<StoredProviderVoice>,
  ): Promise<void> {
    const current = this.kept.get(providerId) ?? {
      voice: null,
      language: 'auto',
    };

    this.kept.set(providerId, { ...current, ...choice });
  }
}
