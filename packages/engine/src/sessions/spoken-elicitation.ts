import type { ElicitationSchema } from '@repo/contracts';
import type { ElicitationAnswerContent } from './acp/requests/elicitation-types';

const hasFields = (schema: ElicitationSchema): boolean =>
  Object.keys(schema.properties).length > 0;

/*
 * What a spoken allow may send for an Elicitation: the defaults Submit sends when the person changes nothing.
 * Null when a field still needs a value the person would type or choose, so speech applies nothing (ADR-0064).
 */
export function spokenElicitationContent(
  schema: ElicitationSchema,
): ElicitationAnswerContent | null {
  const required = new Set(schema.required ?? []);
  const content: ElicitationAnswerContent = {};

  for (const [name, property] of Object.entries(schema.properties)) {
    if (property.default === undefined && required.has(name)) return null;

    if (property.default !== undefined) content[name] = property.default;
  }

  if (hasFields(schema) && Object.keys(content).length === 0) return null;

  return content;
}

// One option of a form's single choice: what the voice says, and the value Submit sends for it.
export type SpokenChoice = { title: string; value: string };

type ChoiceField = { field: string; choices: SpokenChoice[] };

type Property = ElicitationSchema['properties'][string];

const choicesOf = (property: Property): SpokenChoice[] => {
  if (property.type !== 'string') return [];

  if (property.oneOf)
    return property.oneOf.map(({ title, const: value }) => ({ title, value }));

  return (property.enum ?? []).map((value) => ({ title: value, value }));
};

const answeredWithout = (schema: ElicitationSchema, field: string): boolean => {
  const required = new Set(schema.required ?? []);

  return Object.entries(schema.properties).every(
    ([name, property]) =>
      name === field || !required.has(name) || property.default !== undefined,
  );
};

/*
 * The one choice a form asks for, when picking an option by name answers it, as a question with options does: exactly
 * one single-choice field with two or more options, and every other field optional or defaulted. Null otherwise.
 */
export function spokenChoiceField(
  schema: ElicitationSchema,
): ChoiceField | null {
  const fields = Object.entries(schema.properties).flatMap(
    ([field, property]) => {
      const choices = choicesOf(property);

      return choices.length > 1 ? [{ field, choices }] : [];
    },
  );

  const [only] = fields;

  if (fields.length !== 1 || !only) return null;

  return answeredWithout(schema, only.field) ? only : null;
}

// What Submit sends when the person picks the option titled `title` and changes nothing else; null when no option has that title.
export function spokenChoiceContent(
  schema: ElicitationSchema,
  title: string,
): ElicitationAnswerContent | null {
  const choice = spokenChoiceField(schema);
  const picked = choice?.choices.find((option) => option.title === title);

  if (!choice || !picked) return null;
  const content: ElicitationAnswerContent = {};

  for (const [name, property] of Object.entries(schema.properties))
    if (property.default !== undefined) content[name] = property.default;

  content[choice.field] = picked.value;

  return content;
}
