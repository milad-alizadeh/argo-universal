import type { RunConfigurationRow } from '@repo/contracts';
import { IconButton } from '@repo/kit/primitives/actions/icon-button';
import { Icon } from '@repo/kit/primitives/content/icon';
import { Link } from '@repo/kit/primitives/content/link';
import { Text } from '@repo/kit/primitives/content/text';
import { StatusDot } from '@repo/kit/primitives/status/status-dot';
import { useClock } from '@repo/kit/use-clock';
import type { ReactElement } from 'react';
import { View } from 'react-native';
import { runIsActive, runStatusLabel, runStatusTone } from './run-status';
import type { SessionRuns } from './session-workbench-runs';

type Props = {
  run: RunConfigurationRow;
  controls: SessionRuns;
  visible?: boolean;
  compact?: boolean;
  // The phone's Terminal picker, which names the Terminal in the icon's place.
  picker?: ReactElement;
};

const phoneAction = { diameter: 32, hitSize: 44, material: 'plain' } as const;

function RunHeader({ run, controls, compact, picker }: Props): ReactElement {
  const { name, status } = run;
  const active = runIsActive(run);
  const now = useClock(active, controls.now);

  return (
    <View
      className={`min-w-0 flex-row items-center gap-2 ${compact ? '' : 'min-h-8 pl-2'}`}
    >
      {picker ?? <Icon name="terminal" tone="muted" />}
      {!compact && (
        <View className="min-w-0 shrink">
          <Text numberOfLines={1}>{name}</Text>
        </View>
      )}
      <StatusDot tone={runStatusTone[status]} size="sm" />
      <View className="min-w-0 flex-1">
        <Text role="secondary" tone="muted" numberOfLines={1}>
          {runStatusLabel(run, now, true)}
        </Text>
      </View>
      <View className="shrink-0 flex-row items-center">
        <IconButton
          icon="retry"
          variant="ghost"
          size="sm"
          insetCircle={compact ? phoneAction : undefined}
          accessibilityLabel={`Restart ${name}`}
          onPress={() => controls.onRestart(name)}
        />
        <IconButton
          icon="stop"
          variant="ghost"
          size="sm"
          insetCircle={compact ? phoneAction : undefined}
          danger
          disabled={!active}
          accessibilityLabel={`Stop ${name}`}
          onPress={() => controls.onStop(name)}
        />
      </View>
    </View>
  );
}

function RunAddress({
  url,
  compact,
}: {
  url: string;
  compact?: boolean;
}): ReactElement {
  return (
    <View className="min-w-0 flex-row items-center gap-2 rounded-control bg-muted px-2 py-1">
      {!compact && <Icon name="external-link" tone="muted" />}
      <View className="min-w-0 flex-1">
        <Text role="secondary-code" tone="muted" numberOfLines={1}>
          {compact ? url : <Link href={url} label={url} />}
        </Text>
      </View>
    </View>
  );
}

export function RunInspector({
  run,
  controls,
  visible = true,
  compact,
  picker,
}: Props): ReactElement {
  return (
    <View className={`min-h-0 flex-1 gap-2 pb-2 ${compact ? 'px-2' : 'px-3'}`}>
      <RunHeader {...{ run, controls, compact, picker }} />
      {run.url && <RunAddress url={run.url} compact={compact} />}
      {controls.renderTerminal(run, visible, compact)}
    </View>
  );
}
