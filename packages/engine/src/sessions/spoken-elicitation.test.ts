import type { ElicitationSchema } from '@repo/contracts';
import { expect, it } from 'vitest';
import { spokenElicitationContent } from './spoken-elicitation';

const form = (
  properties: ElicitationSchema['properties'],
  required?: string[],
): ElicitationSchema => ({
  type: 'object',
  properties,
  required,
});

it('returns nothing when a required field has no default', () => {
  expect(
    spokenElicitationContent(
      form({ answer: { type: 'string', title: 'Answer' } }, ['answer']),
    ),
  ).toBeNull();
});

it('returns nothing when the form has fields and none have defaults', () => {
  expect(
    spokenElicitationContent(
      form({ answer: { type: 'string', title: 'Answer' } }),
    ),
  ).toBeNull();
});

it('returns the defaults an untouched submit would send', () => {
  expect(
    spokenElicitationContent(
      form({ room: { type: 'string', default: 'kitchen' } }, ['room']),
    ),
  ).toEqual({ room: 'kitchen' });
});

it('keeps a boolean default of false', () => {
  expect(
    spokenElicitationContent(
      form({ on: { type: 'boolean', default: false } }, ['on']),
    ),
  ).toEqual({ on: false });
});

it('returns empty content for a form with no fields', () => {
  expect(spokenElicitationContent(form({}))).toEqual({});
});

it('leaves out an optional field that has no default', () => {
  expect(
    spokenElicitationContent(
      form(
        {
          room: { type: 'string', default: 'kitchen' },
          note: { type: 'string' },
        },
        ['room'],
      ),
    ),
  ).toEqual({ room: 'kitchen' });
});

it('returns nothing when any required field has no default', () => {
  expect(
    spokenElicitationContent(
      form(
        {
          room: { type: 'string', default: 'kitchen' },
          note: { type: 'string', title: 'Note' },
        },
        ['room', 'note'],
      ),
    ),
  ).toBeNull();
});
