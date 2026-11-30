import { cn } from '@repo/kit/utils';
import type { ReactElement } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { useContentWide } from '#lib/product/content-layout';
import { ScrollFadeView } from '#lib/product/scroll-fade/scroll-fade';
import type { ElicitationActionsProps } from './elicitation-actions';
import type { ElicitationFormProps } from './elicitation-form-props';
import {
  ElicitationHeader,
  type ElicitationHeaderProps,
} from './elicitation-question-header';

// One page of a request, whichever kind it asks: its header, its rows and its actions.
export type ElicitationView = {
  props: ElicitationFormProps;
  state: ElicitationFormProps['state'];
  error?: string;
  header: Omit<ElicitationHeaderProps, 'inactive' | 'onDismiss'>;
  rows: ReactElement;
  // What stops the answer, such as a field to fix.
  validation?: ReactElement;
  actions: Omit<ElicitationActionsProps, 'inactive'>;
  inactive: boolean;
  onEnter: () => void;
};

type ViewProps = { view: ElicitationView };

export const cancel = (view: ElicitationView): void =>
  view.props.onAnswer({ action: 'cancel' });

// The tray scrolls its rows once they outgrow the space between the header and actions.
export function ElicitationBody({
  view,
  inset = false,
  scroll,
}: ViewProps & { inset?: boolean; scroll?: boolean }): ReactElement {
  const wide = useContentWide();

  return (
    <View className={cn(bodyClassName(wide), pointerEvents(view.inactive))}>
      <BodyHeader view={view} inset={inset} />
      <BodyRows rows={view.rows} scroll={scroll} />
    </View>
  );
}

function BodyRows({
  rows,
  scroll,
}: {
  rows: ReactElement;
  scroll?: boolean;
}): ReactElement {
  const maxHeight = useRowsCap();

  if (!scroll) return rows;

  return (
    <ScrollFadeView fitContent testID="elicitation-rows" style={{ maxHeight }}>
      {rows}
    </ScrollFadeView>
  );
}

// The written plan's cap, which the rows never go under.
const smallestCap = 280;

/*
 * One question and its answers are a page, so they show whole: the rows take up to half the window before they
 * scroll, which leaves the Feed above and the Composer below in view.
 */
const useRowsCap = (): number =>
  Math.max(smallestCap, Math.round(useWindowDimensions().height / 2));

function bodyClassName(wide: boolean): string {
  return cn('gap-3 pt-1 ios:pt-9', wide && 'px-3 pt-3');
}

const pointerEvents = (inactive: boolean): string =>
  inactive ? 'pointer-events-none' : 'pointer-events-auto';

function BodyHeader({
  view,
  inset,
}: ViewProps & { inset: boolean }): ReactElement {
  const wide = useContentWide();

  return (
    <View className={cn(!wide && !inset && 'px-4')}>
      <ElicitationHeader
        {...view.header}
        inactive={view.inactive}
        onDismiss={() => cancel(view)}
      />
    </View>
  );
}
