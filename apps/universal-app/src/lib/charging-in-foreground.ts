export type ChargingMonitor = {
  isForeground: () => boolean;
  onForegroundChange: (listener: (foreground: boolean) => void) => () => void;
  readPluggedIn: () => Promise<boolean>;
  onPluggedInChange: (listener: (pluggedIn: boolean) => void) => () => void;
};

export function watchChargingInForeground(
  monitor: ChargingMonitor,
  setShouldKeepAwake: (keepAwake: boolean) => void,
): () => void {
  let stopWatchingPower: (() => void) | undefined;

  function updateForeground(foreground: boolean): void {
    stopWatchingPower?.();
    stopWatchingPower = foreground
      ? watchPower(monitor, setShouldKeepAwake)
      : undefined;

    if (!foreground) setShouldKeepAwake(false);
  }

  const stopWatchingForeground = monitor.onForegroundChange(updateForeground);
  updateForeground(monitor.isForeground());

  return (): void => {
    stopWatchingForeground();
    stopWatchingPower?.();
  };
}

function watchPower(
  monitor: ChargingMonitor,
  setShouldKeepAwake: (keepAwake: boolean) => void,
): () => void {
  let watching = true;
  let receivedEvent = false;

  const stop = monitor.onPluggedInChange((pluggedIn) => {
    if (!watching) return;

    receivedEvent = true;
    setShouldKeepAwake(pluggedIn);
  });

  function applyReading(pluggedIn: boolean): void {
    if (watching && !receivedEvent) setShouldKeepAwake(pluggedIn);
  }

  // Android stops delivering battery events in the background. Read again on each return.
  void monitor.readPluggedIn().then(applyReading, () => applyReading(false));

  return (): void => {
    watching = false;
    stop();
  };
}
