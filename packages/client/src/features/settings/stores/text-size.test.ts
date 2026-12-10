import { afterEach, describe, expect, it, vi } from 'vitest';
import { memoryStorage } from '../../../../mocks/memory-storage';
import {
  asTextSize,
  defaultTextSize,
  loadTextSize,
  saveTextSize,
  stepTextSize,
} from './text-size';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the text size keys', () => {
  it('step one point bigger or smaller', () => {
    expect(stepTextSize(14, 'larger')).toBe(15);
    expect(stepTextSize(14, 'smaller')).toBe(13);
  });

  it('return to the default', () => {
    expect(stepTextSize(20, 'reset')).toBe(defaultTextSize);
    expect(stepTextSize(12, 'reset')).toBe(defaultTextSize);
  });

  it('stop at the smallest and largest choices', () => {
    expect(stepTextSize(20, 'larger')).toBe(20);
    expect(stepTextSize(12, 'smaller')).toBe(12);
  });
});

describe('the text size on this Device', () => {
  it('is the default until one is chosen', () => {
    vi.stubGlobal('window', { localStorage: memoryStorage() });

    expect(loadTextSize()).toBe(defaultTextSize);
  });

  it('is the one saved last', () => {
    vi.stubGlobal('window', { localStorage: memoryStorage() });
    saveTextSize(16);
    saveTextSize(18);

    expect(loadTextSize()).toBe(18);
  });

  it('is the default when the stored value is not a size this build offers', () => {
    const storage = memoryStorage();
    storage.setItem('text-size', '42');
    vi.stubGlobal('window', { localStorage: storage });

    expect(loadTextSize()).toBe(defaultTextSize);
    expect(asTextSize('13')).toBe(13);
  });

  it('is the default when storage cannot be read', () => {
    vi.stubGlobal('window', {
      localStorage: {
        ...memoryStorage(),
        getItem: (): never => {
          throw new Error('storage is locked');
        },
      },
    });

    expect(loadTextSize()).toBe(defaultTextSize);
  });
});
