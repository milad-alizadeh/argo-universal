interface DockBadgeState {
  own: (count: number) => void;
  renderer: (count: number) => void;
  rendererGone: () => void;
}

// A live App window owns the total. The Own Server keeps the badge when the window goes away.
export function createDockBadgeState(
  write: (badge: string) => void,
): DockBadgeState {
  let ownCount = 0;
  let rendererCount: number | undefined;

  const refresh = (): void => {
    const count = rendererCount ?? ownCount;
    write(count > 0 ? String(count) : '');
  };

  return {
    own: (count): void => {
      ownCount = count;
      refresh();
    },
    renderer: (count): void => {
      rendererCount = count;
      refresh();
    },
    rendererGone: (): void => {
      rendererCount = undefined;
      refresh();
    },
  };
}
