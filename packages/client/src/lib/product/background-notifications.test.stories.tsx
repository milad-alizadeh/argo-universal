import { Text } from '@repo/kit/primitives/content/text';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { useEffect, useLayoutEffect } from 'react';
import { expect } from 'storybook/test';
import { pauseBackgroundNotifications } from './background-notifications';

const meta = {
  title: 'Tests/Design System/Patterns/BackgroundNotifications',
  tags: ['!autodocs'],
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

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

let mounts = 0;

let unmounts = 0;

let layoutMounts = 0;

let layoutCleanups = 0;

function TrackedScreen(): React.JSX.Element {
  useEffect(pauseBackgroundNotifications, []);

  useEffect(() => {
    mounts += 1;

    return (): void => {
      unmounts += 1;
    };
  }, []);

  useLayoutEffect(() => {
    layoutMounts += 1;

    return (): void => {
      layoutCleanups += 1;
    };
  }, []);

  return <Text>Current screen</Text>;
}

/*
 * Going to the background and returning must never hide the current screen (`display: none`), run its layout-effect
 * cleanups, or remount it.
 */
export const KeepsScreenVisibleAndMountedAcrossBackgroundTrip: Story = {
  render: () => <TrackedScreen />,
  play: async ({ canvas }) => {
    const screen = await canvas.findByText('Current screen');
    const mountsBefore = mounts;
    const unmountsBefore = unmounts;
    const layoutMountsBefore = layoutMounts;
    const layoutCleanupsBefore = layoutCleanups;

    try {
      setPageHidden(true);
      await new Promise((resolve) => requestAnimationFrame(resolve));

      await expect(getComputedStyle(screen).display).not.toBe('none');
      await expect(unmounts).toBe(unmountsBefore);
      await expect(layoutCleanups).toBe(layoutCleanupsBefore);

      setPageHidden(false);
      await new Promise((resolve) => requestAnimationFrame(resolve));

      await canvas.findByText('Current screen');
      await expect(mounts).toBe(mountsBefore);
      await expect(unmounts).toBe(unmountsBefore);
      await expect(layoutMounts).toBe(layoutMountsBefore);
      await expect(layoutCleanups).toBe(layoutCleanupsBefore);
    } finally {
      setPageHidden(false);
    }
  },
};
