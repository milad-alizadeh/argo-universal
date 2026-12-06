export interface Keystroke {
  // A USB HID keyboard usage code, which is what idb's key press takes.
  keycode: number;
  shift: boolean;
}

export const shiftKeycode = 225;

const letterA = 4;

const digitOne = 30;

const digitZero = 39;

const plain = new Map(
  Object.entries({
    '\n': 40,
    '\b': 42,
    '\t': 43,
    ' ': 44,
    '-': 45,
    '=': 46,
    '[': 47,
    ']': 48,
    '\\': 49,
    ';': 51,
    "'": 52,
    '`': 53,
    ',': 54,
    '.': 55,
    '/': 56,
  }),
);

const shifted = new Map(
  Object.entries({
    _: 45,
    '+': 46,
    '{': 47,
    '}': 48,
    '|': 49,
    ':': 51,
    '"': 52,
    '~': 53,
    '<': 54,
    '>': 55,
    '?': 56,
  }),
);

const shiftedDigits = '!@#$%^&*(';

function keystrokeOf(char: string): Keystroke | undefined {
  const lower = char.toLowerCase();

  if (lower >= 'a' && lower <= 'z')
    return {
      keycode: letterA + lower.charCodeAt(0) - 'a'.charCodeAt(0),
      shift: char !== lower,
    };

  if (char >= '1' && char <= '9')
    return { keycode: digitOne + Number(char) - 1, shift: false };

  if (char === '0') return { keycode: digitZero, shift: false };

  const digit = shiftedDigits.indexOf(char);

  if (digit >= 0) return { keycode: digitOne + digit, shift: true };

  const bare = plain.get(char);

  if (bare !== undefined) return { keycode: bare, shift: false };

  const upper = shifted.get(char);

  return upper === undefined ? undefined : { keycode: upper, shift: true };
}

// The key presses that type `text` on a US keyboard. A character with no key is refused, so half a word is never typed.
export function keystrokesOf(text: string): Keystroke[] {
  return Array.from(text, (char) => {
    const stroke = keystrokeOf(char);

    if (!stroke) throw new Error(`No key for “${char}”`);

    return stroke;
  });
}
