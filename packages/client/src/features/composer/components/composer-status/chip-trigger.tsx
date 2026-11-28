import { Pill, type PillProps } from '@repo/kit/primitives/status/pill';
import type { ReactElement } from 'react';
import { useContentWide } from '#lib/product/content-layout';
import { usesPhoneComposer } from '../composer/phone-composer';

export type ChipTriggerProps = Omit<PillProps, 'text' | 'variant'> & {
  label: string;
};

export function ChipTrigger({
  label,
  ...props
}: ChipTriggerProps): ReactElement {
  const wide = useContentWide();

  return (
    <Pill
      {...props}
      inset={usesPhoneComposer(wide)}
      variant="control"
      text={label}
    />
  );
}
