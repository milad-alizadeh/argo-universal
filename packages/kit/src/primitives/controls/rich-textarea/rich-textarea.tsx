import { AutoFocusPlugin } from '@lexical/react/LexicalAutoFocusPlugin';
import {
  type InitialConfigType,
  LexicalComposer,
} from '@lexical/react/LexicalComposer';
import { ContentEditable } from '@lexical/react/LexicalContentEditable';
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary';
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin';
import type * as React from 'react';
import { markdownMarkClassNames } from '#kit/markdown-marks';
import { cn } from '#kit/utils';
import {
  plainFieldClassName,
  type ReferenceOption,
  type RichTextareaProps,
} from './rich-textarea-props';
import { useChosenResources } from './rich-textarea-resources';
import { blockThemeClassNames } from './rich-textarea-theme';
import { EditingPlugins } from './web/rich-textarea-editing-plugins';
import {
  EditablePlugin,
  KeyboardPlugin,
  MarkdownValuePlugin,
} from './web/rich-textarea-field-plugins';
import { FormatBarPlugin } from './web/rich-textarea-format-bar-plugin';
import { HandlePlugin } from './web/rich-textarea-handle-plugin';
import { InlineSuggestionPlugin } from './web/rich-textarea-inline-suggestion';
import { LinkPlugins } from './web/rich-textarea-link-plugins';
import {
  $importMarkdown,
  richTextareaNodes,
} from './web/rich-textarea-markdown';
import { Placeholder } from './web/rich-textarea-placeholder';
import { TokenProviders } from './web/rich-textarea-token-providers';
import { TypeaheadPlugin } from './web/rich-textarea-typeahead-plugin';

type MessageFieldProps = Pick<
  RichTextareaProps,
  | 'accessibilityLabel'
  | 'placeholder'
  | 'fieldClassName'
  | 'scrollWithParent'
  | 'maxLines'
>;

// Ten lines at the field's active line height, plus the Composer's vertical padding.
const editableClassName = cn(
  plainFieldClassName,
  'whitespace-pre-wrap break-words text-foreground outline-none',
);

const messageEditableClass = (
  scrollWithParent?: boolean,
  fieldClassName?: string,
): string =>
  cn(
    editableClassName,
    !scrollWithParent && 'max-h-rich-textarea overflow-y-auto',
    fieldClassName,
  );

// A set line count caps the text itself, at the field's own line height, so its padding stays outside the cap.
const linesStyle = ({
  maxLines,
  scrollWithParent,
}: MessageFieldProps): React.CSSProperties | undefined =>
  maxLines === undefined || scrollWithParent
    ? undefined
    : { maxHeight: `${maxLines}lh`, boxSizing: 'content-box' };

function MessageEditable(props: MessageFieldProps): React.JSX.Element {
  const { accessibilityLabel, placeholder = '', fieldClassName } = props;
  const hint = <Placeholder text={placeholder} className={fieldClassName} />;

  return (
    <ContentEditable
      aria-label={accessibilityLabel}
      aria-multiline
      aria-placeholder={placeholder}
      placeholder={hint}
      className={messageEditableClass(props.scrollWithParent, fieldClassName)}
      style={linesStyle(props)}
    />
  );
}

function MessageField({
  editable,
  ...props
}: MessageFieldProps & { editable: boolean }): React.JSX.Element {
  return (
    <div className={cn('relative w-full', !editable && 'opacity-50')}>
      <RichTextPlugin
        contentEditable={<MessageEditable {...props} />}
        ErrorBoundary={LexicalErrorBoundary}
      />
      <LinkPlugins />
      <FormatBarPlugin />
    </div>
  );
}

const theme: InitialConfigType['theme'] = {
  text: markdownMarkClassNames,
  ...blockThemeClassNames,
};

function editorConfig(value: string, editable: boolean): InitialConfigType {
  return {
    namespace: 'RichTextarea',
    nodes: richTextareaNodes,
    theme,
    editable,
    editorState: () => $importMarkdown(value),
    onError: (error) => {
      throw error;
    },
  };
}

const noReferences: readonly ReferenceOption[] = [];

type EditorParts = Omit<RichTextareaProps, 'disabled' | 'references'> & {
  editable: boolean;
  references: readonly ReferenceOption[];
};

type TypeaheadParts = Omit<EditorParts, 'editable'>;

// The `/` and `#` menus, and the resources the chosen `/` results carry.
function EditorTypeahead({
  onResourcesChange,
  ...props
}: TypeaheadParts): React.JSX.Element {
  const choose = useChosenResources(props.value, onResourcesChange);

  return <TypeaheadPlugin {...props} onChooseSuggestion={choose} />;
}

function SuggestedField(props: EditorParts): React.JSX.Element {
  return (
    <>
      <MessageField
        {...props}
        placeholder={props.inlineSuggestion?.text ?? props.placeholder}
      />
      <InlineSuggestionPlugin inlineSuggestion={props.inlineSuggestion} />
    </>
  );
}

function EditorParts({ references, ...props }: EditorParts): React.JSX.Element {
  return (
    <>
      <SuggestedField {...props} references={references} />
      <EditorTypeahead {...props} references={references} />
      <EditingPlugins />
      <KeyboardPlugin />
      <EditablePlugin editable={props.editable} />
      {props.autoFocus && <AutoFocusPlugin />}
      <MarkdownValuePlugin {...props} />
      <HandlePlugin handle={props.ref} />
    </>
  );
}

// The web drawing: a Lexical editor that shows markdown as you type, growing to 10 lines, then scrolling.
function RichTextarea({
  disabled = false,
  references = noReferences,
  ...props
}: RichTextareaProps): React.JSX.Element {
  const editable = !disabled;

  return (
    <LexicalComposer initialConfig={editorConfig(props.value, editable)}>
      <TokenProviders references={references} suggestions={props.suggestions}>
        <EditorParts {...props} editable={editable} references={references} />
      </TokenProviders>
    </LexicalComposer>
  );
}

export { RichTextarea };

RichTextarea satisfies React.ComponentType<RichTextareaProps>;
