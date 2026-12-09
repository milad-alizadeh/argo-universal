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
