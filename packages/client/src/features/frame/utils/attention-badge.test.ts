import { describe, expect, it } from 'vitest';
import { attentionBadge, sectionAttentionCount } from './attention-badge';

describe('attentionBadge', () => {
  it.each([
    [1, { count: 1, label: '1 Session needs attention' }],
    [3, { count: 3, label: '3 Sessions need attention' }],
  ])('for %i attention says %j', (count, expected) => {
    expect(attentionBadge(count)).toEqual(expected);
  });
});

describe('sectionAttentionCount', () => {
  // Four need attention, one of them a task Session that Scheduled lists.
  const counts = { attention: 4, scheduledAttention: 1 };

  it.each([
    ['sessions', 3],
    ['scheduled', 1],
    ['settings', 0],
  ] as const)('gives %s a count of %i', (section, expected) => {
    expect(sectionAttentionCount(section, counts)).toBe(expected);
  });
});
