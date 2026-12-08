import type { IconName } from '@repo/contracts/kit-symbols';
import type { ReactElement } from 'react';
import { View } from 'react-native';
import { cn } from '#kit/utils';
import { Button } from '#primitives/actions/button';
import { ChromeIconButton } from '#primitives/actions/icon-button';
import { Text } from '#primitives/content/text';
import type { SheetScreenAction } from './sheet-props';
import { drawnAsIcon, type TitleRowProps } from './sheet-title-row-props';

// Back leads the title. Close and page actions belong to the trailing toolbar.
export function SheetTitleRow(props: TitleRowProps): ReactElement {
  return (
    <View className="h-13 shrink-0 flex-row items-center px-4">
      <View
        className={cn(leadingWidth(props), 'h-11 items-start justify-center')}
      >
        <LeadingButton {...props} />
      </View>
      <Title {...props} />
      <View
        className={cn(
          trailingWidth(props),
          'h-11 flex-row items-center justify-end',
        )}
      >
        <Action {...props} />
        {props.onClose && (
          <HeaderIcon icon="close" label="Close" onPress={props.onClose} />
        )}
      </View>
    </View>
  );
}

// Keep the title centered for a single control and leave it room when it shares the bar with two.
const leadingWidth = (props: TitleRowProps): string =>
  props.action && props.onClose ? 'w-11' : trailingWidth(props);

function trailingWidth(props: TitleRowProps): string {
  const textAction = props.action && !drawnAsIcon(props.action);

  if (textAction) return props.onClose ? 'w-33' : 'w-22';

  return props.action && props.onClose ? 'w-22' : 'w-11';
}

function Title(props: TitleRowProps): ReactElement {
  const title = (
    <Text
      role="control"
      accessibilityRole="heading"
      numberOfLines={1}
      className={cn('text-center', !props.subtitle && 'min-w-0 flex-1')}
    >
      {props.title}
    </Text>
  );

  if (!props.subtitle) return title;

  return (
    <View className="min-w-0 flex-1 items-center">
      {title}
      <Text role="secondary" tone="muted" numberOfLines={1}>
        {props.subtitle}
      </Text>
    </View>
  );
}

function LeadingButton(props: TitleRowProps): ReactElement | null {
  if (props.backLabel)
    return (
      <HeaderIcon
        icon="chevron-left"
        label={props.backLabel}
        onPress={props.onBack}
      />
    );

  return null;
}

/*
 * Material's own app bar icons are 24 boxes whose artwork carries its padding inside it; the kit's glyphs
 * fill their box, so at 24 they read a size larger than the header the sheet sits under. The header role
 * is what matches it by eye (owner, 2026-10-21).
 */
function HeaderIcon(props: {
  icon: IconName;
  label: string;
  onPress: () => void;
}): ReactElement {
  return (
    <ChromeIconButton
      variant="ghost"
      icon={props.icon}
      accessibilityLabel={props.label}
      onPress={props.onPress}
    />
  );
}

function Action({ action }: TitleRowProps): ReactElement | null {
  if (!action) return null;

  if (drawnAsIcon(action))
    return (
      <HeaderIcon
        icon={action.icon}
        label={action.label}
        onPress={action.onPress}
      />
    );

  return <TextAction {...action} />;
}

function TextAction(action: SheetScreenAction): ReactElement {
  return (
    <Button
      variant={action.destructive ? 'danger' : 'text'}
      size="sm"
      label={action.label}
      onPress={action.onPress}
    />
  );
}
