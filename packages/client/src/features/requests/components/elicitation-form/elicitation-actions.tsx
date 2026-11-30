import { Button, type ButtonProps } from '@repo/kit/primitives/actions/button';
import type { ReactElement } from 'react';
import { useContentWide } from '#lib/product/content-layout';
import { requestActionSize } from '../request-card/request-action';

export type ElicitationActionsProps = {
  // Submit on the last page, Next before it.
  last: boolean;
  submitting: boolean;
  inactive: boolean;
  canSubmit: boolean;
  onSubmit: () => void;
  onSkip: () => void;
};

// Wide, Skip leads Submit at the card's end; a phone stacks Submit over Skip at full width.
export function ElicitationActions(
  props: ElicitationActionsProps,
): ReactElement {
  const wide = useContentWide();
  const submit = submitProps(props, wide);
  const skip = skipProps(props, wide);
  const [first, second] = wide ? [skip, submit] : [submit, skip];

  return (
    <>
      <Button {...first} />
      <Button {...second} />
    </>
  );
}

function actionProps(wide: boolean): Pick<ButtonProps, 'size' | 'fullWidth'> {
  return {
    size: requestActionSize(wide),
    fullWidth: !wide,
  };
}

function submitProps(
  props: ElicitationActionsProps,
  wide: boolean,
): ButtonProps {
  return {
    ...actionProps(wide),
    label: submitLabel(props),
    disabled: props.inactive || !props.canSubmit || props.submitting,
    onPress: props.onSubmit,
  };
}

// Skip is a text button wide and on iOS (SwiftUI's borderless style); Android and narrow web outline it.
function skipProps(props: ElicitationActionsProps, wide: boolean): ButtonProps {
  return {
    ...actionProps(wide),
    label: 'Skip',
    variant: 'text',
    disabled: props.inactive,
    onPress: props.onSkip,
  };
}

function submitLabel(props: ElicitationActionsProps): string {
  if (props.submitting) return 'Sending…';

  return props.last ? 'Submit' : 'Next';
}
