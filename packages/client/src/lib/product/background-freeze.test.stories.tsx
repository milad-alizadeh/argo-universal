import { renderCounter } from '@repo/kit/mocks/render-counts';
import { Text } from '@repo/kit/primitives/content/text';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { Profiler, useSyncExternalStore } from 'react';
import { expect } from 'storybook/test';
import { BackgroundFreeze } from './background-freeze';

const meta = {
  title: 'Tests/Design System/Patterns/BackgroundFreeze',
  component: BackgroundFreeze,
  tags: ['!autodocs'],
} satisfies Meta<typeof BackgroundFreeze>;

export default meta;

type Story = StoryObj<typeof meta>;

// A value that changes from outside React, as the query cache does when a subscription pushes a Session update.
let pushed = 0;

const listeners = new Set<() => void>();

const push = (): void => {
  pushed += 1;

  for (const listener of listeners) listener();
};

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);

  return (): void => {
    listeners.delete(listener);
  };
};

function PushedValue(): React.JSX.Element {
  const value = useSyncExternalStore(subscribe, () => pushed);

  return <Text>{`Pushed ${value}`}</Text>;
}

const renders = renderCounter();

// The web's AppState follows the page's visibility, as a phone's follows the screen being locked.
function setPageHidden(hidden: boolean): void {
  if (hidden) {
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    });
  } else {
    Reflect.deleteProperty(document, 'visibilityState');
  }

  document.dispatchEvent(new Event('visibilitychange'));
}

/*
 * A locked phone in a Conversation keeps the App running for its sound. Updates that arrive meanwhile draw nothing
 * until the App is in front again, then one draw shows the latest.
 */
export const DrawsNothingWhileTheAppIsInTheBackground: Story = {
  args: { children: null },
  render: () => (
    <Profiler id={renders.id} onRender={renders.onRender}>
      <BackgroundFreeze>
        <PushedValue />
      </BackgroundFreeze>
    </Profiler>
  ),
  play: async ({ canvas, canvasElement }) => {
    pushed = 0;
    await canvas.findByText('Pushed 0');

    try {
      const counts = await renders.during(canvasElement, () => {
        setPageHidden(true);
        push();
        push();
        push();
      });

      await expect(counts.PushedValue).toBeUndefined();

      setPageHidden(false);
      await canvas.findByText('Pushed 3');
    } finally {
      setPageHidden(false);
    }
  },
};
