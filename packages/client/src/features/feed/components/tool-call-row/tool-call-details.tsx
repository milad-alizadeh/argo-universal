import type { ToolCallUpdate } from '@repo/contracts';
import {
  CallDivider,
  CallFailure,
  CallField,
  CallFields,
  CallFooter,
  CallText,
} from '@repo/kit/primitives/content/code';
import type * as React from 'react';
import { useToolCallDuration } from '../../hooks/use-tool-call-duration';
import { spacedDuration } from '../../view/duration-text';
import { mcpToolName } from '../../view/mcp-tool-call';
import {
  argoMcpOperationId,
  calledOperation,
  isEngineRow,
} from '../../view/operation-call';
import {
  type CallField as Field,
  type CallResult,
  callError,
  callFields,
  resultFields,
} from '../../view/tool-call-fields';

const rawJson = (row: ToolCallUpdate): string =>
  JSON.stringify({ input: row.rawInput, output: row.rawOutput }, null, 2);

const copyLabels = { copy: 'Copy JSON', copied: 'Copied' };

const fieldRows = (fields: Field[]): React.JSX.Element[] =>
  fields.map((field) => <CallField key={field.label} {...field} />);

const footerName = (row: ToolCallUpdate): string | undefined =>
  argoMcpOperationId(row) ??
  (isEngineRow(row) ? calledOperation(row) : undefined) ??
  mcpToolName(row)?.tool;

function Outcome({
  row,
  result,
}: {
  row: ToolCallUpdate;
  result: CallResult | undefined;
}): React.ReactNode {
  if (row.status === 'failed')
    return <CallFailure status="Failed" message={callError(row)} />;

  if (!result) return null;

  return 'fields' in result ? (
    fieldRows(result.fields)
  ) : (
    <CallText text={result.text} />
  );
}

// A call that reports only raw input and output: its fields, then its outcome, then a quiet footer, on one rule.
export function ToolCallDetails({
  row,
}: {
  row: ToolCallUpdate;
}): React.JSX.Element {
  const fields = callFields(row);
  const result = resultFields(row);
  const duration = useToolCallDuration(row);
  // A returned result sits under its own hairline; an error needs none, its mark sets it apart.
  const divided = fields.length > 0 && result !== undefined;

  return (
    <CallFields failed={row.status === 'failed'} testID="tool-call-details">
      {fieldRows(fields)}
      {divided ? <CallDivider /> : null}
      <Outcome row={row} result={result} />
      <CallFooter
        name={footerName(row)}
        duration={duration && spacedDuration(duration)}
        json={rawJson(row)}
        copyLabels={copyLabels}
      />
    </CallFields>
  );
}
