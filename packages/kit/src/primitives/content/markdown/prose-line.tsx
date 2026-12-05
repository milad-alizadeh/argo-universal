import type { Token } from 'marked';
import type * as React from 'react';
import { useContext } from 'react';
import { ClampText } from './clamp-text';
import { type Arriving, InlineTokens } from './inline-tokens';
import { MarkdownTone } from './markdown-tone';

export interface ProseLineProps {
  tokens: Token[] | undefined;
  headingLevel?: number;
  // Set while the block is being written, or its last runs fade.
  arriving?: Arriving;
  // A copy of the block over itself is not text to select, and draws no box behind its code.
  selectable?: false;
  codeClassName?: string;
  wrapInline?: (children: React.ReactNode) => React.ReactNode;
  keepLocaleOnAppend?: boolean;
}

/*
 * A description's sections are its H2s, so they read a size above the body as H1 does; H3 and below keep the body's
 * size and are set apart by weight alone.
 */
function proseRole(level: number | undefined): 'body' | 'title' | 'heading' {
  if (level === undefined) return 'body';

  return level <= 2 ? 'title' : 'heading';
}

// A block of prose as one text.
export function ProseLine({
  tokens,
  headingLevel,
  arriving,
  codeClassName,
  wrapInline,
  ...text
}: ProseLineProps): React.JSX.Element {
  const inline = (
    <InlineTokens
      tokens={tokens}
      arriving={arriving}
      codeClassName={codeClassName}
    />
  );

  return (
    <ClampText
      role={proseRole(headingLevel)}
      tone={useContext(MarkdownTone)}
      accessibilityRole={headingLevel ? 'heading' : undefined}
      aria-level={headingLevel}
      className="min-w-0 max-w-full wrap-anywhere"
      {...text}
    >
      {wrapInline ? wrapInline(inline) : inline}
    </ClampText>
  );
}
