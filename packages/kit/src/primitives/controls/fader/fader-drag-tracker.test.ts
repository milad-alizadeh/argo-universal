import { expect, it } from 'vitest';
import { DragTracker, faderPress, type DragSource } from './fader-drag-tracker';

interface FaderFixture {
  source: DragSource;
  tracker: DragTracker;
}

function fader(): FaderFixture {
  const source = {
    orientation: 'vertical',
    disabled: false,
    range: { minimumValue: 0, maximumValue: 100, step: 1 },
    size: { width: 160, height: 200 },
    value: 80,
    isRightToLeft: (): boolean => false,
  } satisfies DragSource;

  return { source, tracker: new DragTracker(source) };
}

it('previews a drag from its starting value even if the source changes', () => {
  const { source, tracker } = fader();

  tracker.begin();
  expect(tracker.previewBy({ dx: 0, dy: 20 })).toBe(70);
  tracker.update({ ...source, value: 10 });
  expect(tracker.previewBy({ dx: 0, dy: 20.5 })).toBeUndefined();
  expect(tracker.previewBy({ dx: 0, dy: 60 })).toBe(50);
});

it('ends a drag with its final preview only once', () => {
  const { tracker } = fader();

  tracker.begin();
  tracker.previewBy({ dx: 0, dy: 20 });
  tracker.previewBy({ dx: 0, dy: 60 });

  expect(tracker.finish()).toBe(50);
  expect(tracker.finish()).toBeUndefined();
});

it('ends a stationary hold without a brightness preview', () => {
  const { tracker } = fader();
  tracker.begin();

  expect(tracker.finish()).toBeUndefined();
});

it('gives the first movement of a quick swipe to scrolling', () => {
  expect(faderPress({ dx: 0, dy: 12 }, true, 40)).toBe('scroll');
});

it('gives movement along the Fader after a hold to brightness', () => {
  expect(faderPress({ dx: 0, dy: 12 }, true, 250)).toBe('dim');
});

it('waits through small touch movements', () => {
  expect(faderPress({ dx: 0, dy: 2 }, true, 250)).toBe('wait');
});
