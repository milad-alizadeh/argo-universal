import { IconButton } from '@repo/kit/primitives/actions/icon-button';
import {
  CodeBlockBody,
  CodeBlockHeader,
  codeBlockGroup,
  codeBlockRevealClassName,
} from '@repo/kit/primitives/content/code';
import type { MarkdownFenceRenderer } from '@repo/kit/primitives/content/markdown';
import { trayClassName } from '@repo/kit/tray-surface';
import { cn } from '@repo/kit/utils';
import type * as React from 'react';
import { use, useState } from 'react';
import { View } from 'react-native';
import { RunCommandContext } from './run-command';

// The fence languages an Agent writes a command for the Checkout's Terminal in.
const commandLanguages = new Set(['bash', 'sh', 'shell', 'zsh']);

const isCommand = (language: string | undefined): boolean =>
  commandLanguages.has(language?.trim().toLowerCase() ?? '');

// The command, as the person reads it; its surrounding blank lines are not part of it.
const commandOf = (code: string): string => code.trim();

// Revealed with Copy, which it stands beside, so a quiet Feed stays quiet; always there on touch.
function PlayButton({
  command,
}: {
  command: string;
}): React.JSX.Element | null {
  const run = use(RunCommandContext);
  const [focused, setFocused] = useState(false);

  if (!run) return null;

  return (
    <View className={codeBlockRevealClassName(focused)}>
      <IconButton
        size="sm"
        variant="ghost"
        muted
        icon="play"
        accessibilityLabel={`Run: ${command}`}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onPress={() => run(command)}
      />
    </View>
  );
}

export interface CommandFenceProps {
  code: string;
  language: string;
}

/*
 * A command an Agent wrote for the Checkout's Terminal, with Play beside Copy. It runs only when
 * the person presses it; nothing here runs a command on its own.
 */
export function CommandFence({
  code,
  language,
}: CommandFenceProps): React.JSX.Element {
  const command = commandOf(code);

  return (
    <View
      role="group"
      aria-label="Command"
      className={cn(codeBlockGroup, trayClassName)}
    >
      <CodeBlockHeader
        title={language}
        copyValue={command}
        copyLabel="Copy command"
        actions={<PlayButton command={command} />}
      />
      <CodeBlockBody code={code} language={language} />
    </View>
  );
}

/*
 * A command fence is drawn with Play; every other fence keeps the plain code block. A fence the
 * Agent is still writing offers nothing to run: half a command line is not the command.
 */
export const renderCommandFence: MarkdownFenceRenderer = ({
  language,
  code,
  open,
}) =>
  isCommand(language) && !open && commandOf(code) !== '' ? (
    <CommandFence code={code} language={language ?? ''} />
  ) : null;
