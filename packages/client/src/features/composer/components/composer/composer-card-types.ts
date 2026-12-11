import type { ToolbarLayout } from './composer-toolbar-types';
import type { ComposerLayout, ComposerProps } from './composer-types';

export type AttachmentLayout = Pick<ComposerLayout, 'inactive'> & {
  props: Pick<ComposerProps, 'draft' | 'onDraftChange'>;
};

export type TextLayout = Pick<
  ComposerLayout,
  'inactive' | 'send' | 'modifiedSend' | 'field' | 'wide'
> & {
  props: Pick<
    ComposerProps,
    | 'sending'
    | 'draft'
    | 'followUpSuggestion'
    | 'onDraftChange'
    | 'placeholder'
    | 'slashCommands'
    | 'suggestionSources'
    | 'conversation'
  >;
};

export type CardLayout = ToolbarLayout & AttachmentLayout & TextLayout;
