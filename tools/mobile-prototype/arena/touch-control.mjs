import { observePress, pressHook } from './contact.mjs';

function touchLabel(React, children) {
  return React.Children.toArray(children).find(
    (c) => typeof c.props?.children === 'string',
  )?.props.children;
}

export function touchControl(React) {
  const h = React.createElement;
  const { usePressability, Opacity } = pressHook(React);

  return function Touch(props) {
    if (Opacity && props.testID === 'searchBox-crossButton')
      return h(Opacity, { ...props, onPress: observePress(props.onPress) });

    return h(Adapter, props);
  };

  function Adapter(props) {
    const { onPress, children, testID, style, accessibilityLabel } = props;

    const handlers = usePressability({
      onPress: observePress(onPress),
      pressRectOffset: props.pressRetentionOffset,
      disabled: props.disabled,
      hitSlop: props.hitSlop,
    });

    if (process.env.ARENA_NORMAL === '1') {
      const label = testID || accessibilityLabel;

      if (!label) throw new Error('No touch id');

      return h(
        'Button',
        {
          ...handlers,
          ...inputProps(props),
          label,
          onPress,
          testID,
          style,
          variant: 'secondary',
          onAccessibilityEscape: props.onAccessibilityEscape,
          accessible: props.accessible,
          disabled: props.disabled,
          accessibilityLabel,
          accessibilityRole: props.accessibilityRole,
          accessibilityState: props.accessibilityState,
          accessibilityElementsHidden: props.accessibilityElementsHidden,
        },
        children,
      );
    }

    const label = touchLabel(React, children);

    if (!label) throw new Error('No touch label ' + testID);

    return h(
      'Button',
      { label, onPress, testID, style, variant: 'secondary' },
      children,
    );
  }
}

function inputProps(props) {
  return {
    focusable:
      props.focusable !== false &&
      props.onPress !== undefined &&
      !props.disabled,
    pointerEvents: props.pointerEvents,
    hitSlop: props.hitSlop,
  };
}
