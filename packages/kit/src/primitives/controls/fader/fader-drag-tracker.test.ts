import { expect, it, vi } from 'vitest';
import { DragTracker, type DragSource } from './fader-drag-tracker';

vi.mock('react-native', () => ({
  I18nManager: { isRTL: false },
  Platform: { OS: 'ios' },
}));

function fader() {
  const source = {
    orientation: 'vertical',
    disabled: false,
    range: { minimumValue: 0, maximumValue: 100, step: 1 },
    size: { width: 160, height: 200 },
    value: 80,
    onDrag: vi.fn(),
    onPreview: vi.fn(),
    onDragEnd: vi.fn(),
  } satisfies DragSource;

  return { source, tracker: new DragTracker(source) };
}

it('previews the native drag from its starting value and commits only the final level', () => {
  const { source, tracker } = fader();

  tracker.begin();
  tracker.previewBy({ dx: 0, dy: 20 });
  tracker.update({ ...source, value: 10 });
  tracker.previewBy({ dx: 0, dy: 20.5 });
  tracker.previewBy({ dx: 0, dy: 60 });

  expect(source.onPreview.mock.calls).toEqual([[70], [50]]);
  expect(source.onDrag).not.toHaveBeenCalled();
  expect(source.onDragEnd).not.toHaveBeenCalled();

  tracker.finish(false);
  expect(source.onDragEnd.mock.calls).toEqual([[50]]);
});

it('clears a canceled preview and ignores a hold without movement', () => {
  const { source, tracker } = fader();

  tracker.begin();
  tracker.finish(false);
  expect(source.onDragEnd).not.toHaveBeenCalled();

  tracker.begin();
  tracker.previewBy({ dx: 0, dy: 60 });
  tracker.finish(true);

  expect(source.onDragEnd.mock.calls).toEqual([[undefined]]);
  expect(source.onDrag).not.toHaveBeenCalled();
});
