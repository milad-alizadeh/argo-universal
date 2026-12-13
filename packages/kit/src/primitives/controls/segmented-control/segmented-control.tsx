import type { ReactElement } from 'react';
import { cn } from '#kit/utils';
import { Text } from '#primitives/content/text';
import { moveSegment } from './segmented-control-keys';
import type {
  SegmentedControlProps,
  SegmentOption,
} from './segmented-control-props';

/*
 * The web track groups one tab stop; native files keep stock segmented controls. Each label stays on one line: a
 * segment is never narrower than its label, so a narrow track grows rather than wraps.
 */
export function SegmentedControl(props: SegmentedControlProps): ReactElement {
  return (
    <div
      role="group"
      aria-label={props.label}
      className={trackClass(props.disabled)}
    >
      {props.options.map((option) => (
        <Segment key={option.value} {...props} option={option} />
      ))}
    </div>
  );
}

type SegmentProps = SegmentedControlProps & { option: SegmentOption };

function Segment(props: SegmentProps): ReactElement {
  return (
    <button {...segmentProps(props)}>
      <SegmentLabel {...props} />
    </button>
  );
}

function SegmentLabel({
  option,
  value,
  sizing: size,
}: SegmentProps): ReactElement {
  const labelClass = segmentLabelClass(
    !option.detail && option.value === value,
  );

  return (
    <Text
      role="control"
      selectable={false}
      numberOfLines={1}
      className={labelClass}
      tone={option.detail ? 'muted' : undefined}
      style={optionFont(size)}
    >
      {option.label}
      {option.detail && (
        <Text role="badge" tone="warning">
          {' '}
          {option.detail}
        </Text>
      )}
    </Text>
  );
}

const optionFont = (
  size: SegmentedControlProps['sizing'],
): { fontSize: number } | undefined => (size ? { fontSize: 13 } : undefined);

const segmentLabelClass = (selected: boolean): string | undefined =>
  selected ? 'text-segment-selected-foreground' : undefined;

const segmentProps = (
  props: SegmentProps,
): React.ButtonHTMLAttributes<HTMLButtonElement> => ({
  type: 'button',
  role: 'button',
  'aria-pressed': props.option.value === props.value,
  disabled: props.disabled || props.option.disabled,
  tabIndex: tabStop(props) ? 0 : -1,
  onClick: () => props.onValueChange(props.option.value),
  onKeyDown: moveSegment,
  className: segmentClass(props.option.value === props.value, props.sizing),
});

function tabStop(props: SegmentProps): boolean {
  const enabled = props.options.filter((option) => !option.disabled);

  const chosen =
    enabled.find((option) => option.value === props.value) ?? enabled[0];

  return chosen?.value === props.option.value;
}

const trackClass = (disabled?: boolean): string =>
  cn(
    'flex min-h-8 gap-0.5 rounded-control bg-tint p-0.5 dark:bg-muted segmented-control-track',
    disabled && 'opacity-50',
  );

const segmentClass = (
  selected: boolean,
  sizing: SegmentedControlProps['sizing'],
): string =>
  cn(
    'cursor-pointer rounded-md border-0 py-1 outline-none disabled:cursor-default',
    sizing ? 'px-1.5' : 'px-3',
    sizing === 'intrinsic' ? 'grow basis-auto' : 'flex-1',
    selected
      ? 'bg-card dark:bg-tertiary segment-selected'
      : 'bg-transparent enabled:hover:bg-hover enabled:active:bg-pressed',
  );
