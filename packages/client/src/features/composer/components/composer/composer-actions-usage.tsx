import { FieldGroup } from '@repo/kit/primitives/fields/field-group';
import { Sheet, useSheet } from '@repo/kit/primitives/overlays/sheet';
import type { ReactElement } from 'react';
import type { useAfterClose } from '../../hooks/use-after-close';
import { shortestWindowLimit } from '../../utils/shortest-window-limit';
import {
  usageNearlyFull,
  type ComposerContext,
  type ComposerStatusProps,
} from '../../utils/status';
import { ContextField } from '../composer-status/context-field';
import { UsageSheetPage } from '../composer-status/usage-control';

type Usage = NonNullable<ComposerStatusProps['usage']>;

type Close = ReturnType<typeof useAfterClose>['close'];

const usagePage = 'usage';

// The page Usage opens on the plus sheet's own stack: every limit, with Manage and Handoff closing the sheet first.
export function usageScreen(usage: Usage, close: Close): ReactElement {
  return (
    <Sheet.Screen name={usagePage} title="Usage">
      <UsageSheetPage usage={usage} close={close} />
    </Sheet.Screen>
  );
}

/*
 * The Session's Context, where the Agent and model rows put it in this sheet, then the Usage row that opens the
 * limits. A call, as addSection is, so the FieldGroup finds the section.
 */
export function contextAndUsageSection({
  context,
  usage,
  close,
}: {
  context?: ComposerContext;
  usage?: Usage;
  close: Close;
}): ReactElement | null {
  if (!context && !usage) return null;

  return (
    <FieldGroup.Section key="context" title={contextTitle(context, usage)}>
      {context && (
        <ContextField
          context={context}
          close={() => close()}
          labelled={false}
        />
      )}
      {usage && <UsageLink usage={usage} />}
    </FieldGroup.Section>
  );
}

// Without the Context card the section holds the Usage row alone, which names itself, so it takes no heading.
const contextTitle = (
  context: ComposerContext | undefined,
  usage: Usage | undefined,
): string | undefined => {
  if (!context) return undefined;

  return usage ? 'Context and usage' : 'Context';
};

/*
 * Usage, valued by the limit with the shortest window, its ring red as it nears the end. The page lists every
 * limit.
 */
function UsageLink({ usage }: { usage: Usage }): ReactElement | null {
  const sheet = useSheet();
  const limit = shortestWindowLimit(usage.limits);

  if (!limit) return null;

  return (
    <FieldGroup.Link
      title="Usage"
      leading="usage"
      value={`${limit.usedPercent}%`}
      ring={{
        percent: limit.usedPercent,
        tone: usageNearlyFull(limit) ? 'danger' : undefined,
      }}
      onPress={() => sheet.push(usagePage)}
    />
  );
}
