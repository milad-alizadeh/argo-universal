import {
  type ComponentProps,
  createContext,
  memo,
  type ReactElement,
  type ReactNode,
  useContext,
} from 'react';
import { Text as NativeText } from 'react-native';

type TextElementProps = ComponentProps<typeof NativeText>;

const TextChildrenContext = createContext<ReactNode>(null);

function TextChildren(): ReactNode {
  return useContext(TextChildrenContext);
}

/*
 * React Native Web supplies dir="auto" for a root Text and creates a locale
 * provider each time that element renders. Change the children inside the
 * element so an append keeps its locale, while a language or style change can
 * still redraw the element itself.
 */
const TextWithChildren = memo(function TextWithChildren(
  props: Omit<TextElementProps, 'children'>,
): ReactElement {
  return (
    <NativeText {...props}>
      <TextChildren />
    </NativeText>
  );
});

export function TextElement({
  children,
  ...props
}: TextElementProps): ReactElement {
  return (
    <TextChildrenContext value={children}>
      <TextWithChildren {...props} />
    </TextChildrenContext>
  );
}
