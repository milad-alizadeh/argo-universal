import { describe, expect, it } from 'vitest';
import { readSpokenChoice } from './spoken-choice';

const titles = ['Measure first (Recommended)', 'Own Reanimated navigator'];

describe('how Argo reads the option the person picks by name', () => {
  it.each([
    ['Measure first', titles[0]],
    ['measure', titles[0]],
    ["Let's go with measure first, please", titles[0]],
    ['The first one', titles[0]],
    ['Own navigator', titles[1]],
    ['Pick the own reanimated navigator', titles[1]],
    ['The second one', titles[1]],
    ['second', titles[1]],
  ])('reads %j as %j', (said, title) => {
    expect(readSpokenChoice(said, titles)).toBe(title);
  });

  it.each([
    'Yes',
    'Reject',
    'Not measure first',
    "Don't measure first",
    'Measure first and then deploy the docs',
    'The third one',
    'Recommended',
    '',
  ])('does not read %j as a pick', (said) => {
    expect(readSpokenChoice(said, titles)).toBeNull();
  });

  it('reads a reject as no pick, even when an option names it', () => {
    expect(
      readSpokenChoice('Rejected', ['Reject the change', 'Keep it']),
    ).toBeNull();
  });

  it('reads nothing when the words fit more than one option', () => {
    expect(
      readSpokenChoice('Build it', ['Build it now', 'Build it later']),
    ).toBeNull();
  });
});
