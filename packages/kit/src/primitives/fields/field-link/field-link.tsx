import { Row, Spacer } from '@expo/ui';
import type { ReactElement } from 'react';
import { Pressable, View } from 'react-native';
import { useNativeTheme } from '#kit/native-theme';
import { cn } from '#kit/utils';
import { NativeText } from '#primitives/content/native-text';
import {
  RowTitle,
  rowPressTargetClassName,
  useRowPressable,
} from '#primitives/fields/field-row';
import { StatusDot } from '#primitives/status/status-dot';
import { NativeIcon } from '../../../symbols/native-icon';
import { FieldLinkMark } from './field-link-mark';
import type { FieldLinkRowProps } from './field-link-props';
import { FieldLinkRing } from './field-link-ring';
import { ringValueTone } from './field-link-ring-values';
import { linkLabel, linkTone } from './field-link-tone';

// Radix's Trigger hands its child the anchor ref and popup state, as a Drill's popover opens beside the row.
type Anchor = Pick<
  React.ComponentProps<typeof Pressable>,
  'ref' | 'aria-expanded'
> & {
  'aria-haspopup'?: 'dialog';
  'aria-controls'?: string;
};

type FieldLinkProps = FieldLinkRowProps & Anchor;

/*
 * A row that opens a page ends in what the page holds, muted, then the kit's disclosure chevron, which the web draws
 * itself (ADR-0041). Expo's web Row presses without a role, so the whole row is a link named by its title and value.
 * A row with `action` opens no page: it is a button and ends in no chevron.
 * A popover's Trigger may anchor on it, so the web row passes the anchor ref and popup state on to its Pressable.
 */
export function FieldLink(props: FieldLinkProps): ReactElement {
  useRowPressable(!props.disabled);

  return (
    <Pressable {...linkProps(props)}>
      <LinkRow {...props} />
    </Pressable>
  );
}

type Attributes = React.ComponentProps<typeof Pressable> & Anchor;

const linkProps = (props: FieldLinkProps): Attributes => ({
  ref: props.ref,
  'aria-haspopup': props['aria-haspopup'],
  'aria-expanded': props['aria-expanded'],
  'aria-controls': props['aria-controls'],
  role: props.action ? 'button' : 'link',
  'aria-label': linkLabel(props),
  disabled: props.disabled,
  onPress: props.onPress,
  onKeyDown: (event) => followOnEnter(event, props),
  className: rowClassName(props),
});

// A disabled row dims to half, as the web menu's disabled items do.
const disabledClassName = 'opacity-50';

const rowClassName = (props: FieldLinkRowProps): string =>
  cn(
    rowPressTargetClassName,
    props.roomy && 'py-3.5',
    props.disabled && disabledClassName,
  );

const LinkRow = (props: FieldLinkProps): ReactElement => (
  <Row alignment="center">
    <LinkLeading mark={props.leadingMark} />
    <View className={cn('min-w-0 shrink', props.leadingMark && 'ml-3')}>
      <RowTitle {...props} tone={linkTone(props)} />
    </View>
    <Spacer flexible />
    {props.status?.tone && <StatusDot tone={props.status.tone} />}
    {props.ring && <FieldLinkRing ring={props.ring} />}
    {props.value ? <LinkValue value={props.value} ring={props.ring} /> : null}
    <LinkDisclosure action={props.action} />
  </Row>
);

const LinkLeading = ({
  mark,
}: {
  mark: FieldLinkProps['leadingMark'];
}): ReactElement | null => (mark ? <FieldLinkMark mark={mark} /> : null);

const LinkDisclosure = ({
  action,
}: Pick<FieldLinkProps, 'action'>): ReactElement | null =>
  action ? null : <Chevron />;

/*
 * A long value takes one line and truncates before the title does (#1750): its shrink factor outweighs the title's 1,
 * so the row squeezes the value first. The flexible Spacer gives way to nothing on a full row, so the value keeps the
 * least gap a FieldGroup.Value keeps from its title, and the two never run together.
 */
const LinkValue = (
  props: Pick<FieldLinkProps, 'ring'> & { value: string },
): ReactElement => (
  <View className={cn('min-w-0 shrink-9999', props.ring ? 'ml-2' : 'ml-4')}>
    <NativeText tone={ringValueTone(props.ring)} numberOfLines={1}>
      {props.value}
    </NativeText>
  </View>
);

// React Native Web leaves Enter on a link to the browser, which follows only an anchor's href; this row has none.
function followOnEnter(
  event: { nativeEvent: { key: string } },
  props: FieldLinkProps,
): void {
  if (event.nativeEvent.key === 'Enter' && !props.disabled) props.onPress();
}

function Chevron(): ReactElement {
  const color = useNativeTheme().colors.tertiary;

  return (
    <View className={chevronEnd}>
      <NativeIcon name="web-disclosure" size="sm" color={color} />
    </View>
  );
}

/*
 * The chevron's stroke ends three eighths of its box short of the right edge; pulling the box out by that much lines
 * the stroke's end up with the values in the rows above, as iOS does (to the nearest spacing step).
 */
const chevronEnd = '-mr-2 wide:-mr-1.5';
