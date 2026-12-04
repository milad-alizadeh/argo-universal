import { describe, expect, it } from 'vitest';
import { terminalEntry } from './session-terminal-entry';

const controls = {
  runs: [{ name: 'expo' }],
  shells: [{ id: 's1' }],
};

const expo = 'run:expo';

const zsh = 'terminal:s1';

describe('terminalEntry', () => {
  it('hides the Terminal that shows', () => {
    expect(terminalEntry(controls, { tabs: [expo], shown: expo })).toEqual({
      kind: 'hide',
    });
  });

  it('brings back the last Terminal when another tab shows', () => {
    expect(
      terminalEntry(controls, {
        tabs: [expo, 'changes', zsh],
        shown: 'changes',
      }),
    ).toEqual({ kind: 'show', key: zsh });
  });

  it('brings back the Terminal a hidden Inspector last showed', () => {
    expect(
      terminalEntry(controls, {
        tabs: [],
        hidden: { tabs: [zsh, expo], shown: zsh },
      }),
    ).toEqual({ kind: 'show', key: zsh });
  });

  it('offers the choices when no Terminal is open', () => {
    expect(
      terminalEntry(controls, { tabs: ['changes'], shown: 'changes' }),
    ).toEqual({ kind: 'choose' });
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
