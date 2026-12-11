import { expect, it } from 'vitest';
import { keystrokesOf } from './hid-keys';

it('types letters, digits and space with their USB HID usage codes', () => {
  expect(keystrokesOf('a1 ')).toEqual([
    { keycode: 4, shift: false },
    { keycode: 30, shift: false },
    { keycode: 44, shift: false },
  ]);
});

it('holds Shift for capitals and shifted symbols', () => {
  expect(keystrokesOf('A!?')).toEqual([
    { keycode: 4, shift: true },
    { keycode: 30, shift: true },
    { keycode: 56, shift: true },
  ]);
});

it('maps Return and Backspace', () => {
  expect(keystrokesOf('\n\b')).toEqual([
    { keycode: 40, shift: false },
    { keycode: 42, shift: false },
  ]);
});

it('refuses a character the keyboard has no key for', () => {
  expect(() => keystrokesOf('é')).toThrow('No key for “é”');
});
