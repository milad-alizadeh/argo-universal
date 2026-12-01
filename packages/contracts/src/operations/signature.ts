import type { z } from 'zod';
import { operationJsonSchema } from './schema-json';

type JsonSchema = z.core.JSONSchema.JSONSchema;

type Param = { name: string; required: boolean; schemas: JsonSchema[] };

// More values than this read as a list to look up, not a choice to make at a glance.
const mostValues = 8;

// An object schema's properties with a few keys fit on one line; a bigger one is read with operation_list.
const mostKeys = 4;

const isSchema = (value: unknown): value is JsonSchema =>
  typeof value === 'object' && value !== null;

// A union's member schemas, or null when the schema is not a union.
const unionOf = (schema: JsonSchema): JsonSchema[] | null => {
  const members = schema.oneOf ?? schema.anyOf;

  return members ? members.filter(isSchema) : null;
};

const variantsOf = (schema: JsonSchema): JsonSchema[] =>
  unionOf(schema) ?? [schema];

const optionalMark = (name: string, required: boolean): string =>
  required ? name : `${name}?`;

const requiredIn = (variant: JsonSchema, name: string): boolean =>
  variant.required?.includes(name) ?? false;

const propertyOf = (
  variant: JsonSchema,
  name: string,
): JsonSchema | undefined => {
  const property = variant.properties?.[name];

  return isSchema(property) ? property : undefined;
};

// Each param once, in the order the schema names it; one a caller may leave out in any variant is optional.
function paramsOf(schema: JsonSchema): Param[] {
  const variants = variantsOf(schema);

  const names = [
    ...new Set(
      variants.flatMap(({ properties }) => Object.keys(properties ?? {})),
    ),
  ];

  return names.map((name) => ({
    name,
    required: variants.every((variant) => requiredIn(variant, name)),
    schemas: variants
      .map((variant) => propertyOf(variant, name))
      .filter((property) => property !== undefined),
  }));
}

// The string values a schema allows, from an enum, a const, or the variants of a union; null when it allows any.
function valuesOf(schema: JsonSchema): string[] | null {
  if (schema.const !== undefined) return [String(schema.const)];

  if (schema.enum) return schema.enum.map(String);

  const variants = unionOf(schema);

  if (!variants) return null;

  const values = variants.map(valuesOf);

  return values.every((value) => value !== null) ? values.flat() : null;
}

const choice = (values: string[]): string | null => {
  const distinct = [...new Set(values)];

  return distinct.length <= mostValues ? distinct.join('|') : null;
};

const keyList = (schema: JsonSchema): string | null => {
  const keys = Object.keys(schema.properties ?? {});

  if (keys.length === 0 || keys.length > mostKeys) return null;

  return keys
    .map((key) => optionalMark(key, requiredIn(schema, key)))
    .join(', ');
};

// A union of objects told apart by `type`, as `{type: a|b}`; its other fields are in the input schema.
function tagged(schema: JsonSchema): string | null {
  const variants = unionOf(schema);

  if (!variants) return null;

  const tags = variants.map((variant) => propertyOf(variant, 'type')?.const);

  if (tags.some((tag) => tag === undefined)) return null;

  const values = choice(tags.map(String));

  return values ? `{type: ${values}}` : null;
}

// An array of small objects, as `[{content, status?}]`.
function itemShape(schema: JsonSchema): string | null {
  if (schema.type !== 'array' || !isSchema(schema.items)) return null;

  const keys = keyList(schema.items);

  return keys ? `[{${keys}}]` : null;
}

// What a param takes, where its name alone doesn't say: its values, its union's tags, or its items' keys.
function shapeOf(schemas: JsonSchema[]): string | null {
  const values = schemas.map(valuesOf);

  if (values.length > 0 && values.every((value) => value !== null))
    return choice(values.flat());

  const [schema] = schemas;

  if (!schema || schemas.length > 1) return null;

  return tagged(schema) ?? itemShape(schema);
}

const paramText = ({ name, required, schemas }: Param): string => {
  const label = optionalMark(name, required);
  const shape = shapeOf(schemas);

  return shape ? `${label}: ${shape}` : label;
};

// Required params first, then the optional ones marked with `?`, each with its values where they are short.
export function paramsSignature(params: z.ZodType): string {
  const all = paramsOf(operationJsonSchema(params, 'input'));

  return [
    ...all.filter(({ required }) => required),
    ...all.filter(({ required }) => !required),
  ]
    .map(paramText)
    .join(', ');
}
