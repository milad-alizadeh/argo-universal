import * as WebPopover from '@radix-ui/react-popover';
import {
  useContext,
  type FocusEvent,
  type PointerEvent,
  type ReactElement,
  type ReactNode,
  type HTMLAttributes,
} from 'react';
import TextAncestorContext from 'react-native-web/dist/exports/Text/TextAncestorContext';
import { Text } from '#primitives/content/text';
import { Popover, PopoverContent } from '#primitives/overlays/popover';
import { ToneMark } from '../../../tone-mark';
import {
  LinkPreviewContext,
  LinkToneContext,
  type LinkMark,
} from './link-preview-context';
import type { LinkPreviewProps } from './link-preview-props';
import { useLinkMark } from './use-link-mark';
import { useLinkPreview, type PreviewState } from './use-link-preview';

const preventFocus = (event: Event): void => event.preventDefault();

export function LinkPreview(props: LinkPreviewProps): ReactElement {
  return <Preview key={props.href} {...props} />;
}

function Preview({ href, children }: LinkPreviewProps): ReactElement {
  const state = useLinkPreview();
  const mark = useLinkMark(href);

  return (
    <Popover open={state.open} onOpenChange={state.setOpen} inline>
      <PreviewAnchor state={state}>
        <LinkMarkGlyph mark={mark} />
        <LinkToneContext value={mark?.tone ?? null}>{children}</LinkToneContext>
      </PreviewAnchor>
      {state.open && <PreviewContent href={href} state={state} />}
    </Popover>
  );
}

function PreviewAnchor({
  state,
  children,
}: {
  state: PreviewState;
  children: ReactNode;
}): ReactElement {
  return (
    <WebPopover.Anchor asChild>
      <span {...anchorHandlers(state)}>{children}</span>
    </WebPopover.Anchor>
  );
}

function LinkMarkGlyph({
  mark,
}: {
  mark: LinkMark | null;
}): ReactElement | null {
  if (!mark) return null;

  // The word joiner forbids a line break between the mark and the label that follows it.
  return (
    <span aria-hidden>
      <span className="relative -top-px me-0.5 inline-flex align-middle">
        <ToneMark {...mark} />
      </span>
      {'⁠'}
    </span>
  );
}

function pointerEnter(enter: () => void): (event: PointerEvent) => void {
  return (event): void => {
    if (event.pointerType !== 'touch') enter();
  };
}

function keyboardFocus(enter: () => void): (event: FocusEvent) => void {
  return (event): void => {
    if (event.target.matches(':focus-visible')) enter();
  };
}

function PreviewContent({
  href,
  state,
}: {
  href: string;
  state: PreviewState;
}): ReactElement {
  const Content = useContext(LinkPreviewContext)?.Content;

  const draw = (card: ReactNode): ReactElement => (
    <PopoverContent {...contentProps(href, card)}>
      {/* The portal keeps the Link's Text context. The card needs to draw block Views and Texts. */}
      <TextAncestorContext.Provider value={false}>
        <div onPointerEnter={state.clear} onPointerLeave={state.leave}>
          {card || <UrlTooltip href={href} />}
        </div>
      </TextAncestorContext.Provider>
    </PopoverContent>
  );

  return Content && /^https?:\/\//i.test(href) ? (
    <Content href={href}>{draw}</Content>
  ) : (
    draw(null)
  );
}

function contentClassName(data: ReactNode): string {
  return data
    ? 'w-80 max-w-full overflow-hidden p-0'
    : 'w-auto max-w-64 rounded-sm border-0 bg-primary px-2 py-1 shadow-control';
}

function UrlTooltip({ href }: { href: string }): ReactElement {
  return (
    <div role="tooltip">
      <Text
        role="secondary"
        className="text-primary-foreground whitespace-normal"
      >
        {href}
      </Text>
    </div>
  );
}

function anchorHandlers(state: PreviewState): HTMLAttributes<HTMLSpanElement> {
  return {
    onPointerEnter: pointerEnter(state.enter),
    onPointerLeave: state.leave,
    onFocus: keyboardFocus(state.enter),
    onBlur: state.leave,
    onClickCapture: state.close,
  };
}

function contentProps(
  href: string,
  data: ReactNode,
): React.ComponentProps<typeof PopoverContent> {
  return {
    side: 'bottom',
    align: 'start',
    sideOffset: 4,
    accessibilityLabel: data ? 'Link preview' : href,
    onOpenAutoFocus: preventFocus,
    onCloseAutoFocus: preventFocus,
    className: contentClassName(data),
  };
}
