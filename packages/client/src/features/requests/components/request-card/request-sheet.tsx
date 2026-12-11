import { Sheet, type SheetProps } from '@repo/kit/primitives/overlays/sheet';
import { SizeClass } from '@repo/kit/size-class/size-class';
import type { ReactNode } from 'react';
import { ContentWidthProvider } from '#lib/product/content-layout';
import type { RequestCardProps } from './request-card';
import { RequestFooter } from './request-footer';

type SheetRequestProps = Omit<RequestCardProps, 'children'> & {
  container: ReactNode;
  children: ReactNode;
};

export function SheetWhenCompact(props: SheetRequestProps): ReactNode {
  return (
    <SizeClass
      compact={<CompactRequestSheet {...props} />}
      wide={props.container}
    />
  );
}

function CompactRequestSheet(props: SheetRequestProps): ReactNode {
  if (!props.fittedSheet) return <PagedRequestSheet {...props} />;

  return (
    <RequestSheet
      {...props}
      label={props.sheetLabel}
      dismissible={false}
      onOpenChange={keepOpen}
    />
  );
}

// The plan opens another page from its request, so it keeps a navigation root.
function PagedRequestSheet(props: SheetRequestProps): ReactNode {
  return (
    <Sheet
      open
      onOpenChange={keepOpen}
      dismissible={false}
      detents={['medium', 'large']}
      label={props.sheetLabel}
      footer={
        <ContentWidthProvider wide={false}>
          <RequestFooter {...props} />
        </ContentWidthProvider>
      }
    >
      <Sheet.Screen name="request" title={props.sheetLabel}>
        <ContentWidthProvider wide={false}>
          {props.children}
        </ContentWidthProvider>
      </Sheet.Screen>
    </Sheet>
  );
}

const keepOpen = (): void => {};

type RequestSheetProps = Pick<
  SheetProps,
  'label' | 'dismissible' | 'onOpenChange' | 'inset' | 'children'
> &
  Pick<
    RequestCardProps,
    'state' | 'mutedStatus' | 'actions' | 'footerClassName'
  >;

// The kit fits a single page to its content and scrolls it above the fixed footer.
export function RequestSheet({
  label,
  dismissible,
  onOpenChange,
  inset,
  children,
  ...footer
}: RequestSheetProps): ReactNode {
  return (
    <Sheet
      open
      fitToViewport
      label={label}
      dismissible={dismissible}
      onOpenChange={onOpenChange}
      inset={inset}
      footer={
        <ContentWidthProvider wide={false}>
          <RequestFooter {...footer} surface="tray" />
        </ContentWidthProvider>
      }
    >
      <ContentWidthProvider wide={false}>{children}</ContentWidthProvider>
    </Sheet>
  );
}
