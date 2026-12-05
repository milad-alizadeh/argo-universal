import type { ReactNode } from 'react';
import { View } from 'react-native';
import { Icon } from '#primitives/content/icon';
import {
  Kbd,
  shortcutKeys,
  type ActionShortcut,
} from '#primitives/content/kbd';
import { Text } from '#primitives/content/text';
import { ItemBadge } from '../../../row-badge';
import type { IconSymbol } from '../../../symbols/icon-symbol';

interface LabelProps {
  label: string;
  icon?: IconSymbol;
  iconBadge?: 'solid' | 'ring';
  content?: ReactNode;
  shortcut?: ActionShortcut;
  subtitle?: string;
  count?: string;
  subtitleTone?: 'warning';
}

export function MenuActionLabel(props: LabelProps): React.JSX.Element {
  return (
    <>
      <LeadingIcon icon={props.icon} badge={props.iconBadge} />
      {props.content ?? <LabelText {...props} />}
      <ShortcutHint shortcut={props.shortcut} />
    </>
  );
}

// The label, with its subtitle under it in the muted tone, or the warning tone when it says something stopped.
function LabelText(props: LabelProps): React.JSX.Element {
  const { label, count, subtitle, subtitleTone } = props;

  if (!subtitle) return <InlineLabel label={label} count={count} />;

  return (
    <View className="flex-1">
      <Text>{label}</Text>
      <Text role="secondary" tone={subtitleTone ?? 'muted'}>
        {subtitle}
      </Text>
    </View>
  );
}

function InlineLabel({
  label,
  count,
}: Pick<LabelProps, 'label' | 'count'>): React.JSX.Element {
  return (
    <Text className="flex-1" numberOfLines={count ? 1 : undefined}>
      {label}
      {count && <Text tone="muted">{` ${count}`}</Text>}
    </Text>
  );
}

function LeadingIcon({
  icon,
  badge,
}: Pick<LabelProps, 'icon'> & {
  badge?: LabelProps['iconBadge'];
}): React.JSX.Element | null {
  if (!icon) return null;

  if (!badge) return <Icon name={icon} size="md" />;

  return (
    <View>
      <Icon name={icon} size="md" />
      {badge === 'solid' ? (
        <ItemBadge badge={{ kind: 'status', tone: 'success' }} />
      ) : (
        <View className="absolute -right-1 -top-1 rounded-full bg-card p-0.5">
          <View className="size-2 rounded-full border border-tertiary" />
        </View>
      )}
    </View>
  );
}

function ShortcutHint({
  shortcut,
}: Pick<LabelProps, 'shortcut'>): React.JSX.Element | null {
  return shortcut ? <Kbd keys={shortcutKeys(shortcut)} /> : null;
}
