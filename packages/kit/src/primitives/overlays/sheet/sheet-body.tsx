import { useMemo, useState, type ReactElement, type ReactNode } from 'react';
import {
  Platform,
  ScrollView,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
  type ViewProps,
} from 'react-native';
import {
  initialWindowMetrics,
  useSafeAreaFrame,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { ScrollEndGapContext, SheetScrollContext } from '#kit/scroll-surface';
import {
  SheetHeaderClaimContext,
  headerClaims,
  type OnHeaderClaim,
  type SheetHeaderClaim,
} from '#kit/sheet-header-claim';
import { cn } from '#kit/utils';
import { isDismissible } from './sheet-dismissible';
import { fittedSheetHeight } from './sheet-fitted-height';
import { SheetFooter } from './sheet-footer';
import { SheetInset, sheetInsetTop } from './sheet-inset';
import type { SheetProps } from './sheet-props';
import { ReactContent } from './sheet-react-content';

type BodyProps = Pick<
  SheetProps,
  | 'label'
  | 'footer'
  | 'contentScrolls'
  | 'fitToViewport'
  | 'dismissible'
  | 'onOpenChange'
  | 'inset'
> & {
  // The page fills the sheet's height, as a sheet with detents gives it.
  fill: boolean;
  underHeader?: boolean;
  // iOS: whether a scroller at the top of a page that scrolls itself takes the header back.
  onHeaderClaim?: OnHeaderClaim;
  viewportHeight?: number;
  children: ReactNode;
};

/*
 * A phone sheet's React Native content: the page, scrolled unless it scrolls itself, and the footer under
 * it. Both systems lay a sheet over the home indicator and the gesture bar, so the body holds its last row
 * clear of them — at the end of what scrolls, so the page still fills the sheet to its edge, and as padding
 * only under a footer, which sits below the scroller and cannot scroll clear of one (owner, 2026-10-20).
 */
export function SheetBody(props: BodyProps): ReactElement {
  const gap = useBottomGap(props);
  const viewport = useScrollViewport(props);
  const body = useBodyProps(props, gap.padded);

  return (
    <ReactContent>
      <SheetScrollContext value={viewport.context}>
        <ScrollEndGapContext value={gap.scrolled}>
          <View {...body}>
            <ScreenContent
              {...props}
              {...viewport.context}
              gap={gap.scrolled}
            />
            {viewport.footer}
          </View>
        </ScrollEndGapContext>
      </SheetScrollContext>
    </ReactContent>
  );
}

interface ScrollViewport {
  context: { viewportHeight?: number };
  footer: ReactNode;
}

const unboundedViewport = {};

function useScrollViewport({
  viewportHeight,
  footer,
}: BodyProps): ScrollViewport {
  const [footerHeight, setFooterHeight] = useState(0);

  if (viewportHeight === undefined)
    return {
      context: unboundedViewport,
      footer: <SheetFooter>{footer}</SheetFooter>,
    };

  if (!footer) return { context: { viewportHeight }, footer };

  return {
    context: { viewportHeight: Math.max(0, viewportHeight - footerHeight) },
    footer: (
      <MeasuredFooter onHeight={setFooterHeight}>{footer}</MeasuredFooter>
    ),
  };
}

function MeasuredFooter(props: {
  children: ReactNode;
  onHeight: (height: number) => void;
}): ReactElement {
  const measure = (event: LayoutChangeEvent): void =>
    props.onHeight(event.nativeEvent.layout.height);

  return <SheetFooter onLayout={measure}>{props.children}</SheetFooter>;
}

interface BottomGap {
  // The clear space the scrolled content ends on, so the page still fills the sheet to its edge.
  scrolled: number;
  // A footer sits below the scroller and cannot scroll clear of the bar, so it is padded instead.
  padded?: { paddingBottom: number };
}

/*
 * Material's ModalBottomSheet already holds its content inside the system bars, so an Android sheet that
 * added the inset again would stop its last row two gesture bars above the screen. Only iOS lays its sheet
 * over the home indicator, so only iOS asks for the clear space (owner, 2026-10-20).
 */
function useBottomGap(props: Pick<BodyProps, 'footer'>): BottomGap {
  const { bottom } = useSafeAreaInsets();
  const clear = Platform.OS === 'android' ? 0 : bottom;

  if (props.footer) return { scrolled: 0, padded: { paddingBottom: clear } };

  return { scrolled: clear };
}

function useFittedHeight({
  fill,
  fitToViewport,
}: BodyProps): number | undefined {
  const window = useWindowDimensions();
  const frame = useSafeAreaFrame();
  const insets = useSafeAreaInsets();

  if (fill || !fitToViewport) return undefined;

  return fittedSheetHeight({
    window,
    frame,
    insets,
    initial: initialWindowMetrics,
    android: Platform.OS === 'android',
  });
}

function useBodyProps(
  props: BodyProps,
  padding: BottomGap['padded'],
): ViewProps {
  const maxHeight = useFittedHeight(props);

  return {
    className: cn(
      'min-h-0',
      props.fill && props.viewportHeight === undefined && 'flex-1',
    ),
    style: { height: props.viewportHeight, maxHeight, ...padding },
    accessibilityLabel: props.label,
    accessibilityViewIsModal: true,
    onAccessibilityEscape: () => escape(props),
  };
}

function escape(props: Pick<BodyProps, 'dismissible' | 'onOpenChange'>): void {
  if (isDismissible(props.dismissible)) props.onOpenChange(false);
}

// A page that scrolls itself, such as a long list, gets no second scroller around it.
function ScreenContent(props: BodyProps & { gap: number }): ReactElement {
  const claim = useHeaderClaim(props.onHeaderClaim, sheetInsetTop(props.inset));

  if (!props.contentScrolls) return <ScreenScroll {...props} />;

  const page = (
    <SheetInset
      attach={claim?.attach}
      inset={props.inset}
      className={cn(props.fill && 'min-h-0 flex-1')}
    >
      {props.children}
    </SheetInset>
  );

  if (!claim) return page;

  return (
    <SheetHeaderClaimContext value={claim}>{page}</SheetHeaderClaimContext>
  );
}

function useHeaderClaim(
  onHeaderClaim: BodyProps['onHeaderClaim'],
  leadingGap: number,
): SheetHeaderClaim | undefined {
  return useMemo(
    () => onHeaderClaim && headerClaims(onHeaderClaim, leadingGap),
    [onHeaderClaim, leadingGap],
  );
}

// The sheet's own scroller ends on the gap, as a List it wraps would.
function ScreenScroll(props: BodyProps & { gap: number }): ReactElement {
  return (
    <ScrollView
      className={cn('min-h-0 shrink', props.fill && 'flex-1')}
      style={{ maxHeight: props.viewportHeight }}
      contentContainerStyle={{ paddingBottom: props.gap }}
      contentInsetAdjustmentBehavior={props.underHeader ? 'automatic' : 'never'}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets={!props.footer}
      nestedScrollEnabled
    >
      <SheetInset inset={props.inset}>{props.children}</SheetInset>
    </ScrollView>
  );
}
