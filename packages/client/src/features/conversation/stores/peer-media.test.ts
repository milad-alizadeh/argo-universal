import { afterEach, describe, expect, it, vi } from 'vitest';
import { offerWithCandidates, peerStateWatchers } from './peer-media';

class FakeEventTarget {
  public readonly listeners = new Map<string, Set<() => void>>();

  public addEventListener(type: string, listener: () => void): void {
    const group = this.listeners.get(type) ?? new Set();
    group.add(listener);
    this.listeners.set(type, group);
  }

  public removeEventListener(type: string, listener: () => void): void {
    this.listeners.get(type)?.delete(listener);
  }

  public emit(type: string): void {
    const listeners = this.listeners.get(type);

    if (!listeners) return;

    for (const listener of listeners) listener();
  }
}

describe('peerStateWatchers', () => {
  it('reports failure when ICE fails even if connectionState has not transitioned yet, and fires only once', () => {
    const peer = Object.assign(new FakeEventTarget(), {
      connectionState: 'disconnected',
      iceConnectionState: 'checking',
    });

    const failed = vi.fn<() => void>();
    peerStateWatchers(peer).onFailure(failed);

    peer.iceConnectionState = 'failed';
    peer.emit('iceconnectionstatechange');
    expect(failed).toHaveBeenCalledTimes(1);

    peer.connectionState = 'failed';
    peer.emit('connectionstatechange');
    expect(failed).toHaveBeenCalledTimes(1);
  });
});

describe('offerWithCandidates', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('removes its icegatheringstatechange listener and clears its timer once candidates finish gathering', async () => {
    vi.useFakeTimers();

    const peer = Object.assign(new FakeEventTarget(), {
      iceGatheringState: 'gathering',
      localDescription: { sdp: 'v=0\r\n' },
      createDataChannel: vi.fn<() => object>(() => ({})),
      createOffer: vi.fn<() => Promise<{ sdp: string }>>(async () => ({
        sdp: 'v=0\r\n',
      })),
      setLocalDescription: vi.fn<() => Promise<void>>(async () => {}),
    });

    const offering = offerWithCandidates(peer);
    await vi.advanceTimersByTimeAsync(0);
    expect(peer.listeners.get('icegatheringstatechange')?.size).toBe(1);

    peer.iceGatheringState = 'complete';
    peer.emit('icegatheringstatechange');

    await expect(offering).resolves.toBe('v=0\r\n');
    expect(peer.listeners.get('icegatheringstatechange')?.size ?? 0).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });
});
