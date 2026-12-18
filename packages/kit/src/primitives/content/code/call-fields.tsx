import type { ReactNode } from 'react';
import type * as React from 'react';
import { useState } from 'react';
import { View } from 'react-native';
import { cn } from '#kit/utils';
import { Pressable } from '#primitives/actions/pressable';
import { Icon } from '#primitives/content/icon';
import { Text } from '#primitives/content/text';
import { GlyphScaleContext } from '../../../symbols/glyph-scale-context';
import { useCopy } from './copy-button';

/*
 * A call's input and outcome read as labelled fields on one rule: a 2px rule 24 in from the title, labels 80 wide
 * on a phone and 96 on a wide window with a 12 gap, a 10 gap between rows, and a quiet footer.
 */

// A small mark, the same size on every window: the wide glyph scale draws `sm` at its desktop size on a phone too.
export function Mark(
  props: React.ComponentProps<typeof Icon>,
): React.JSX.Element {
  return (
    <GlyphScaleContext value="wide">
      <Icon size="sm" {...props} />
    </GlyphScaleContext>
  );
}

export interface CallFieldsProps {
  failed?: boolean;
  children: ReactNode;
  testID?: string;
}

// The rule the fields hang on, tinted when the call failed.
export function CallFields({
  failed = false,
  children,
  testID,
}: CallFieldsProps): React.JSX.Element {
  return (
    <View
      testID={testID}
      className={cn(
        'ml-6 gap-2.5 border-l-2 border-border pl-3',
        failed && 'border-danger/40',
      )}
    >
      {children}
    </View>
  );
}

// A quiet link: muted words over a hairline underline.
function QuietToggle({
  text,
  label,
  onPress,
}: {
  text: string;
  label: string;
  onPress: () => void;
}): React.JSX.Element {
  return (
    <Pressable role="button" aria-label={label} onPress={onPress}>
      <Text
        role="secondary"
        tone="muted"
        className="underline decoration-border underline-offset-3"
      >
        {text}
      </Text>
    </Pressable>
  );
}

// About how wide one code character is, to tell whether an identifier fits its line before it is drawn.
const characterWidth = 7.2;

// A cut identifier shows its first characters, enough to tell one id from another.
const shownPrefix = 8;

// An identifier reads as code; a name with spaces reads as words.
const isWords = (value: string): boolean => /\s/.test(value.trim());

// Whether an identifier is longer than its line, from the width its row measured; words always wrap, and one that fits needs no Show all.
function folds(value: string, width: number | undefined): boolean {
  if (isWords(value) || width === undefined) return false;

  return value.includes('\n') || value.length * characterWidth > width;
}

function FieldValue({
  value,
  cut,
}: {
  value: string;
  cut: boolean;
}): React.JSX.Element {
  return (
    <Text role={isWords(value) ? 'secondary' : 'code'} selectable>
      {cut ? `${value.slice(0, shownPrefix)}…` : value}
    </Text>
  );
}

export interface CallFieldProps {
  label: string;
  value: string;
}

// One label and its value; a value longer than its line folds until shown whole.
export function CallField({ label, value }: CallFieldProps): React.JSX.Element {
  const [width, setWidth] = useState<number>();
  const [whole, setWhole] = useState(false);
  const cut = folds(value, width) && !whole;

  return (
    <View className="flex-row items-baseline gap-3" testID="call-field">
      <View className="w-20 shrink-0 wide:w-24">
        <Text role="secondary" tone="muted">
          {label}
        </Text>
      </View>
      <View
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        className={cn(
          'min-w-0 flex-1 flex-row items-baseline gap-x-2 break-words',
          !cut && 'flex-wrap',
        )}
      >
        <View className="min-w-0 shrink">
          <FieldValue value={value} cut={cut} />
        </View>
        {cut ? (
          <View className="shrink-0">
            <QuietToggle
              text="Show all"
              label={`Show all ${label}`}
              onPress={() => setWhole(true)}
            />
          </View>
        ) : null}
      </View>
    </View>
  );
}

// The hairline between what a call was asked and what it returned.
export function CallDivider(): React.JSX.Element {
  return <View className="h-px bg-border" />;
}

// Prose longer than this starts at a few lines, with Show more under it.
const foldedTextLength = 320;

const foldedTextLines = 6;

// A call's outcome as prose that wraps, a long one folded until shown.
export function CallText({ text }: { text: string }): React.JSX.Element {
  const long = text.length > foldedTextLength;
  const [whole, setWhole] = useState(!long);

  return (
    <View className="gap-1 break-words">
      <Text
        role="body"
        selectable
        numberOfLines={whole ? undefined : foldedTextLines}
        testID="call-text"
      >
        {text}
      </Text>
      {whole ? null : (
        <QuietToggle
          text="Show more"
          label="Show more"
          onPress={() => setWhole(true)}
        />
      )}
    </View>
  );
}

// A status in words, set a weight heavier than the secondary text around it.
export function StatusWord({
  tone,
  children,
}: {
  tone: 'danger';
  children: string;
}): React.JSX.Element {
  return (
    <Text
      role="secondary"
      tone={tone}
      selectable={false}
      className="font-medium"
    >
      {children}
    </Text>
  );
}

// A failure says so in words beside its mark, so the colour is never the only sign; its message follows as prose when present.
export function CallFailure({
  status,
  message,
}: {
  // The failure in a word, such as "Failed".
  status: string;
  message?: string;
}): React.JSX.Element {
  return (
    <View className="gap-1" role="alert">
      <View className="flex-row items-center gap-1.5">
        <Mark name="clear" tone="danger" />
        <StatusWord tone="danger">{status}</StatusWord>
      </View>
      {message ? <CallText text={message} /> : null}
    </View>
  );
}

// Copies a call's raw JSON and says so for a moment.
function CopyJson({
  value,
  labels,
}: {
  value: string;
  labels: CopyLabels;
}): React.JSX.Element {
  const [copied, copy] = useCopy();

  return (
    <Pressable
      role="button"
      aria-label={labels.copy}
      onPress={() => copy(value)}
    >
      <View className="flex-row items-center gap-1.5">
        <Mark name={copied ? 'check' : 'copy'} tone="muted" />
        <Text role="secondary" tone="muted">
          {copied ? labels.copied : labels.copy}
        </Text>
      </View>
    </Pressable>
  );
}

// The copy action's words, before and just after it copies.
export interface CopyLabels {
  copy: string;
  copied: string;
}

export interface CallFooterProps {
  // What ran, set as code, such as a tool's id.
  name?: string;
  // How long it took.
  duration?: string;
  // The raw JSON the copy action copies.
  json: string;
  copyLabels: CopyLabels;
}

// The quiet line under a call: what ran, how long it took, and its raw JSON to copy.
export function CallFooter({
  name,
  duration,
  json,
  copyLabels,
}: CallFooterProps): React.JSX.Element {
  return (
    <View className="flex-row items-center gap-1.5 pt-0.5">
      {name ? (
        <View className="min-w-0 shrink">
          <Text role="code" dimmed numberOfLines={1}>
            {name}
          </Text>
        </View>
      ) : null}
      {name && duration ? (
        <Text role="secondary" dimmed>
          ·
        </Text>
      ) : null}
      {duration ? (
        <Text role="secondary" dimmed>
          {duration}
        </Text>
      ) : null}
      <View className="ml-auto">
        <CopyJson value={json} labels={copyLabels} />
      </View>
    </View>
  );
}
