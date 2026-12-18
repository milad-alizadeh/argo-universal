import { expect, it } from 'vitest';
import { shellScript } from './shell-script';

it.each([
  ["bash -c 'ls | wc -l'", 'ls | wc -l'],
  ["/bin/zsh -lc 'git status'", 'git status'],
  ['sh -c "echo hi"', 'echo hi'],
])('reads the script inside %s', (command, script) => {
  expect(shellScript(command)).toBe(script);
});

it('reads no script from a command that is not a shell wrapper', () => {
  expect(shellScript("node -e 'console.log(1)'")).toBe(undefined);
  expect(shellScript('bash script.sh')).toBe(undefined);
});
