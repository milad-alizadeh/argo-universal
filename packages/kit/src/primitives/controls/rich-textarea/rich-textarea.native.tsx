import type * as React from 'react';
import { useImperativeHandle, useRef } from 'react';
import {
  Platform,
  TextInput,
  useWindowDimensions,
  View,
  type TextInputProps,
} from 'react-native';
import { useResolveClassNames } from 'uniwind';
import { cn } from '#kit/utils';
import { Text } from '#primitives/content/text';
import {
  useNativeSuggestions,
  type NativeSuggestions,
} from './rich-textarea-native-suggestions';
import {
  plainFieldClassName,
  type RichTextareaHandle,
  type RichTextareaProps,
} from './rich-textarea-props';
import { SuggestionPortal } from './rich-textarea-suggestion-list';

type TextInputInstance = React.ComponentRef<typeof TextInput>;

// The phone drawing: a plain native text area that grows to 6 lines, then scrolls (no numberOfLines).
const maximumVisibleLines = 6;

/*
 * Six lines means six of the reader's own lines. Kit text scales with Dynamic Type (ADR-0032), so the cap
 * scales with it; held at the unscaled 120, the largest sizes fit barely two lines and cut the first one in
 * half (#1529).
 */
function useFieldMaxHeight(props: RichTextareaProps): number | undefined {
  const { fontScale } = useWindowDimensions();

  const { lineHeight } = useResolveClassNames(
    cn(plainFieldClassName, props.fieldClassName),
  );

  return props.scrollWithParent || lineHeight === undefined
    ? undefined
    : maximumVisibleLines * lineHeight * Math.max(1, fontScale);
}

// What the text field takes: the drawing's own props stay out of it.
const textFieldProps = ({
  scrollWithParent: _scrollWithParent,
  onSubmit: _onSubmit,
  onModifiedSubmit: _onModifiedSubmit,
  disabled: _disabled,
  fieldClassName: _fieldClassName,
  autoFocus: _autoFocus,
  hideNativeText: _hideNativeText,
  references: _references,
  suggestions: _suggestions,
  onResourcesChange: _onResourcesChange,
  inlineSuggestion: _inlineSuggestion,
  ref: _ref,
  ...field
}: RichTextareaProps): TextInputProps => field;

const plainFieldProps = (props: RichTextareaProps): TextInputProps => ({
  ...textFieldProps(props),
  editable: props.disabled !== true,
  placeholderTextColorClassName:
    Platform.OS === 'ios'
      ? 'accent-placeholder/85'
      : 'accent-muted-foreground/70 dark:accent-muted-foreground',
});

const fieldClassName = (props: RichTextareaProps): string =>
  cn(
    /*
     * Clipped, so the lines scrolled past the six it shows stay inside the card instead of painting over its
     * edge, and shrinkable, so the field is what gives way when the card has less room than six lines (#1529).
     */
    'w-full min-h-0 shrink overflow-hidden text-foreground',
    plainFieldClassName,
    props.fieldClassName,
    props.hideNativeText && 'text-transparent',
    props.disabled === true && 'opacity-50',
  );

const fieldLook = {
  multiline: true,
  textAlignVertical: 'top',
} as const;

const useFieldLook = (props: RichTextareaProps): TextInputProps => ({
  ...fieldLook,
  scrollEnabled: !props.scrollWithParent,
  style: { maxHeight: useFieldMaxHeight(props) },
});

interface PlainFieldProps {
  props: RichTextareaProps;
  inputRef: React.Ref<TextInputInstance>;
  fieldProps: NativeSuggestions['fieldProps'];
}

function PlainField({
  props,
  inputRef,
  fieldProps,
}: PlainFieldProps): React.JSX.Element {
  const suggestion =
    Platform.OS === 'ios' && !props.value
      ? props.inlineSuggestion?.text
      : undefined;

  const plain = usePlainFieldProps(props);

  return (
    <View className="relative">
      <TextInput
        ref={inputRef}
        {...plain}
        {...fieldProps}
        placeholder={suggestion ? undefined : plain.placeholder}
      />
      {suggestion && (
        <View
          pointerEvents="none"
          accessibilityElementsHidden
          className="absolute inset-0 justify-center"
        >
          <Text
            numberOfLines={1}
            ellipsizeMode="tail"
            className={cn(
              plainFieldClassName,
              props.fieldClassName,
              'text-placeholder/85!',
            )}
          >
            {suggestion}
          </Text>
        </View>
      )}
    </View>
  );
}

function usePlainFieldProps(props: RichTextareaProps): TextInputProps {
  return {
    ...plainFieldProps(props),
    ...useFieldLook(props),
    placeholder: props.inlineSuggestion?.text ?? props.placeholder,
    className: fieldClassName(props),
  };
}

// The handle's `insertWord`, which focuses the field before writing into it.
function useFieldHandle(
  props: RichTextareaProps,
  insertWord: RichTextareaHandle['insertWord'],
): React.RefObject<TextInputInstance | null> {
  const inputRef = useRef<TextInputInstance>(null);

  const handle = (): RichTextareaHandle => ({
    focus: (): void => inputRef.current?.focus(),
    insertWord: (word): void => {
      inputRef.current?.focus();
      insertWord(word);
    },
  });

  useImperativeHandle(props.ref, handle, [insertWord]);

  return inputRef;
}

function RichTextarea(props: RichTextareaProps): React.JSX.Element {
  const { groups, choose, fieldProps, insertWord } =
    useNativeSuggestions(props);

  const inputRef = useFieldHandle(props, insertWord);

  return (
    <View className="w-full min-h-0 shrink">
      {groups ? <SuggestionPortal groups={groups} onChoose={choose} /> : null}
      <PlainField props={props} inputRef={inputRef} fieldProps={fieldProps} />
    </View>
  );
}

export { RichTextarea };

RichTextarea satisfies React.ComponentType<RichTextareaProps>;
