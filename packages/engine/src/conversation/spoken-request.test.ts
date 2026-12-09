import type { PendingPermission, SessionUpdate } from '@repo/contracts';
import { permissionOptions } from '@repo/contracts';
import { describe, expect, it } from 'vitest';
import { relayWords } from './relay-words';
import { spokenRequest } from './spoken-request';

type ToolRow = Extract<SessionUpdate, { sessionUpdate: 'tool_call_update' }>;

const script = ['set -euo pipefail', 'xcodebuild \\', '  -scheme Argo'].join(
  '\n',
);

const pending = {
  requestId: 'request',
  toolCallId: 'call',
  title: `Execute \`${script}\``,
  options: permissionOptions,
} satisfies PendingPermission;

const tool = {
  sessionUpdate: 'tool_call_update',
  toolCallId: 'call',
  kind: 'execute',
  rawInput: { command: script },
} as ToolRow;

describe('spokenRequest', () => {
  it('speaks the first line of a multi-line command, and does not repeat the command', () => {
    const spoken = spokenRequest(pending, tool, 'Grok');

    expect(spoken.title).toBe('Execute `set -euo pipefail');
    expect(spoken.kind).toBe('execute');
    expect(spoken.target).toBeNull();
    expect(relayWords.permissionWaiting(spoken)).not.toContain('xcodebuild');
  });

  it('speaks the first line of a command the title does not already say', () => {
    const command = 'xcodebuild \\\n  -scheme Argo';
    const spoken = spokenRequest(
      { ...pending, title: 'Build the app' },
      { ...tool, rawInput: { command } },
      'Grok',
    );

    expect(spoken.title).toBe('Build the app');
    expect(spoken.target).toBe('xcodebuild \\');
  });

  it('leaves a single-line title and its command as they were said', () => {
    const spoken = spokenRequest(
      { ...pending, title: 'Run npm run deploy' },
      { ...tool, rawInput: { command: 'npm run deploy' } },
      'mock',
    );

    expect(spoken).toMatchObject({
      title: 'Run npm run deploy',
      kind: 'execute',
      target: 'npm run deploy',
    });
  });
});
