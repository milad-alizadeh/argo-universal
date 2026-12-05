import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { useState, type ReactElement } from 'react';
import { flushSync } from 'react-dom';
import { expect, vi } from 'vitest';
import { useDrawnSessions } from './use-drawn-sessions';

function DrawnRange(): ReactElement {
  const { drawn, onRowsDrawn } = useDrawnSessions();

  return (
    <>
      <button type="button" onClick={() => onRowsDrawn(['first'])}>
        Report first range
      </button>
      <button type="button" onClick={() => onRowsDrawn(['last'])}>
        Report last range
      </button>
      <output aria-label="Settled range">{[...drawn].join(', ')}</output>
    </>
  );
}

function ClosableRange(): ReactElement {
  const [shown, setShown] = useState(true);

  return (
    <>
      <button type="button" onClick={() => setShown(false)}>
        Close list
      </button>
      {shown && <DrawnRange />}
    </>
  );
}

const meta = {
  title: 'Tests/Plugins/UseDrawnSessions',
  render: (): ReactElement => <ClosableRange />,
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

export const PublishesOnlyTheLastRangeAfterScrollingRests: Story = {
  play: ({ canvas }) => {
    const first = canvas.getByRole('button', { name: 'Report first range' });
    const last = canvas.getByRole('button', { name: 'Report last range' });
    const settled = canvas.getByLabelText('Settled range');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    try {
      first.click();
      vi.advanceTimersByTime(100);
      last.click();
      flushSync(() => vi.advanceTimersByTime(199));

      expect(settled.textContent).toBe('');

      flushSync(() => vi.advanceTimersByTime(1));
      expect(settled.textContent).toBe('last');
    } finally {
      vi.useRealTimers();
    }
  },
};

export const CancelsThePendingRangeWhenTheListCloses: Story = {
  play: ({ canvas }) => {
    const first = canvas.getByRole('button', { name: 'Report first range' });
    const close = canvas.getByRole('button', { name: 'Close list' });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    try {
      const idleTimers = vi.getTimerCount();
      first.click();
      expect(vi.getTimerCount()).toBeGreaterThan(idleTimers);

      // React drops a state update after unmount, so absence of a new range cannot prove cancellation.
      flushSync(() => close.click());
      expect(vi.getTimerCount()).toBe(idleTimers);
    } finally {
      vi.useRealTimers();
    }
  },
};
