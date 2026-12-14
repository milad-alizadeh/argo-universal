import { Button } from '@repo/kit/primitives/actions/button';
import { cn } from '@repo/kit/utils';
import type { JSX } from 'react';
import { View } from 'react-native';
import {
  contextDescription,
  contextUsedLabel,
  compactNumber,
  contextMeterZone,
  contextZone,
  type ContextZone,
} from '../../utils/status';
import type { ContextSheetContentProps } from './context-sheet-content';
import { ContextSheetContent } from './context-sheet-content';
import { ContextZones } from './context-zones';
import { Meter } from './status-meter';
import { phoneSheet, unselectableTextClassName } from './status-surface';
import { StatusText } from './status-text';

type ContextContentProps = ContextSheetContentProps;

function ContextHeading({
  context,
}: Pick<ContextContentProps, 'context'>): JSX.Element {
  return (
    <View className="px-0 gap-0.5">
      <StatusText role={'heading'} className="select-none">
        Context window
      </StatusText>
      <StatusText role="secondary" className="select-none">
        {contextDescription(context)}
      </StatusText>
    </View>
  );
}

function ContextZoneLabel({
  zone,
  percent,
}: {
  zone: ContextZone;
  percent: number;
}): JSX.Element {
  const smart = zone === 'smart';

  return (
    <StatusText
      role="secondary"
      className={cn(
        unselectableTextClassName,
        'ml-auto',
        smart ? 'text-success' : 'text-warning',
      )}
    >
      {percent}% · {smart ? 'Smart zone' : 'Dumb zone'}
    </StatusText>
  );
}

function ContextTokenValues({
  context,
}: Pick<ContextContentProps, 'context'>): JSX.Element {
  return (
    <>
      <StatusText role="title" className="select-none">
        {contextUsedLabel(context)}
      </StatusText>
      <StatusText role="body" className="select-none text-muted-foreground">
        / {compactNumber(context.size)} tokens
      </StatusText>
    </>
  );
}

function ContextTotals({
  context,
  percent,
}: Pick<ContextContentProps, 'context' | 'percent'>): JSX.Element {
  return (
    <View className="px-0 gap-2">
      <View className="flex-row items-baseline gap-1">
        <ContextTokenValues context={context} />
        <ContextZoneLabel zone={contextZone(context)} percent={percent} />
      </View>
      <Meter percent={percent} zone={contextMeterZone(context)} />
    </View>
  );
}

const compactButtonProps = {
  variant: 'secondary',
  label: 'Compact',
  icon: 'compaction',
  size: 'xs',
} as const;

type CompactContextProps = Pick<ContextContentProps, 'context' | 'close'>;

function CompactContext(props: CompactContextProps): JSX.Element {
  const { context, close } = props;

  const compact = (): void => {
    context.onCompact?.();
    close();
  };

  return (
    <View className="px-0 gap-3 flex-row items-center">
      <StatusText role="secondary" className="select-none flex-1">
        Compact before the next task.
      </StatusText>
      <Button {...compactButtonProps} onPress={compact} />
    </View>
  );
}

// A phone's sheet draws grouped cards, as Settings does; its page header already reads "Context window".
export function ContextContent(props: ContextContentProps): JSX.Element {
  if (phoneSheet) return <ContextSheetContent {...props} />;

  return <ContextPopoverContent {...props} />;
}

function ContextPopoverContent({
  context,
  percent,
  close,
}: ContextContentProps): JSX.Element {
  return (
    <View className="p-4 gap-3.5">
      <ContextHeading context={context} />
      <ContextTotals context={context} percent={percent} />
      <ContextZones />
      {context.onCompact && <CompactContext context={context} close={close} />}
    </View>
  );
}
