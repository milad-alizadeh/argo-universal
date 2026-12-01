import type { z } from 'zod';
import { operations, type OperationDefinition } from '.';
import { operationJsonSchema } from './schema-json';
import { paramsSignature } from './signature';

const firstSentence = (description: string): string =>
  description.split(/(?<=\.)\s/u)[0] ?? description;

// One Operation as the catalog lists it: its id, typed signature and first sentence.
export const catalogEntry = (operation: OperationDefinition): string =>
  `${operation.id}(${paramsSignature(operation.params)}) ${firstSentence(operation.description)}`;

// The Operation's signature and whole input schema, as a refused call answers, so the next call can be right without looking it up.
export function operationUsage(operation: OperationDefinition): string {
  const { $schema: _draft, ...schema } = operationJsonSchema(
    operation.params,
    'input',
  );

  return [
    `Expected: ${catalogEntry(operation)}`,
    `Input schema: ${JSON.stringify(schema)}`,
  ].join('\n');
}

export const catalogLine = (operation: OperationDefinition): string =>
  `- ${catalogEntry(operation)}`;

// The Operations an Agent may run: every one but the App-only ones.
export const agentOperations = (): OperationDefinition[] =>
  Object.values(operations).filter(({ policy }) => policy !== 'person-only');

const sessionConfigExample = {
  configOptions: [{ configId: '<configId>', value: '<value>' }],
} satisfies Pick<
  z.input<(typeof operations)['session.new']['params']>,
  'configOptions'
>;

const catalogIntroduction =
  'Argo Operations (`?` marks optional params). Call simple Operations directly with operation_run. ' +
  'Leave out sessionId and projectId to act on your own Session and Project. ' +
  'session.new starts with your Agent in the Project\'s Checkout choice. Prompt: [{"type":"text","text":"…"}]. ' +
  `Configuration override: ${JSON.stringify(sessionConfigExample)}. Use IDs and values offered by the target Agent. ` +
  'Before passing unfamiliar nested params, call operation_list with {"id":"operation.id"} for its input schema. ' +
  'Use filter to find Operations by intent, including Plugin Operations.';

// Operations the catalog leaves out besides the App-only ones, such as the checklist's while the person has it off.
export type CatalogChoices = { hidden?: ReadonlySet<string> };

// The catalog an Agent runs Operations from without discovery calls: about 2,700 tokens, where every schema is about 29,000.
export const operationCatalog = ({
  hidden = new Set(),
}: CatalogChoices = {}): string =>
  [
    catalogIntroduction,
    ...agentOperations()
      .filter(({ id }) => !hidden.has(id))
      .map(catalogLine),
  ].join('\n');
