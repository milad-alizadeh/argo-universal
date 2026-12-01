import type { RunConfigurationRow, ShellTerminal } from '@repo/contracts';
import { describe, expect, it } from 'vitest';
import type { SessionRuns } from '#features/sessions';
import { terminalEntry } from './session-terminal-entry';

const run = { name: 'expo' } as RunConfigurationRow;

const shell: ShellTerminal = { id: 's1', name: 'zsh', cwd: '/work' };

const controls = { runs: [run], shells: [shell] } as unknown as SessionRuns;

describe('terminalEntry', () => {
  it('hides the Terminal that shows', () => {
    expect(
      terminalEntry(controls, { tabs: ['run:expo'], shown: 'run:expo' }),
    ).toEqual({ kind: 'hide' });
  });

  it('brings back the last Terminal when another tab shows', () => {
    expect(
      terminalEntry(controls, {
        tabs: ['run:expo', 'changes', 'terminal:s1'],
        shown: 'changes',
      }),
    ).toEqual({ kind: 'show', key: 'terminal:s1' });
  });

  it('brings back the Terminal a hidden Inspector last showed', () => {
    expect(
      terminalEntry(controls, {
        tabs: [],
        hidden: { tabs: ['terminal:s1', 'run:expo'], shown: 'terminal:s1' },
      }),
    ).toEqual({ kind: 'show', key: 'terminal:s1' });
  });

  it('offers the choices when no Terminal is open', () => {
    expect(
      terminalEntry(controls, { tabs: ['changes'], shown: 'changes' }),
    ).toEqual({
      kind: 'choose',
    });
    expect(terminalEntry(controls, { tabs: [] })).toEqual({ kind: 'choose' });
  });

  it('ignores a Terminal whose shell has ended', () => {
    expect(
      terminalEntry(controls, {
        tabs: ['terminal:gone'],
        shown: 'terminal:gone',
      }),
    ).toEqual({ kind: 'choose' });
  });
});
