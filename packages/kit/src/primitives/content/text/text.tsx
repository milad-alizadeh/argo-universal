import { textDefaults } from '@repo/contracts/kit-tokens';
import type { ReactElement } from 'react';
import * as React from 'react';
import { Dimensions, PixelRatio, Platform, Text as RNText } from 'react-native';
import { useResolveClassNames } from 'uniwind';
import { cn } from '#kit/utils';
import { useSkeletonLoading } from '#primitives/status/skeleton';
import { isPerSizeClass } from '../../../use-size-class/size-class-value';
import { useSizeClassValue } from '../../../use-size-class/use-size-class-value';
import { TextElement } from './text-element';
import type { TextProps, TextRole } from './text-props';
import { skeletonWords } from './text-skeleton';
import { toneClass } from './text-tone';

const textRoles = {
  title: 'type-title',
  heading: 'type-heading',
  body: 'type-body',
  'body-code': 'type-body-code',
  'title-code': 'type-title-code',
  secondary: 'type-secondary',
  'secondary-code': 'type-secondary-code',
  control: 'type-control',
  badge: 'type-badge',
  code: 'type-code',
  'nav-title': 'type-nav-title',
  'nav-action': 'type-nav-action',
  row: 'type-row',
  'row-detail': 'type-row-detail',
} as const satisfies Record<TextRole, string>;

type TextStyle = ReturnType<typeof useResolveClassNames>;

const bodyClassName = cn('font-sans', textRoles.body);

// The body style, resolved once for the App, which every `useTextStyle('body')` under it reads.
const BodyTextStyleContext = React.createContext<TextStyle | null>(null);

/*
 * Resolving a class reads the page's styles and draws its component twice at every mount, too much for a screen
 * a Session opens afresh. Above those, this resolves the body style once, and again when the theme or size changes.
 */
export function BodyTextStyleProvider({
  children,
}: React.PropsWithChildren): ReactElement {
  return (
    <BodyTextStyleContext value={useResolveClassNames(bodyClassName)}>
      {children}
    </BodyTextStyleContext>
  );
}

/*
 * The style a role draws with. A caller that needs it only sometimes passes no role the rest of the time, and the
 * body style comes from the provider above where there is one; either way nothing is resolved here.
 */
export function useTextStyle(role: TextRole | undefined): TextStyle {
  const shared = React.useContext(BodyTextStyleContext);
  const provided = role === 'body' ? shared : null;

  const own = useResolveClassNames(
    role && !provided ? cn('font-sans', textRoles[role]) : '',
  );

  return provided ?? own;
}

const TextClassContext = React.createContext<string | undefined>(undefined);

// What text of the secondary role draws in over a coloured surface, where the muted token would not read; none leaves the role's own colour.
const SecondaryTextClassContext = React.createContext<string | undefined>(
  undefined,
);

const secondaryClass = (
  role: TextRole | undefined,
  inherited: string | undefined,
): string | undefined => (role === 'secondary' ? inherited : undefined);

type RoleTextProps = Omit<TextProps, 'role'> & { role?: TextRole };

type DrawnTextProps = React.ComponentProps<typeof TextElement> & {
  key?: React.Key | null;
};

type TextDrawing = Pick<
  RoleTextProps,
  'role' | 'tone' | 'dimmed' | 'className'
>;

function textClassName(
  { role, tone, dimmed, className }: TextDrawing,
  inherited?: string,
  secondary?: string,
): string {
  return cn(
    'text-foreground web:[user-select:inherit]',
    // The default role goes first: `cn` (utils.ts, the type-role / type-face groups) drops it when an inherited class or an explicit role follows.
    textRoles[textDefaults.role],
    inherited,
    role && textRoles[role],
    secondaryClass(role, secondary),
    textToneClass(tone, dimmed),
    className,
  );
}

const fontScaleReaders = new Set<() => void>();

