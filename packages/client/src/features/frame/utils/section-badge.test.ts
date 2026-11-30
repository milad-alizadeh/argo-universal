import { describe, expect, it } from 'vitest';
import { sectionBadge } from './section-badge';

const pluginBadges = [
  { pluginId: 'issue-tracker', id: 'issues', count: 12 },
  { pluginId: 'example', id: 'example', count: 150 },
];

// Three need attention, one of them a task Session that Scheduled lists.
const counts = { attentionCount: 3, scheduledAttentionCount: 1, pluginBadges };

describe('sectionBadge', () => {
  it('counts the Sessions that need attention on Sessions, without a task Session', () => {
    expect(sectionBadge('sessions', counts).count).toBe(2);
  });

  it('counts a task Session that needs attention on Scheduled', () => {
    expect(sectionBadge('scheduled', counts).count).toBe(1);
  });

  it('shows nothing on Settings', () => {
    expect(sectionBadge('settings', counts).count).toBe(0);
  });

  it('counts a Plugin nav item by its Plugin id and nav id', () => {
    expect(sectionBadge('plugins/issue-tracker/issues', counts).count).toBe(12);
  });

  it('keeps the real count so the badge caps it', () => {
    expect(
      sectionBadge('plugins/example/example', {
        attentionCount: 0,
        pluginBadges,
      }).count,
    ).toBe(150);
  });

  it('shows nothing for a Plugin nav item that set no badge', () => {
    expect(sectionBadge('plugins/other/nav', counts).count).toBe(0);
  });
});
