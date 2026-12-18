import { expect, it } from 'vitest';
import { commandRuns } from './shell-runs';

// The names a command's runs colour, in order.
const names = (command: string): string[] =>
  commandRuns(command)
    .filter((run) => run.type === 'function')
    .map((run) => run.text);

it.each([
  ['ls', ['ls']],
  [
    'pnpm --filter @repo/client exec vitest run src/feed --reporter=dot 2>&1 | tail -20',
    ['pnpm', 'tail'],
  ],
  ['cd /repo && git status; echo done', ['cd', 'git', 'echo']],
  ['make || true', ['make', 'true']],
  ['FOO=1 BAR=2 node script.js', ['node']],
  ["grep -n 'a | b' file.txt", ['grep']],
  ['echo "x && y" && cat f', ['echo', 'cat']],
  ['  sudo  rm -rf build', ['sudo']],
])('colours only the command names in %s', (command, expected) => {
  expect(names(command)).toEqual(expected);
});

it('keeps every character of the command, in order', () => {
  const command = "FOO=1 pnpm test -- --run 'a|b' && tail -5 log.txt";

  expect(
    commandRuns(command)
      .map((run) => run.text)
      .join(''),
  ).toBe(command);
});

it('colours nothing else: flags, strings, paths and operators stay plain', () => {
  expect(
    commandRuns('git commit -m "msg" --amend > out.txt')
      .filter((run) => run.type !== undefined)
      .map((run) => run.text),
  ).toEqual(['git']);
});
