import { describe, expect, it, vi } from 'vitest';
import { armPcmIfNeeded } from './arm-pcm';

describe('armPcmIfNeeded', () => {
  it('never probes getSettings on iPhone where armPcm is absent', async () => {
    const readProvider = vi.fn<() => Promise<string | null>>(
      async () => 'gpt-live',
    );

    await armPcmIfNeeded({}, undefined, readProvider);

    expect(readProvider).not.toHaveBeenCalled();
  });

  it('never probes getSettings when the chosen provider is already cached from conversation.updates', async () => {
    const armPcm = vi.fn<() => void>();

    const readProvider = vi.fn<() => Promise<string | null>>(
      async () => 'gpt-live',
    );

    await armPcmIfNeeded({ armPcm }, 'gpt-live', readProvider);

    expect(readProvider).not.toHaveBeenCalled();
    expect(armPcm).not.toHaveBeenCalled();
  });

  it('arms PCM without probing getSettings when the cached provider is grok', async () => {
    const armPcm = vi.fn<() => void>();

    const readProvider = vi.fn<() => Promise<string | null>>(
      async () => 'grok',
    );

    await armPcmIfNeeded({ armPcm }, 'grok', readProvider);

    expect(readProvider).not.toHaveBeenCalled();
    expect(armPcm).toHaveBeenCalledTimes(1);
  });

  it('never probes getSettings when the cached provider is null (no provider configured)', async () => {
    const armPcm = vi.fn<() => void>();

    const readProvider = vi.fn<() => Promise<string | null>>(
      async () => 'grok',
    );

    await armPcmIfNeeded({ armPcm }, null, readProvider);

    expect(readProvider).not.toHaveBeenCalled();
    expect(armPcm).not.toHaveBeenCalled();
  });

  it('falls back to getSettings only for older Servers that omit provider from updates', async () => {
    const armPcm = vi.fn<() => void>();

    const readProvider = vi.fn<() => Promise<string | null>>(
      async () => 'grok',
    );

    await armPcmIfNeeded({ armPcm }, undefined, readProvider);

    expect(readProvider).toHaveBeenCalledTimes(1);
    expect(armPcm).toHaveBeenCalledTimes(1);
  });
});
