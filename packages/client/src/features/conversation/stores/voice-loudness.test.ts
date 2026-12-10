import { describe, expect, it } from 'vitest';
import {
  connectWithLimiter,
  createVoiceLimiter,
  type LimiterContext,
  type LimiterNode,
} from './voice-loudness';

interface FakeNode {
  name: string;
  connectedTo: string[];
  connect: (destination: FakeNode) => FakeNode;
}

function fakeNode(name: string): FakeNode {
  const node: FakeNode = {
    name,
    connectedTo: [],
    connect: (destination) => {
      node.connectedTo.push(destination.name);

      return destination;
    },
  };

  return node;
}

function fakeLimiter(): FakeNode & LimiterNode<FakeNode> {
  return {
    ...fakeNode('limiter'),
    threshold: { value: 0 },
    knee: { value: 0 },
    ratio: { value: 1 },
    attack: { value: 0 },
    release: { value: 0 },
    disconnect: () => {},
  };
}

describe('voice loudness limiter', () => {
  it('returns null when an AudioContext has no dynamics compressor', () => {
    const minimal: LimiterContext<FakeNode> = {};

    expect(createVoiceLimiter(minimal)).toBeNull();
  });

  it('inserts a safety limiter between source and destination when available', () => {
    const source = fakeNode('source');
    const destination = fakeNode('destination');
    const limiter = fakeLimiter();

    const attached = connectWithLimiter(source, destination, {
      createDynamicsCompressor: () => limiter,
    });

    expect(attached).toBe(limiter);
    expect(source.connectedTo).toEqual(['limiter']);
    expect(limiter.connectedTo).toEqual(['destination']);
    expect(limiter.threshold.value).toBe(-3);
    expect(limiter.ratio.value).toBe(12);
  });

  it('connects source straight to destination when createDynamicsCompressor is absent', () => {
    const source = fakeNode('source');
    const destination = fakeNode('destination');

    const empty: LimiterContext<FakeNode, FakeNode & LimiterNode<FakeNode>> =
      {};

    const attached = connectWithLimiter(source, destination, empty);

    expect(attached).toBeNull();
    expect(source.connectedTo).toEqual(['destination']);
  });
});
