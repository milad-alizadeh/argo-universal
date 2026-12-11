export interface Launch {
  packaged: boolean;
  background: string | undefined;
}

export interface LaunchMode {
  // The window opens hidden and the app stays out of the Dock, so a test run never takes focus.
  runsInBackground: boolean;
  // The packaged app's smoke test runs it in the background, where it takes neither focus nor the system's links over.
  staysHidden: boolean;
  ownsScheme: boolean;
  // Only a packaged app is launched from the Dock; the development App already has the terminal's PATH.
  adoptsLoginPath: boolean;
}

export function launchMode({ packaged, background }: Launch): LaunchMode {
  const runsInBackground = background === '1';
  const staysHidden = packaged && runsInBackground;

  return {
    runsInBackground,
    staysHidden,
    ownsScheme: packaged && !staysHidden,
    adoptsLoginPath: packaged,
  };
}