let fontScaleSubscription: { remove: () => void } | undefined;

/*
 * Every Text reads the font scale, so a diff of a few hundred lines holds a thousand readers. They share one
 * Dimensions listener: React Native Web drops a listener by filtering all of them, which made unmounting such a diff
 * cost a long frame.
 */
function subscribeFontScale(onChange: () => void): () => void {
  fontScaleReaders.add(onChange);
  fontScaleSubscription ??= Dimensions.addEventListener('change', () => {
    for (const read of fontScaleReaders) read();
  });

  return () => {
    fontScaleReaders.delete(onChange);

    if (fontScaleReaders.size) return;

    fontScaleSubscription?.remove();
    fontScaleSubscription = undefined;
  };
}

// The web draws text at the browser's own size, so only native text redraws when the font scale changes.
const ignoreFontScale = (): (() => void) => () => {};

const subscribeNativeFontScale =
  Platform.OS === 'web' ? ignoreFontScale : subscribeFontScale;

function useNativeTextKey(): number | undefined {
  const fontScale = React.useSyncExternalStore(
    subscribeNativeFontScale,
    () => PixelRatio.getFontScale(),
    () => 1,
  );

  return Platform.OS === 'web' ? undefined : fontScale;
}

const isBlank = (children: React.ReactNode): boolean =>
  React.Children.toArray(children).every((child) => child === '');

const placeholderWords = (role: TextRole | undefined): string =>
  skeletonWords[role ?? textDefaults.role];

/*
 * What the line says: its own words, or, with none inside a loading Skeleton, the placeholder words of its role.
 * A line that says nothing lays out no line, and a Skeleton draws a bar only over a line it can measure.
 */
function useWords(
  role: TextRole | undefined,
  children: React.ReactNode,
): React.ReactNode {
  const loading = useSkeletonLoading();

  return loading && isBlank(children) ? placeholderWords(role) : children;
}

// What a container hands its text: a class for all of it, and one for the secondary role.
const useInheritedClasses = (): [string | undefined, string | undefined] => [
  React.useContext(TextClassContext),
  React.useContext(SecondaryTextClassContext),
];

function useDrawnProps(options: RoleTextProps): DrawnTextProps {
  const {
    className,
    role,
    tone,
    dimmed,
    accessibilityRole,
    keepLocaleOnAppend: _keepLocaleOnAppend,
    ...props
  } = options;

  const key = useNativeTextKey();
  const inherited = useInheritedClasses();

  return {
    key,
    className: textClassName({ role, tone, dimmed, className }, ...inherited),
    role: accessibilityRole,
    ...props,
  };
}

function RoleText(options: RoleTextProps): ReactElement {
  // The words come last, so a line standing in for itself draws its placeholder instead of nothing.
  const words = useWords(options.role, options.children);
  const element = options.keepLocaleOnAppend ? TextElement : RNText;

  return React.createElement(element, useDrawnProps(options), words);
}

function SizeClassText(options: TextProps): ReactElement {
  return <RoleText {...options} role={useSizeClassValue(options.role)} />;
}

// Only text with a role per size class reads the size class.
function Text(options: TextProps): ReactElement {
  return isPerSizeClass(options.role) ? (
    <SizeClassText {...options} />
  ) : (
    <RoleText {...options} role={options.role} />
  );
}

export function ClockText({
  align = 'center',
  ...props
}: Omit<TextProps, 'className' | 'style'> & {
  align?: 'start' | 'center';
}): ReactElement {
  return (
    <Text
      {...props}
      className={cn(
        'min-w-12 tabular-nums',
        align === 'start' ? 'text-left' : 'text-center',
      )}
    />
  );
}

export { SecondaryTextClassContext, Text, TextClassContext };

const textToneClass = (
  tone: TextProps['tone'],
  dimmed?: boolean,
): string | undefined => (dimmed ? 'text-tertiary' : toneClass(tone));
