import { useWide } from '@repo/kit/use-wide/use-wide';
import { cn } from '@repo/kit/utils';
import type * as React from 'react';
import { createContext, useContext, type Ref } from 'react';
import {
  Platform,
  type ViewInstance,
  type ViewProps,
  View,
} from 'react-native';
import {
  contentShiftVar,
  useContentShift,
  useContentWide,
} from './content-layout';
import { columnGutter } from './content-rule';
import { filledClass } from './session-fill';
import { useContentRule } from './use-content-rule';

// The one surface a Session sits on, the same on a phone and in a window. The screen and the Feed's native fades take it from here.
export const sessionSurface = 'bg-content';

// Match the Composer tray's outer inset and callout padding.
export const feedTrayInsetClass = 'px-10 web:px-7.5';

export function useFeedTrayInset(opensAtStart: boolean | undefined): boolean {
  const wide = useContentWide();

  return wide && !opensAtStart;
}

type SessionColumnProps = ViewProps & {
  ref?: Ref<ViewInstance>;
  fill?: boolean;
  // The column gives its height up to the box it sits in, rather than running past the bottom of it.
  shrink?: boolean;
};

type ColumnPaneProps = Pick<
  SessionColumnProps,
  'fill' | 'shrink' | 'pointerEvents' | 'children'
>;

export const ComposerColumnGutter = createContext(0);

export const WideColumnGutter = createContext<number | undefined>(undefined);

const shrinkClass = 'min-h-0 shrink';

const paneClassName = ({ shrink, fill }: ColumnPaneProps): string =>
  cn('w-full', shrink && shrinkClass, fill && filledClass);

function useColumnGutter(): number {
  const rule = useContentRule();
  const wide = useWide();
  const wideGutter = useContext(WideColumnGutter);

  return wide && wideGutter !== undefined
    ? wideGutter
    : columnGutter(rule, wide);
}

function NativeColumnPane(
  props: ColumnPaneProps & { gutter: number },
): React.JSX.Element {
  const shift = useContentShift();

  return (
    <View
      pointerEvents={props.pointerEvents}
      className={paneClassName(props)}
      style={{
        paddingLeft: props.gutter,
        paddingRight: props.gutter + shift * 2,
      }}
    >
      {props.children}
    </View>
  );
}

// The pane's side padding, the content rule's gutter at the window's Size class. Twice the shift on the trailing side moves the centred column that far towards the leading edge. On web, reading the content shift custom property from CSS avoids re-rendering every Feed row when the Workbench or Inspector toggles.
function ColumnPane(props: ColumnPaneProps): React.JSX.Element {
  const gutter = useColumnGutter();

  if (Platform.OS === 'web') {
    return (
      <View
        pointerEvents={props.pointerEvents}
        className={paneClassName(props)}
        style={{
          paddingLeft: gutter,
          paddingRight: `calc(${gutter}px + var(${contentShiftVar}, 0px) * 2)`,
        }}
      >
        {props.children}
      </View>
    );
  }

  return <NativeColumnPane {...props} gutter={gutter} />;
}

function ColumnBody(props: ViewProps): React.JSX.Element {
  const { maximum } = useContentRule();
  const className = cn('w-full self-center', props.className);

  return (
    <View
      {...props}
      className={className}
      style={[{ maxWidth: maximum }, props.style]}
    >
      {props.children}
    </View>
  );
}

// The Session's one column: as wide as the content rule allows, centred in the pane with the pane's side padding, or beside a Workbench the Frame moved it aside for. CSS centres it on every width change, so nothing in it depends on a width measured earlier.
export function SessionColumn({
  fill,
  shrink,
  ...props
}: SessionColumnProps): React.JSX.Element {
  return (
    <ColumnPane fill={fill} shrink={shrink} pointerEvents={props.pointerEvents}>
      <ColumnBody {...props} />
    </ColumnPane>
  );
}

/*
 * A filled column runs the pane's height, as a plan read full page does. The Composer's column always gives
 * its height up: laid over the Feed's end, it has only the room above the keyboard to draw in (#1529).
 */
export function ComposerColumn(
  props: Pick<ViewProps, 'onLayout' | 'children'> & {
    ref?: Ref<ViewInstance>;
    fill?: boolean;
  },
): React.JSX.Element {
  const gutter = useColumnGutter();

  return (
    <ComposerColumnGutter.Provider value={gutter}>
      <SessionColumn
        {...props}
        shrink
        testID="composer-column"
        className={cn('items-center', shrinkClass, props.fill && filledClass)}
      />
    </ComposerColumnGutter.Provider>
  );
}
