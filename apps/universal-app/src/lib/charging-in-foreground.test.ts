import { describe, expect, it, vi, type Mock } from 'vitest';
import {
  type ChargingMonitor,
  watchChargingInForeground,
} from './charging-in-foreground';

type Watcher = {
  stop: () => void;
  setShouldKeepAwake: Mock<(charging: boolean) => void>;
  stopWatchingForeground: Mock<() => void>;
  stopWatchingPower: Mock<() => void>;
  foreground: (active: boolean) => void;
  power: (pluggedIn: boolean) => void;
};

function watch(
  foreground: boolean,
  readPluggedIn: ChargingMonitor['readPluggedIn'],
): Watcher {
  const stopWatchingForeground = vi.fn<() => void>();
  const stopWatchingPower = vi.fn<() => void>();
  let notifyForeground: ((active: boolean) => void) | undefined;
  let notifyPower: ((pluggedIn: boolean) => void) | undefined;
  const setShouldKeepAwake = vi.fn<(charging: boolean) => void>();

  const stop = watchChargingInForeground(
    {
      isForeground: () => foreground,
      onForegroundChange: (listener) => {
        notifyForeground = listener;

        return stopWatchingForeground;
      },
      readPluggedIn,
      onPluggedInChange: (listener) => {
        notifyPower = listener;

        return stopWatchingPower;
      },
    },
    setShouldKeepAwake,
  );

  return {
    stop,
    setShouldKeepAwake,
    stopWatchingForeground,
    stopWatchingPower,
    foreground: (active): void => notifyForeground?.(active),
    power: (pluggedIn): void => notifyPower?.(pluggedIn),
  };
}

describe('watchChargingInForeground', () => {
  it.each([true, false])(
    'sets the wake lock to %s on a power event in the foreground',
    (pluggedIn) => {
      const watcher = watch(true, async () => !pluggedIn);
      watcher.power(pluggedIn);
      expect(watcher.setShouldKeepAwake.mock.calls).toEqual([[pluggedIn]]);
      watcher.stop();
    },
  );

  it('reads the latest power state on return to the foreground', async () => {
    const read = Promise.withResolvers<boolean>();
    const watcher = watch(false, () => read.promise);
    watcher.foreground(true);
    read.resolve(true);
    await read.promise;
    expect(watcher.setShouldKeepAwake.mock.calls).toEqual([[false], [true]]);
    watcher.stop();
  });

  it('releases the lock and stops watching power on leaving the foreground', () => {
    const watcher = watch(true, async () => true);
    watcher.power(true);
    watcher.foreground(false);
    expect(watcher.setShouldKeepAwake).toHaveBeenLastCalledWith(false);
    expect(watcher.stopWatchingPower).toHaveBeenCalledOnce();
    watcher.stop();
  });

  it('removes both listeners when stopped in the foreground', () => {
    const watcher = watch(true, async () => true);
    watcher.stop();
    expect(watcher.stopWatchingForeground).toHaveBeenCalledOnce();
    expect(watcher.stopWatchingPower).toHaveBeenCalledOnce();
  });

  it('ignores a pending read after a newer power event', async () => {
    const read = Promise.withResolvers<boolean>();
    const watcher = watch(true, () => read.promise);
    watcher.power(false);
    read.resolve(true);
    await read.promise;
    expect(watcher.setShouldKeepAwake.mock.calls).toEqual([[false]]);
    watcher.stop();
  });

  it('ignores reads and power events after leaving the foreground', async () => {
    const read = Promise.withResolvers<boolean>();
    const watcher = watch(true, () => read.promise);
    watcher.foreground(false);
    watcher.power(true);
    read.resolve(true);
    await read.promise;
    expect(watcher.setShouldKeepAwake.mock.calls).toEqual([[false]]);
    watcher.stop();
  });
});
