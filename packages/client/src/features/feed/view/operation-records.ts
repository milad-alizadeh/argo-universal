import type { SessionUpdate, ToolCallUpdate } from '@repo/contracts';
import {
  argoMcpOperationId,
  calledOperation,
  discoveryTarget,
  isEngineRow,
  isPluginOperation,
  type OperationPresentation,
  recordedOperation,
  withOperationPresentation,
} from './operation-call';

type OperationRecords = ReadonlyMap<string, OperationPresentation>;

const operationKey = (row: ToolCallUpdate, name: string): string =>
  JSON.stringify([row.sessionId, row.turnId, name]);

export function operationRecords(
  rows: readonly SessionUpdate[],
): OperationRecords {
  const records = new Map<string, OperationPresentation>();

  for (const row of rows) {
    if (row.sessionUpdate === 'tool_call_update') collect(records, row);
  }

  return records;
}

function collect(
  records: Map<string, OperationPresentation>,
  row: ToolCallUpdate,
): void {
  const presentation = recordedOperation(row);

  const name = discoveryTarget(row) ?? row.name;

  if (presentation && name) records.set(operationKey(row, name), presentation);
}

const presented = new WeakMap<
  ToolCallUpdate,
  { presentation: OperationPresentation; row: ToolCallUpdate }
>();

function withPresentation(
  row: ToolCallUpdate,
  { label, icon }: OperationPresentation,
): ToolCallUpdate {
  const previous = presented.get(row);

  if (
    previous?.presentation.label === label &&
    previous.presentation.icon === icon
  )
    return previous.row;

  const presentation = { label, icon };
  const next = withOperationPresentation(row, presentation);

  presented.set(row, { presentation, row: next });

  return next;
}

export function presentOperation(
  row: ToolCallUpdate,
  records: OperationRecords,
): ToolCallUpdate {
  const name = calledOperation(row) ?? '';

  if (name === row.name) return row;

  return applyRecord(row, records.get(operationKey(row, name)));
}

function applyRecord(
  row: ToolCallUpdate,
  presentation?: OperationPresentation,
): ToolCallUpdate {
  return presentation ? withPresentation(row, presentation) : row;
}

export function unrecordedPluginOperations(
  rows: readonly SessionUpdate[],
): string[] {
  const records = operationRecords(rows);
  const ids = new Set<string>();

  for (const row of rows) {
    if (row.sessionUpdate !== 'tool_call_update' || isEngineRow(row)) continue;
    const id = argoMcpOperationId(row);

    if (id && isPluginOperation(id) && !records.has(operationKey(row, id)))
      ids.add(id);
  }

  return [...ids];
}

export function presentCatalogOperation(
  row: ToolCallUpdate,
  catalog: ReadonlyMap<string, OperationPresentation>,
): ToolCallUpdate {
  if (isEngineRow(row)) return row;

  return applyRecord(row, catalog.get(argoMcpOperationId(row) ?? ''));
}
