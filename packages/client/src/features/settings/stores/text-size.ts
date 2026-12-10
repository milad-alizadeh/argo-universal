import type { TextSizeKey } from '@repo/contracts';

/*
 * The text size the web and desktop Apps draw their desktop type at, in CSS pixels (ADR-0026). Every desktop text role
 * scales from it, so panel widths, which are pixels too, stay where they are.
 */
const smallestTextSize = 12;

export const defaultTextSize = 14;

const largestTextSize = 20;

// Every whole size from the smallest to the largest is a choice; the View menu's keys step one point at a time.
export const textSizes: number[] = Array.from(
  { length: largestTextSize - smallestTextSize + 1 },
  (_, index) => smallestTextSize + index,
);

// The custom property every desktop text role reads (tooling/uniwind/theme.css).
const textSizeVariable = '--text-ui';

const storageKey = 'text-size';

export function isTextSize(size: number): boolean {
  return (
    Number.isInteger(size) &&
    size >= smallestTextSize &&
    size <= largestTextSize
  );
}

// Command-plus and Command-minus move one point, within the choices; Command-0 returns to the default.
export function stepTextSize(size: number, key: TextSizeKey): number {
  if (key === 'reset') return defaultTextSize;

  const next = size + (key === 'larger' ? 1 : -1);

  return Math.min(largestTextSize, Math.max(smallestTextSize, next));
}

// A size this build never offered, or storage that cannot be read, draws the default.
export function asTextSize(stored: string | null | undefined): number {
  const size = Number(stored);

  return isTextSize(size) ? size : defaultTextSize;
}

// Kept in this browser's storage: the desktop App's page, and a web page, each remember their own.
export function loadTextSize(): number {
  try {
    return asTextSize(globalThis.window?.localStorage?.getItem(storageKey));
  } catch {
    return defaultTextSize;
  }
}

export function saveTextSize(size: number): void {
  try {
    globalThis.window?.localStorage?.setItem(storageKey, String(size));
  } catch {
    // Storage that refuses a write keeps the size for this run only.
  }
}

// Sets the size on the page's root, which every desktop text role reads; the default leaves the stylesheet's own value.
export function applyTextSize(size: number): void {
  const root = globalThis.document?.documentElement;

  if (!root) return;

  if (size === defaultTextSize) {
    root.style.removeProperty(textSizeVariable);
  } else {
    root.style.setProperty(textSizeVariable, `${size}px`);
  }
}

let current: number | undefined;

const listeners = new Set<() => void>();

// The size this page draws, read from storage the first time it is asked.
export function currentTextSize(): number {
  current ??= loadTextSize();

  return current;
}

export function chooseTextSize(size: number): void {
  current = size;
  applyTextSize(size);
  saveTextSize(size);

  for (const listener of listeners) listener();
}

export function subscribeTextSize(listener: () => void): () => void {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}
