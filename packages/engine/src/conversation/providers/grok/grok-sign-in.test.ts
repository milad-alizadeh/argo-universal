import { homedir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { grokSignInFile } from './grok-sign-in';

describe('the Grok sign-in path', () => {
  it('uses GROK_HOME when it is set', () => {
    const home = 'custom-grok-home';

    expect(grokSignInFile({ GROK_HOME: home })).toBe(join(home, 'auth.json'));
  });

  it('uses the home folder when GROK_HOME is unset', () => {
    expect(grokSignInFile({})).toBe(join(homedir(), '.grok', 'auth.json'));
  });
});
