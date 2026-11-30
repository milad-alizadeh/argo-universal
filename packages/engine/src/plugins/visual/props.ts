import { visualSchemas } from '@repo/contracts/plugins/visual-props';
import type { WireNode } from '@repo/contracts/plugins/wire';
import { z } from 'zod';

export { visualSchemas } from '@repo/contracts/plugins/visual-props';

export function visualPropsReason(
  type: string,
  props: WireNode['props'],
  partial?: boolean,
): string | undefined {
  const schema = visualSchemas.get(type);

  if (!schema) return;

  return parseProps(props, partial ? partialOf(schema) : schema);
}

// Some props, such as each series drawing in its own colour, hold across the whole object, and zod cannot loosen such a rule, so partial props check field by field.
const partialOf = (schema: z.ZodObject): z.ZodObject =>
  z.strictObject(schema.shape).partial();

function parseProps(
  props: WireNode['props'],
  schema: z.ZodObject,
): string | undefined {
  const result = schema.safeParse(props);

  return result.error?.issues
    .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
    .join('; ');
}
