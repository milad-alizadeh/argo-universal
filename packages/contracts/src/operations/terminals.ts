import {
  ShellTerminal,
  ShellTerminalCloseParams,
  ShellTerminalOpenParams,
  TerminalRunCommandParams,
  TerminalRunCommandResult,
} from '../runs/shell-terminal';
import {
  TerminalReadParams,
  TerminalReadResult,
  TerminalResizeParams,
  TerminalResizeResult,
  TerminalSendParams,
  TerminalSendResult,
} from '../runs/terminal';
import type { OperationDefinition } from './index';

const personOnly = 'person-only';

export const terminalOperations = {
  'terminal.close': {
    id: 'terminal.close',
    label: 'Close Terminal',
    icon: 'terminal',
    description: 'End a shell Terminal.',
    params: ShellTerminalCloseParams,
    result: TerminalResizeResult,
    tier: 'act',
    policy: personOnly,
    keywords: ['shell', 'exit'],
  },
  'terminal.open': {
    id: 'terminal.open',
    label: 'New Terminal',
    icon: 'terminal',
    description: 'Open a shell in the Session’s Checkout.',
    params: ShellTerminalOpenParams,
    result: ShellTerminal,
    tier: 'act',
    policy: personOnly,
    keywords: ['shell', 'create'],
  },
  'terminal.run': {
    id: 'terminal.run',
    label: 'Run command',
    icon: 'terminal',
    description:
      'Run a command a person pressed in the Feed, in the Session’s Terminal.',
    params: TerminalRunCommandParams,
    result: TerminalRunCommandResult,
    tier: 'act',
    policy: personOnly,
    keywords: ['shell', 'play', 'command', 'execute'],
  },
  'terminal.read': {
    id: 'terminal.read',
    label: 'Read Terminal',
    icon: 'terminal',
    description: 'Read a Terminal’s screen and the lines scrolled above it.',
    params: TerminalReadParams,
    result: TerminalReadResult,
    tier: 'read',
    policy: 'allow',
    keywords: ['screen', 'scrollback', 'output', 'prompt', 'run'],
  },
  'terminal.resize': {
    id: 'terminal.resize',
    label: 'Resize Terminal',
    icon: 'terminal',
    description: 'Resize a Terminal to match its viewport.',
    params: TerminalResizeParams,
    result: TerminalResizeResult,
    tier: 'act',
    policy: personOnly,
    keywords: ['columns', 'rows', 'viewport'],
  },
  'terminal.send': {
    id: 'terminal.send',
    label: 'Type into Terminal',
    icon: 'terminal',
    description:
      'Type keystrokes into a Run, such as r to reload Expo. Never into a Terminal the person opened.',
    params: TerminalSendParams,
    result: TerminalSendResult,
    tier: 'act',
    policy: 'allow',
    keywords: ['keys', 'press', 'input', 'type', 'reload', 'run'],
  },
} as const satisfies Record<string, OperationDefinition>;
