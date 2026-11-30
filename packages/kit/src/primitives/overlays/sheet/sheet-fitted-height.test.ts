import { describe, expect, it } from 'vitest';
import { fittedSheetHeight } from './sheet-fitted-height';

const portrait = { width: 402, height: 874 };

const insets = { top: 62, bottom: 34 };

const viewport = {
  window: portrait,
  frame: portrait,
  insets,
  initial: { frame: portrait, insets },
  android: false,
};

describe('fitted Sheet height', () => {
  it('allows the window safe area even when a nested provider has zero insets', () => {
    expect(
      fittedSheetHeight({
        ...viewport,
        frame: { height: 742 },
        insets: { top: 0, bottom: 0 },
      }),
    ).toBe(portrait.height - insets.top - insets.bottom);
  });

  it('uses live geometry after the window rotates', () => {
    const landscape = { width: portrait.height, height: portrait.width };
    const rotatedInsets = { top: 0, bottom: 21 };

    expect(
      fittedSheetHeight({
        ...viewport,
        window: landscape,
        frame: landscape,
        insets: rotatedInsets,
      }),
    ).toBe(landscape.height - rotatedInsets.bottom);
  });

  it('reserves space for the Material drag handle within the safe area', () => {
    const ios = fittedSheetHeight(viewport);
    const android = fittedSheetHeight({ ...viewport, android: true });

    expect(android).toBeLessThan(ios);
    expect(android).toBeGreaterThan(0);
  });
});
