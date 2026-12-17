// Only the desktop App is asked to capture the screen; a phone and a browser have no bridge to answer on.
export function useScreenSight(): void {}

export function ScreenSightRequestListener(): null {
  return null;
}
