import { describe, expect, it } from 'vitest';
import { launchMode } from './launch-mode';

describe('launchMode', () => {
  it('takes the login PATH and the argo:// links as the packaged app', () => {
    expect(launchMode({ packaged: true, background: undefined })).toEqual({
      runsInBackground: false,
      staysHidden: false,
      ownsScheme: true,
      adoptsLoginPath: true,
    });
  });

  it('takes neither focus nor links as the packaged app in the background', () => {
    expect(launchMode({ packaged: true, background: '1' })).toEqual({
      runsInBackground: true,
      staysHidden: true,
      ownsScheme: false,
      adoptsLoginPath: true,
    });
  });

  // The development App's own tests raise and focus its window while it runs in the background.
  it.each([undefined, '1'])(
    'leaves the development App as it was, background %s',
    (background) => {
      expect(launchMode({ packaged: false, background })).toEqual({
        runsInBackground: background === '1',
        staysHidden: false,
        ownsScheme: false,
        adoptsLoginPath: false,
      });
    },
  );
});
