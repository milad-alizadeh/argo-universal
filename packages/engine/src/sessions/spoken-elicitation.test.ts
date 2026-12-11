import type { ElicitationSchema } from '@repo/contracts';
import { expect, it } from 'vitest';
import {
  spokenChoiceContent,
  spokenChoiceField,
  spokenElicitationContent,
} from './spoken-elicitation';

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

const ownNavigator = 'Own navigator';

const question = form({
  question_0: {
    type: 'string',
    oneOf: [
      { const: 'measure', title: 'Measure first (Recommended)' },
      { const: 'own', title: ownNavigator },
    ],
  },
  question_0_custom: { type: 'string', title: 'Other' },
});

it('reads the one choice of a question with options', () => {
  expect(
    spokenChoiceField(question)?.choices.map(({ title }) => title),
  ).toEqual(['Measure first (Recommended)', ownNavigator]);
});

it('sends the picked option the way Submit does', () => {
  expect(spokenChoiceContent(question, ownNavigator)).toEqual({
    question_0: 'own',
  });
});

it('picks nothing for a title no option has', () => {
  expect(spokenChoiceContent(question, 'Rebuild it')).toBeNull();
});

it('has no spoken choice when another field is required without a default', () => {
  expect(
    spokenChoiceField(
      form(
        {
          room: { type: 'string', enum: ['kitchen', 'hall'] },
          note: { type: 'string' },
        },
        ['room', 'note'],
      ),
    ),
  ).toBeNull();
});

it('has no spoken choice when the form asks two questions', () => {
  expect(
    spokenChoiceField(
      form({
        room: { type: 'string', enum: ['kitchen', 'hall'] },
        light: { type: 'string', enum: ['on', 'off'] },
      }),
    ),
  ).toBeNull();
});
